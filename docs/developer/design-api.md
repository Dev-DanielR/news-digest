# News Digest — API / interface

_Part of the accepted implementation design. See [developer index](README.md)._

## API / Interface Changes

### News Central HTTP API (`/v1`)

#### Auth

| Caller | Mechanism |
|--------|-----------|
| Vault pull | OIDC access token; scopes e.g. `vault:pull` |
| Contributor ingest | OIDC (contributor role) **or** contributor API key (both IdP role and API keys supported) |
| Taxonomy / contributor admin | OIDC with `admin` (or bootstrap seed — see below) |

#### Admin / contributor lifecycle (MVP minimum)

Bootstrap: first admin via env `CENTRAL_BOOTSTRAP_ADMIN_SUB` (or seed SQL in PR2) mapped to OIDC `sub` with role `admin`. No self-serve public registration in MVP.

- `GET /v1/admin/contributors` → `{ contributors: Contributor[] }` (admin)
- `POST /v1/admin/contributors` `{ display_name, kind, oidc_sub? }` → `{ contributor }` (admin)
- `POST /v1/admin/contributors/:id/api-keys` → `{ api_key, prefix }` plaintext once; stores `api_key_hash` (admin or self if policy allows)
- `DELETE /v1/admin/contributors/:id/api-keys` — invalidate current key (rotate = delete + create)
- `POST /v1/admin/contributors/:id/disable` `{ disabled: true|false }`

Documented `curl` recipes + optional `packages/central` CLI `central contributors create|key|disable` ship with PR3 so e2e does not invent registration.

#### Contributor — notes

**Size limits:** `title` ≤ 500 chars; `body` ≤ **256 KiB**; `tags` ≤ 32 slugs per note. Excess → `413` / `400` with `NOTE_TOO_LARGE` / `VALIDATION_ERROR`.

**Tag validation:** every slug in `tags` / retag body must already exist in Central `tags` and not be archived. Unknown or archived slug → **`400`** `{ "error": { "code": "TAG_NOT_FOUND", "message": "…" } }`. **No auto-create** on ingest (preserves admin-owned taxonomy).

**Story id validation:** `story_ids` / attach targets must reference an existing story → else **`400`** `STORY_NOT_FOUND`.

**Rate limits:** contributor ingest **60 req/min/contributor** (token-bucket); sync pull **120 req/min/client**.

**`POST /v1/notes`**

```json
// request
{
  "title": "string",
  "body": "string",
  "tags": ["slug"],
  "story_ids": ["ulid"]
}
// response 201
{ "note": { /* Note */ } }
```

**`PATCH /v1/notes/:id`** — modify (title/body); 200 `{ note }`.

**`POST /v1/notes/:id/retract`**

```json
{ "reason": "string?" }
```

**`PUT /v1/notes/:id/tags`**

```json
{ "tags": ["slug"] }
```

**`POST /v1/notes/:id/stories`** / **`DELETE /v1/notes/:id/stories/:storyId`** — attach/detach.

#### Taxonomy & stories

- `GET /v1/tags` → `{ tags: Tag[] }` (Vault OIDC or contributor; read)
- `POST /v1/tags` → create (**admin** `taxonomy:write`); emits `meta_events`
- `PATCH /v1/tags/:slug` → label/description/archive (**admin**); emits `meta_events`
- `GET /v1/stories` / `GET /v1/stories/:id` — read (Vault pull scope / contributor)
- `POST /v1/stories` `{ title, summary? }` — **contributor** with `notes:write` **or** admin . Emits `meta_events`. Supports manual story clustering.
- `PATCH /v1/stories/:id` — same authz as create: contributor `notes:write` or admin (any contributor may patch any story in MVP; tighten to creator-only later if needed). Emits `meta_events`.
- `GET /v1/notes/:id`

PR3 CLI: `central stories create --title "…"` then `central notes create … --story-id …` (or attach).

#### Vault pull

**`GET /v1/sync/events?cursor=&limit=100&tags=a,b`**

- `cursor`: last processed `note_events.id` (exclusive start) .
- `tags`: required for Vault pulls in practice — return events where **`tag_slugs_before ∪ tag_slugs_after` intersects** the requested tag set . Do **not** use a separate "notes the caller already follows" filter in the normative path.
- `limit`: default 100, **max 500**.

**Event payload shape:** each event includes an **inline full `note` snapshot** at that version so Vault apply is single-request and idempotent. `payload` jsonb on disk stores diffs only (not a second full body).

```json
// response
{
  "events": [
    {
      "cursor": "12345",
      "note_id": "01ARZ…",
      "version": 3,
      "event_type": "retag",
      "tag_slugs_before": ["security", "typescript"],
      "tag_slugs_after": ["typescript"],
      "note": { /* full note snapshot at this version */ },
      "created_at": "2026-12-02T18:00:00.000Z"
    }
  ],
  "next_cursor": "12345",
  "has_more": false
}
```

**`GET /v1/sync/meta?cursor=&limit=100&tags=a,b&known_story_ids=`** — shared-entity stream from `meta_events`.

**Normative filter locus:** **Central** decides membership. Out-of-scope **story** snapshots are **omitted from `events[]`** (never placed on the wire). Tag rows are included without subscription filter. Vault does not rely on client-side omission for privacy.

| `entity_type` | Server include rule |
|---------------|---------------------|
| `tag` | Always include (full shared taxonomy; volume low) |
| `story` | Include iff story is referenced by ≥1 note whose tags intersect requested `tags`, **or** `entity_id` ∈ `known_story_ids`. Orphan/unrelated stories omitted. |

**Pagination / cursor (normative):**

1. Start after `cursor` (exclusive); scan `meta_events` in ascending `id`.
2. **Match fill:** continue scanning until `events[]` has `limit` **included** rows **or** no rows remain (end of log). **Max scan per request:** `max(limit × 20, 1000)` raw rows — if hit, return what matched, `has_more=true`, and `next_cursor` = last **scanned** id so the client progresses past gaps.
3. **`next_cursor`** = `id` of the last **scanned** `meta_events` row in this request (not merely the last included event). Empty `events[]` with `has_more=true` is valid when a scan window contains only out-of-scope stories.
4. **`has_more`** = true iff more rows exist after `next_cursor` (either unexamined log tail or scan-bound stop).

Central **stores** all `meta_events` unfiltered; delivery filter is query-time. Cursors stay global and monotonic.

```json
{
  "events": [
    {
      "cursor": "99",
      "entity_type": "story",
      "entity_id": "01ARZ…",
      "event_type": "upsert",
      "snapshot": { "id": "01ARZ…", "title": "…", "summary": "…", "updated_at": "…", "closed_at": null },
      "created_at": "2026-12-02T18:00:00.000Z"
    }
  ],
  "next_cursor": "150",
  "has_more": true
}
```

In the example, Central may have scanned ids 100-150, included only event 99's successor matches inside that window, and set `next_cursor` to **150** (last scanned) so the Vault does not re-scan the gap forever.

**In-band story hydrate:** when a note event's `note.story_ids` contains an id missing from `stories_cache`, Vault **side-fetches** `GET /v1/stories/:id` (OIDC) and upserts cache — covers first attach of a newly created story without waiting for a filtered meta match edge case.

**`GET /v1/sync/snapshot?tags=a,b`** — bootstrap for new Vault / new inbox subscriptions:

```json
{
  "notes": [ /* Note[] matching tags */ ],
  "tags": [ /* Tag[] — full taxonomy for MVP */ ],
  "stories": [ /* Story[] referenced by those notes only — not global catalog */ ],
  "note_events_cursor": "12345",
  "meta_events_cursor": "99"
}
```

Prefer snapshot once, then incremental `sync/events` + `sync/meta`. Snapshot and incremental story scope **must match** (subscription-/membership-scoped stories; taxonomy broader).

**Latency targets:** pull p95 < 500 ms for `limit=100` with typical bodies (< 32 KiB JSON); ingest p95 < 200 ms.

### User Vault local HTTP (`http://127.0.0.1:<port>`)

Default bind: `127.0.0.1` only **(security)**. Port **`8787`**. Long-lived `vault serve` process. Same origin serves:

| Path | Role |
|------|------|
| `/v1/*` | Personal-workspace REST API |
| `/mcp` | MCP **Streamable HTTP** endpoint |
| `/` (web UI) | Personal news + inbox/Vault configuration UI |

#### Auth

`Authorization: Bearer <vault_token>` for `/v1` and `/mcp`. Scopes: `read`, `write:read_state`, `write:inbox`, `admin` (token mint). Web UI uses a Vault-issued token (paste/bootstrap or local helper); same hash-at-rest token store.

#### Inboxes

- `GET /v1/inboxes`
- `POST /v1/inboxes` `{ name, tags: string[] }`
- `PATCH /v1/inboxes/:id` — rename / replace tags
- `DELETE /v1/inboxes/:id`

#### Notes & read state

- `GET /v1/inboxes/:id/notes?unread=true&include_retracted=true&cursor=&limit=` — **default `include_retracted=true`** (product: retracted remain visible); clients may pass `false` to hide
- `GET /v1/notes/:id` — always returns note including `status: retracted` when present (no hide-by-default)
- `GET /v1/tags` / `GET /v1/stories/:id` — from local `tags_cache` / `stories_cache`
- `POST /v1/notes/:id/read` `{ read: true|false }`
- `POST /v1/stories/:id/read` — advances story cursor to latest known

#### Sync control

- `POST /v1/sync/pull` — triggers pull from Central (note events + meta events; uses stored OIDC token / refresh)
- `GET /v1/sync/status` → `{ last_pull_at, note_cursor, meta_cursor, last_error?, last_request_id?, scheduled_pull_enabled, interval_ms }`

**Background pull:** when OIDC session valid, Vault runs an interval timer (**default 60s**, on by default) plus pull on startup after login; MCP/VS Code also call `POST /v1/sync/pull` on request. Failures surface via `sync/status` + client status UI.

#### Catch-up views (for MCP + web UI)

- `GET /v1/catchup/unread?inbox_id=&include_retracted=false` — notes with `read_at IS NULL` in membership; **default excludes retracted** (summarize noise control)
- `GET /v1/catchup/stories?inbox_id=` → `{ stories: [{ story: StoryFromCache, new_notes: Note[] }] }` joined from `stories_cache` + notes with activity since `story_cursors`

#### MCP Streamable HTTP

- Endpoint: **`POST` (and transport-required methods) on `/mcp`** per MCP Streamable HTTP.
- Auth: same Vault Bearer token as `/v1`.
- Handlers call Vault services in-process (shared DB); do not HTTP-loopback to `/v1` unless needed for reuse.
- LLM hosts configure base URL `http://127.0.0.1:8787/mcp` + token; **no stdio spawn** of a news-digest MCP binary.

#### Tokens

- `POST /v1/tokens` `{ name, scopes, expires_at? }` → `{ token, token_id, prefix }` (**plaintext shown once**)
- `GET /v1/tokens` — list metadata
- `DELETE /v1/tokens/:id` — revoke

#### Auth / login (local CLI, not HTTP bearer)

- `vault login` — interactive OIDC (see Auth Design)
- `vault logout` — clear stored tokens
- `vault status` — prints sync status + login state

#### Health

- `GET /v1/health` → `{ ok: true, version }` — **unauthenticated**, loopback only; returns liveness + version string only (no sync cursors, no inbox stats). If Vault is ever bound non-loopback, require auth for health or disable version detail.

---
