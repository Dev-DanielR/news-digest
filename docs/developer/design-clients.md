# News Digest — Clients (MCP, web UI, VS Code)

_Part of the accepted implementation design. See [developer index](README.md)._

## MCP Tool List Sketch

Hosted **in `packages/vault`** at **`/mcp`** (Streamable HTTP). LLM host config: Vault MCP URL + Bearer token.

| Tool name | Description | Key params | Vault service / equivalent |
|-----------|-------------|------------|------------------------------|
| `news_summarize_unread` | Summarize unread notes in inbox(es) | `inbox_id?`, `limit?`, `max_chars?` | catch-up unread (`include_retracted=false`) |
| `news_story_catchup` | What changed on stories since last read | `inbox_id?`, `story_id?`, `limit?` | catch-up stories (`stories_cache`) |
| `news_list_notes` | List notes in an inbox | `inbox_id`, `unread_only?`, `include_retracted?` (default **true**), `limit?`, `cursor?` | inbox notes list |
| `news_get_note` | Fetch one note by id (incl. retracted) | `note_id` | get note |
| `news_mark_read` | Mark note read/unread | `note_id`, `read` | mark read |
| `news_pull` | Trigger Vault↔Central pull | (none) | sync pull |
| `news_list_inboxes` | List inboxes | (none) | list inboxes |

Summarization: MCP returns digests via **AG-UI text extraction** (title + extracted text, truncated to `max_chars`); **host LLM** summarizes. Central is never used for summarize.

---


## Vault local web UI (personal workspace)

- Served by `vault serve` (same process/port as `/v1` and `/mcp`).
- **Owns:** inbox create/edit/delete (tags), browse notes across inboxes, open note (AG-UI text; tools/reasoning collapsed by default), mark read, sync status / pull, token mint/revoke display.
- **Does not:** talk to Central directly; use OIDC in the browser (Vault process holds OIDC via CLI `vault login`).
- Primary human UI for personal (non-project) news.

---


## VS Code Extension Behavior Sketch

**Project workspace client only** — no global Vault configuration in the extension.

- **Config (workspace-scoped only):** `newsDigest.vaultUrl` (default `http://127.0.0.1:8787`), `newsDigest.token` (SecretStorage, workspace-associated), `newsDigest.inboxId` (per-workspace `settings` or `.vscode/news-digest.json`). No user-global inbox manager.
- **Views:** Activity bar container "News Digest" with TreeView: Unread / Stories / All notes for the **bound inbox**. Stories nodes use **`stories_cache`** via catch-up/list APIs (title, summary, closed). Tag labels from **`tags_cache`** when showing note tags. **Open Note** renders AG-UI text-message events (tool/reasoning sections collapsed by default).
- **Commands:** `News Digest: Pull` (`POST /v1/sync/pull`), `Mark Read`, `Open Note`, `Bind Inbox to Workspace`, `Set Vault Token` (for this workspace).
- **Defaults:** All notes + Open Note **show retracted** with status decoration; Unread folder uses catch-up defaults (excludes retracted).
- **Badges:** unread count on view icon via periodic poll (`GET catchup/unread` count) every **60s** + on window focus. Status bar shows Vault `last_error` from `sync/status`. Freshness depends on Vault timer + pull-on-command; extension unread poll is **local cache**, not Central.
- **Boundary:** never calls Central; never uses OIDC; never configures other inboxes or Vault-wide settings (use Vault web UI / CLI).

---
