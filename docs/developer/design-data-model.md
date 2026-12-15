# News Digest — Data model

_Part of the accepted implementation design. See [developer index](README.md)._

## Data Model Changes

Greenfield — no migrations from prior schemas. Below is the canonical model.

### Shared concepts

```mermaid
erDiagram
  CONTRIBUTOR ||--o{ NOTE : posts
  NOTE }o--o{ TAG : tagged
  NOTE }o--o{ STORY : member_of
  STORY ||--o{ STORY_NOTE : contains
  NOTE ||--o{ NOTE_EVENT : emits

  INBOX }o--o{ TAG : subscribes
  INBOX ||--o{ INBOX_NOTE : membership
  NOTE_CACHE ||--o| READ_STATE : has
  STORY_CACHE ||--o| STORY_CURSOR : tracks
  TAG_CACHE ||--o{ INBOX : referenced_by
```

Mutation model: **in-place note row with in-row `version` + `note_events` log**. Full body-history `note_revisions` table is **non-MVP optional**.

### Central schema (PostgreSQL)

#### `contributors`

| Column | Type | Notes |
|--------|------|-------|
| `id` | ULID PK | |
| `display_name` | text | |
| `kind` | enum(`human`,`llm`) | |
| `oidc_sub` | text unique null | If using same IdP |
| `api_key_hash` | text null | Optional dedicated contributor key |
| `created_at` | timestamptz | |
| `disabled_at` | timestamptz null | |

#### `tags`

| Column | Type | Notes |
|--------|------|-------|
| `slug` | text PK | Canonical taxonomy key |
| `label` | text | Display name |
| `description` | text null | |
| `created_at` | timestamptz | |
| `archived_at` | timestamptz null | Soft-archive; no hard delete in MVP |

#### `stories`

| Column | Type | Notes |
|--------|------|-------|
| `id` | ULID PK | |
| `title` | text | |
| `summary` | text null | Optional editorial blurb |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | Bumped on membership/content changes |
| `closed_at` | timestamptz null | Optional |

#### `notes`

| Column | Type | Notes |
|--------|------|-------|
| `id` | ULID PK | Stable across modify/retract/retag |
| `contributor_id` | ULID FK | |
| `title` | text | |
| `body` | jsonb | **AG-UI** note body (see Note body — AG-UI) |
| `status` | enum(`active`,`retracted`) | In-note retraction |
| `version` | int | **Normative in-row version**; monotonic; starts at 1; bumped on every note mutation |
| `version_at` | timestamptz | Time of last mutation |
| `created_at` | timestamptz | |
| `retraction_reason` | text null | Set on retract |

**In-note mutation representation:** mutate row in place; bump **`version`** + **`version_at`**; **always** append to `note_events` (with `tag_slugs_before` / `tag_slugs_after`) for sync. The in-row `version` is the SoT watermark Vault compares on apply.

#### `note_tags`

| Column | Type |
|--------|------|
| `note_id` | ULID FK |
| `tag_slug` | text FK |
| PK (`note_id`, `tag_slug`) | |

#### `story_notes`

| Column | Type | Notes |
|--------|------|-------|
| `story_id` | ULID FK | |
| `note_id` | ULID FK | |
| `attached_at` | timestamptz | |
| PK (`story_id`, `note_id`) | |

#### `note_events` (sync / audit log)

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigserial PK | Global sync cursor candidate |
| `note_id` | ULID | |
| `version` | int | |
| `event_type` | enum(`create`,`modify`,`retract`,`retag`,`story_attach`,`story_detach`) | |
| `tag_slugs_before` | text[] | Tag set **before** event (empty on create) — required for before∪after filter |
| `tag_slugs_after` | text[] | Tag set **after** event |
| `payload` | jsonb | Diff summary / fields changed (not a full body archive) |
| `created_at` | timestamptz | |

**Risk (medium):** event log growth. Mitigation: retain forever for MVP scale; add partitioning later.

#### `meta_events` (taxonomy + story entity sync)

Parallel monotonic stream for **non-note** shared entities Vaults must cache for UI/catch-up titles.

| Column | Type | Notes |
|--------|------|-------|
| `id` | bigserial PK | Meta cursor candidate |
| `entity_type` | enum(`tag`,`story`) | |
| `entity_id` | text | Tag slug or story ULID |
| `event_type` | enum(`upsert`,`archive`,`close`) | |
| `snapshot` | jsonb | Full tag or story row after change |
| `created_at` | timestamptz | |

Emitted on tag create/patch/archive and story create/patch/close (including stories with zero notes yet). Delivery to Vaults is **filtered for stories** (subscription-/membership-scoped); tags unfiltered.

### Vault schema (SQLite)

#### `settings`

Key/value: `central_base_url`, `oidc_*`, `last_global_pull_cursor`, etc.

#### `inboxes`

| Column | Type | Notes |
|--------|------|-------|
| `id` | ULID PK | |
| `name` | text | |
| `created_at` | text ISO | |

#### `inbox_tags`

| Column | Type |
|--------|------|
| `inbox_id` | text FK |
| `tag_slug` | text |
| PK (`inbox_id`, `tag_slug`) | |

#### `notes_cache`

Mirrors Central note fields needed locally: `id`, `title`, `body` (AG-UI JSON), `status`, `version`, `version_at`, `created_at`, `contributor_id`, `retraction_reason`, `tag_slugs` (JSON array), `story_ids` (JSON array), `raw_json` (optional full snapshot).

#### `tags_cache`

| Column | Type | Notes |
|--------|------|-------|
| `slug` | text PK | |
| `label` | text | |
| `description` | text null | |
| `archived_at` | text null | |
| `updated_at` | text | From Central / meta event |

Populated from snapshot bootstrap and `meta_events` (`entity_type=tag`). Used by Vault inbox UI and clients to show taxonomy labels without calling Central.

#### `stories_cache`

| Column | Type | Notes |
|--------|------|-------|
| `id` | text PK | |
| `title` | text | |
| `summary` | text null | |
| `created_at` | text | |
| `updated_at` | text | |
| `closed_at` | text null | |

Populated from snapshot (stories referenced by matched notes only), **scoped** `meta_events` (`entity_type=story`), and side-fetch `GET /v1/stories/:id` when note events reference unknown `story_ids`. Does **not** mirror the global story catalog. Required for `GET /v1/catchup/stories` and VS Code Stories tree titles/summaries.

#### `inbox_notes`

| Column | Type | Notes |
|--------|------|-------|
| `inbox_id` | text | |
| `note_id` | text | |
| `added_at` | text | |
| `removed_at` | text null | Soft-remove on retag-out |
| PK (`inbox_id`, `note_id`) | |

#### `read_state`

| Column | Type | Notes |
|--------|------|-------|
| `note_id` | text PK | |
| `read_at` | text null | null = unread |
| `updated_at` | text | |

Read state **stays with note id** across retags (per `sync.md`).

#### `story_cursors`

| Column | Type | Notes |
|--------|------|-------|
| `story_id` | text PK | |
| `last_read_version_at` | text | Catch-up watermark |
| `last_read_note_id` | text null | Optional tie-break |

#### `pull_cursors`

| Column | Type | Notes |
|--------|------|-------|
| `scope` | text PK | `note_events` (tag-filtered note stream), `meta_events` (tags+stories) |
| `cursor` | text | Opaque / numeric string from Central |
| `updated_at` | text | |

#### `vault_tokens`

| Column | Type | Notes |
|--------|------|-------|
| `id` | ULID PK | |
| `name` | text | e.g. `mcp`, `vscode-workspace-x` |
| `token_hash` | text | Store hash only |
| `prefix` | text | First 8 chars for display |
| `scopes` | text | JSON array, e.g. `["read","write:read_state"]` |
| `created_at` | text | |
| `expires_at` | text null | |
| `revoked_at` | text null | |

### Note body — AG-UI (decided)

Notes do **not** store free Markdown. The `body` field is an **AG-UI** (Agent-User Interaction Protocol) document: a JSON object holding an ordered event/message stream compatible with AG-UI.

**Pinned references (MVP):**

- Concepts / messages: https://docs.ag-ui.com/concepts/messages
- Spec hub: https://docs.ag-ui.com/spec/draft (track **AG-UI 1.0** event model; treat draft 1.1 pages as informative until SDKs catch up)
- Protocol home: https://docs.ag-ui.com/

**Stored shape (`body` jsonb):**

```typescript
// packages/shared — Zod-validated
type NoteBody = {
  protocol: "ag-ui";
  protocol_version: "1.0";
  /** Ordered AG-UI events (BaseEvent[]); arrival order is protocol order */
  events: AgUiEvent[];
};
```

Each `AgUiEvent` is a JSON object with required `type` (AG-UI `EventType`) plus family-specific fields per the AG-UI schema (e.g. `TEXT_MESSAGE_START` / `TEXT_MESSAGE_CONTENT` / `TEXT_MESSAGE_END`, `MESSAGES_SNAPSHOT`, tool-call events, etc.). Contributors MAY emit a completed run-style stream or a compact `MESSAGES_SNAPSHOT` plus supporting events; Central validates structural well-formedness (JSON Schema / Zod derived from AG-UI), not live agent semantics.

**Validation:**

- `body.protocol` === `"ag-ui"`; `protocol_version` === `"1.0"` for MVP.
- `events` is a non-empty array; each element has string `type`.
- Serialized JSON size of `body` ≤ **256 KiB** (same cap as former text body).
- Invalid AG-UI shape → `400` `INVALID_NOTE_BODY`.

**Text extraction (MCP summarize / digests):**

1. Prefer concatenating `content` / `delta` from text-message events (`TEXT_MESSAGE_CONTENT`, chunk forms expanded) in order.
2. Else flatten `MESSAGES_SNAPSHOT` / message `content` string fields.
3. Skip tool-args, reasoning encrypted blobs, and raw passthrough unless `max_chars` budget remains and tool explicitly asks for structured digest fields.
4. Truncate extracted plain text to `max_chars` for host-LLM summarization.

**Rendering:** Vault local web UI and VS Code render AG-UI events (at minimum: assistant/user text messages). MCP returns extracted text digests + optional raw `events` summary metadata — host LLM summarizes (decided).

### Note JSON shape (API)

```json
{
  "id": "01ARZ3NDEKTSV4RRFFQ69G5FAV",
  "title": "Example",
  "body": {
    "protocol": "ag-ui",
    "protocol_version": "1.0",
    "events": [
      { "type": "TEXT_MESSAGE_START", "messageId": "m1", "role": "assistant" },
      { "type": "TEXT_MESSAGE_CONTENT", "messageId": "m1", "delta": "Breaking update on the outage…" },
      { "type": "TEXT_MESSAGE_END", "messageId": "m1" }
    ]
  },
  "status": "active",
  "version": 3,
  "version_at": "2026-12-02T18:00:00.000Z",
  "created_at": "2026-12-01T12:00:00.000Z",
  "contributor_id": "01ARZ…",
  "tags": ["typescript", "security"],
  "story_ids": ["01ARZ…"],
  "retraction_reason": null
}
```

### Mutation semantics

| Operation | Central effect | Event stream | Vault after pull |
|-----------|----------------|--------------|------------------|
| Create note | Insert note, tags, optional stories; version=1; `tag_slugs_before=[]`, `tag_slugs_after=tags` | `note_events` / `create` | Insert `notes_cache`; add to matching inboxes; ensure `stories_cache` / `tags_cache` rows exist |
| Modify note | Update title/body/metadata; **version++**; before=after=current tags | `note_events` / `modify` | Replace cached body/metadata if version newer |
| Retract note | `status=retracted`; **version++**; before=after=current tags | `note_events` / `retract` | Mark retracted; remain visible |
| Retag note | Replace `note_tags`; **version++**; set before/after tag arrays | `note_events` / `retag` | Re-evaluate inbox membership |
| Story attach/detach | Update `story_notes`; **version++** / `version_at` (same as other in-note mutations); `tag_slugs_before` = `tag_slugs_after` = current note tags (required for before∪after filter) | `note_events` / `story_attach` \| `story_detach` | Update cached `story_ids`; bump story catch-up eligibility |
| Tag upsert/archive | Update `tags` | `meta_events` / tag | Upsert/archive `tags_cache` |
| Story upsert/close | Update `stories` | `meta_events` / story | Upsert/close `stories_cache` **only if** story is in-scope for this Vault (see Story / taxonomy sync path) |

**Apply rule (notes):** Every note-linked mutation including `story_attach` / `story_detach` **bumps `notes.version`** and emits a `note_events` row with that new version. Vault applies iff `event.version > cached.version` for that `note_id` (or note absent). This keeps a single monotonic per-note version sequence; attach-after-modify and multiple attaches each get distinct versions. Idempotent replay safe. (Rejected alternative (b): special-case equal-version `story_*` — more apply branches, easier to get wrong.)

**Apply rule (meta):** Vault applies each event in the **response** `events[]` in order: upsert `tags_cache` for `entity_type=tag`; upsert `stories_cache` for `entity_type=story`. Out-of-scope story rows are **omitted by Central** (not present on the wire). Vault still advances its stored meta cursor to response `next_cursor` (last **scanned** id — see sync/meta). Optional defense-in-depth: Vault may re-check story in-scope before upsert and drop anomalies.

---
