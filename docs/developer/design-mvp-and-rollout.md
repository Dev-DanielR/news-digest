# News Digest — MVP and rollout

_Part of the accepted implementation design. See [developer index](README.md)._

## Rollout Plan

1. **Feature flags (Central):** `ff_sync_events_v1`, `ff_contributor_api_keys` — env-based for MVP.
2. **Stages:** (a) Central + local Vault CLI sync, (b) Vault MCP HTTP + web UI, (c) VS Code project client, (d) harden auth/IdP.
3. **Rollback:** API versioning `/v1`; Vault tolerates unknown event types (skip + log); DB migrations forward-only with expand/contract.
4. **Windows:** document Node install; `vault` as `pnpm vault` / `npx`; path separators tested in e2e.
5. **Effort framing:** PR effort bands S/M/L below; critical path **PR1 → PR2 → PR3 → PR4 → PR7a → PR7b → PR10**. PR5 ∥ PR4 after PR3; PR6 ∥ Central track after PR1; PR8 ∥ PR9 after PR7b. Small team (~1-2 engineers): expect roughly **multi-week** MVP if L items land sequentially — not a weekend.

---


## MVP Scope Cut vs Later

| MVP | Later |
|-----|-------|
| Manual story attach on note create/update | LLM auto-clustering |
| Pull-only sync | Push/webhooks |
| SQLite Vault + Postgres Central | Managed multi-tenant Central hardening |
| Loopback HTTP Vault | Optional local TLS / named pipe |
| Basic tag taxonomy CRUD | Hierarchies, aliases, mutes |
| MCP digest tools on Vault `/mcp` | Rich multi-turn research agents |
| Vault local web UI (personal workspace) | Polished SPA / mobile |
| One inbox per VS Code workspace (project only) | Multi-inbox / multi-root in the extension |
| In-place note + `version` + event log; AG-UI bodies | Full body-history browser; live AG-UI streaming ingest |
| Single Central deployment | HA / read replicas |

---


## PR Plan

Ordered, independently mergeable PRs for the decided TypeScript / pnpm monorepo. Effort: **S** (~1 day), **M** (~2-4 days), **L** (~1 week). Critical path: **PR1 → PR2 → PR3 → PR4 → PR7a → PR7b → PR8 → PR10**.

### PR1 — Monorepo skeleton + shared contracts
- **Effort:** S
- **Files/components:** `package.json`, `pnpm-workspace.yaml`, `packages/shared` (Zod schemas for Note (AG-UI body), Tag, Story, NoteSyncEvent with `tag_slugs_before`/`after`, MetaSyncEvent, AG-UI text-extract helper, error codes), ESLint/Prettier/tsconfig baselines, CI lint/typecheck workflow, root README pointer to docs.
- **Dependencies:** none
- **Description:** Establish workspace layout and versioned JSON/Zod contracts so later PRs share types without inventing shapes; CI blocks broken types early.

### PR2 — Central DB migrations + domain repositories
- **Effort:** M
- **Files/components:** `packages/central` schema for contributors, tags, stories, notes, note_tags, story_notes, `note_events` (incl. `tag_slugs_before`), `meta_events`; migration runner; seed bootstrap admin helper; repository unit tests.
- **Dependencies:** PR1
- **Description:** Persist canonical note SoT, note event log, and meta event log without HTTP yet.

### PR3 — Central HTTP API: admin, taxonomy, stories, contributor notes CRUD
- **Effort:** M
- **Files/components:** Admin contributor lifecycle routes; `/v1/tags` (admin write); `/v1/stories` (contributor `notes:write` create/patch); `/v1/notes` (+ modify/retract/retag/story attach with **version++**); `TAG_NOT_FOUND` / `STORY_NOT_FOUND`; AG-UI body validation; size-limit validation; API-key + OIDC contributor auth; OpenAPI stub; `curl` + `central` CLI (contributor, key, story create, post note); emit `note_events` + `meta_events`.
- **Dependencies:** PR2
- **Description:** Enable registered ingest and taxonomy/story management without inventing registration at e2e time.

### PR4 — Central sync pull API
- **Effort:** M
- **Files/components:** `GET /v1/sync/events`, `GET /v1/sync/meta` (scoped stories), `GET /v1/sync/snapshot` (notes+tags+membership-scoped stories+cursors); before∪after tag filter; `limit` max enforcement.
- **Dependencies:** PR3
- **Description:** Deliver pull-primary protocol including taxonomy/story entity sync required by Vaults.
- **Fixtures (required):** retag non-subscribed→subscribed; attach after modify (version bump); two successive attaches; retag+attach ordering; unrelated story title edit does **not** appear in `events[]` or snapshot; in-scope story title edit does; **meta gap:** many out-of-scope story rows then one in-scope → empty or partial pages with `next_cursor` = last scanned (not stuck); scan-bound stop still sets `has_more`.

### PR5 — Central OIDC resource-server wiring
- **Effort:** M
- **Files/components:** JWKS validation, audience/scope checks, Docker Compose sample IdP (or SaaS config docs); separate contributor vs vault vs admin scopes.
- **Dependencies:** PR3 (can parallel PR4 after PR3)
- **Description:** Lock Plane A auth so Vault can call Central securely.

### PR6 — Vault DB + local HTTP core
- **Effort:** M
- **Files/components:** `packages/vault` SQLite schema (`notes_cache`, `tags_cache`, `stories_cache`, inboxes, read_state, tokens, pull_cursors), inbox CRUD, token mint/revoke, health (loopback unauth ok/version), bind-loopback guard, Windows user-data path, `vault serve` skeleton (Hono mounts for `/v1`).
- **Dependencies:** PR1
- **Description:** Thick Vault personal-workspace process with local trust boundary and caches; no Central integration yet.

### PR7a — Vault OIDC login + pull fetch
- **Effort:** M
- **Files/components:** `vault login` / `logout` / `status` (PKCE loopback + optional device code); keytar token storage; fetch `sync/meta` + `sync/events` (+ snapshot bootstrap) to disk/log; `POST /v1/sync/pull` stub that fetches without full apply; refresh handling.
- **Dependencies:** PR4, PR5, PR6
- **Description:** Prove auth and byte-level pull on Windows before membership complexity.

### PR7b — Vault apply engine + catch-up APIs
- **Effort:** M
- **Files/components:** Event apply (`version > cached` including `story_*`), meta upsert (tags always; stories in-scope only), story side-fetch on miss, inbox membership re-eval, read_state, story cursors, catch-up endpoints, background pull timer (default on), `sync/status` fields.
- **Dependencies:** PR7a
- **Description:** End-to-end Central→Vault semantic sync and personal state APIs for clients.
- **Fixtures:** same attach/retag ordering cases as PR4 applied into SQLite caches; out-of-scope story meta skipped.

### PR8 — Vault MCP Streamable HTTP + local web UI MVP
- **Effort:** L
- **Files/components:** In `packages/vault`: `/mcp` Streamable HTTP with `news_*` tools (in-process services); Bearer vault token auth; host config example; minimal local web UI (inbox CRUD, note list/open AG-UI text, mark read, sync status/pull, token mint display); retracted defaults per surface; tests.
- **Dependencies:** PR7b
- **Description:** Personal-workspace human UI and LLM MCP on the same long-lived Vault process; no separate `mcp-server` package.

### PR9 — VS Code extension MVP (project workspace)
- **Effort:** M
- **Files/components:** `packages/vscode-extension` TreeView (stories from cache), workspace-scoped SecretStorage token + inbox binding, pull/mark-read commands, unread badge poll, sync error status bar. No global Vault admin UI.
- **Dependencies:** PR7b
- **Description:** Project-linked inbox UI without talking to Central; personal config stays in Vault web UI / CLI.

### PR10 — Docker Compose + e2e smoke
- **Effort:** M
- **Files/components:** Compose for Central+PG(+IdP); scripts using PR3 CLI/curl: seed admin → create contributor → post note → `vault login` → pull → MCP HTTP tools list / web UI smoke; CI workflow; Windows notes in README.
- **Dependencies:** PR5, PR7b, PR8
- **Description:** Reproducible path for one-shot verification of MVP.

### PR11 — Observability + hardening
- **Effort:** S-M
- **Files/components:** pino structured logs, basic metrics, rate-limit tuning, sync status surfacing, security headers/bind checks, token scope enforcement audit, load test of sync/events with large bodies.
- **Dependencies:** PR10
- **Description:** Production-readiness pass without changing product semantics.

---


## Revision Summary

_Initial draft 2026-12-02 from product docs. Revisions 2–4 closed review gaps (caches, before∪after, scoped meta, attach version++, authz, TAG_NOT_FOUND, sync/meta cursor semantics). Revision 5: all Open Questions resolved as FINAL — TS/Node, Postgres/SQLite, Hono, pnpm, Keycloak/Authelia Compose, dual contributor auth, AG-UI note bodies, in-row `version` + `note_events`, manual stories, sync/packaging/MCP/keytar/pull timer decisions locked; Status Accepted — Ready for implementation; Open Questions replaced with Resolved table; Key Decisions expanded. Revision 6: Vault as personal workspace (local web UI + MCP Streamable HTTP on `vault serve`); VS Code project-workspace only; drop separate stdio `mcp-server` package; PR8/PR9/PR10 and Key Decisions updated._
