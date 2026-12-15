# News Digest — Sync protocol

_Part of the accepted implementation design. See [developer index](README.md)._

## Sync Protocol

### Pull algorithm (Vault)

```mermaid
sequenceDiagram
  participant UV as User Vault
  participant NC as News Central

  UV->>UV: Collect subscribed tag set T from all inboxes
  UV->>NC: GET /v1/sync/meta?cursor=Cm&tags=T&known_story_ids=S
  NC-->>UV: events[] (out-of-scope stories omitted) + next_cursor=last scanned
  UV->>UV: Upsert tags_cache / stories_cache from events[]; store next_cursor
  UV->>NC: GET /v1/sync/events?cursor=Cn&tags=T&limit=100
  NC-->>UV: note events (before∪after filter)
  loop each note event in order
    UV->>UV: Apply if event.version greater than cached
    UV->>UV: Side-fetch story if story_ids miss in stories_cache
    UV->>UV: Recompute inbox membership from tag_slugs_after
    UV->>UV: Soft-remove from inboxes no longer matching
    UV->>UV: Add to inboxes newly matching (preserve read_state)
  end
  UV->>UV: Persist note + meta cursors
  alt has_more
    UV->>NC: continue both streams
  end
```

**Triggers:** (1) interval timer while logged in (default on, 60s), (2) startup after login/refresh, (3) explicit `POST /v1/sync/pull` from CLI/MCP/VS Code.

### Membership rules

1. Note matches inbox iff `note.tags` intersects `inbox.tags` (non-empty intersection).
2. On retag-out: set `inbox_notes.removed_at`; do not delete `read_state`.
3. On retag-in: upsert membership; if prior `read_state` exists, keep it.
4. Retracted notes **remain in inbox membership** and in `notes_cache` with `status=retracted` (product rule). Client **defaults**:
   - `GET /v1/inboxes/:id/notes` → `include_retracted=true`
   - `GET /v1/notes/:id` → always returns retracted notes
   - `GET /v1/catchup/unread` and MCP `news_summarize_unread` → `include_retracted=false`
   - MCP `news_list_notes` → default `include_retracted=true`; `news_get_note` always returns
   - VS Code "All notes" / Open Note → include retracted (show badge/status); Unread summarize-style views may hide

### Cursor design

- **Notes:** global monotonic `note_events.id`; **delivery** filtered by before∪after tag intersection (`tag_slugs_before` / `tag_slugs_after` columns). Same pagination spirit: prefer fill-`limit` matches; `next_cursor` must advance past examined rows (for notes, typically last returned event id when every scanned row is tag-eligible; if a future optimization skips rows, use last-scanned).
- **Meta:** global monotonic `meta_events.id` **storage**; **delivery** is tag-unfiltered for `entity_type=tag` and **subscription-/known_story scoped for `entity_type=story`** (Central omits out-of-scope story snapshots). `next_cursor` = last **scanned** id (see sync/meta pagination). Do **not** treat meta delivery as unfiltered.
- Bootstrap: `GET /v1/sync/snapshot?tags=` then set both cursors from response.

**Risk (high if before missing):** retag-in skip. Mitigation: schema + API always carry `tag_slugs_before`; filter is intersection with union; PR4 fixtures cover non-subscribed → subscribed retag.

### Story / taxonomy sync path

| Change | Delivery |
|--------|----------|
| Tag label/description/archive | `meta_events` via `GET /v1/sync/meta` — **taxonomy unfiltered** |
| Story create/title/summary/close | Stored in `meta_events`; Central **omits** out-of-scope snapshots from `events[]`; `next_cursor` still advances over scanned gaps |
| Note↔story membership | `note_events` `story_attach` / `story_detach` (**version++**, before=after tags) |
| First sight of a story id on a note | Side-fetch `GET /v1/stories/:id` into `stories_cache` |
| Cold start | Snapshot: full/subscribed `tags` + **only stories referenced by matched notes** + notes |

Aligns with `sync.md` ("notes and story updates that match … inbox tag subscriptions") and "cached as needed." Unrelated story title edits must **not** land in a tag-limited Vault (PR4 negative test).

Do not invent an alternate sync path without an ADR; this path is decided.

### Catch-up

- **Unread:** `inbox_notes` where `removed_at IS NULL` and no `read_state.read_at` (optionally exclude `status=retracted`).
- **Story progress:** notes in story with `version_at > story_cursors.last_read_version_at`; response **joins `stories_cache`** for title/summary.

---
