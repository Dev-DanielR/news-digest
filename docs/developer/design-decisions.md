# News Digest — Decisions and risks

_Part of the accepted implementation design. See [developer index](README.md)._

## Alternatives Considered

_Historical only — decisions are locked in **Resolved Open Questions** / **Key Decisions**. Do not treat rows below as open picks._

### A. Language / runtime

| Option | Pros | Cons |
|--------|------|------|
| **A1 TypeScript/Node** | One stack; MCP+VS Code native; fast iteration | Weaker CPU isolation; packaging heavier than Go |
| **A2 Go (Central+Vault) + TS clients** | Single binaries; easy Windows; strong concurrency | Two languages; MCP still TS |
| **A3 Python (Central+Vault)** | LLM ecosystem | Weaker packaging for long-running Vault on Windows |
| **A4 .NET** | Excellent Windows | Weaker MCP ecosystem fit |

### B. Central database

| Option | Pros | Cons |
|--------|------|------|
| **B1 PostgreSQL** | Relational integrity; mature | Ops burden |
| **B2 SQLite (Central)** | Simple | Weak concurrent writer for multi-contributor |
| **B3 Document DB (Mongo)** | Flexible notes | Weaker relational tags/stories |

### C. Vault storage

| Option | Pros | Cons |
|--------|------|------|
| **C1 SQLite** | Simple backup; local-first | Concurrent writers limited (OK for single user) |
| **C2 LiteFS / libsql remote** | Sync across user machines | Complexity |
| **C3 Postgres local** | Parity with Central | Heavy for desktop |

### D. OIDC IdP approach

| Option | Pros | Cons |
|--------|------|------|
| **D1 External IdP (Keycloak/Authelia/Auth0)** | Standard; less security code | Extra deploy dependency |
| **D2 Central-embedded OIDC (e.g. oidc-provider)** | One binary | More code to secure |
| **D3 SaaS-only Auth0/Clerk** | Fast MVP | Vendor lock-in; offline-dev friction |

### E. Note mutation representation

| Option | Pros | Cons |
|--------|------|------|
| **E1 In-place row + event log** | Simple SoT; good sync | Full body history not default |
| **E2 Append-only revisions table as SoT** | Perfect history | Heavier reads |
| **E3 CRDT/event sourcing pure** | Strong audit | Overkill for MVP |

### F. Story clustering

| Option | Pros | Cons |
|--------|------|------|
| **F1 Manual attach only** | Predictable | Contributor toil |
| **F2 LLM suggest + human confirm** | Scale | Cost; need review UX |
| **F3 Fully automatic LLM** | Low toil | Wrong clusters; trust issues |

### G. Sync cursor

| Option | Pros | Cons |
|--------|------|------|
| **G1 Global monotonic event id + tag filter** | Simple | Filter edge cases on retag-in |
| **G2 Per-tag cursors** | Precise | Retags and multi-tag notes harder |
| **G3 Per-note `updated_at` page** | Obvious | Clock skew; missed ordering |

### H. Vault packaging

| Option | Pros | Cons |
|--------|------|------|
| **H1 Node + pnpm/npm** | Fast MVP | Requires Node on PATH |
| **H2 Single executable (SEA/pkg)** | Easy Windows UX | Build complexity |
| **H3 Windows service** | Always-on | Installer elevation |

### I. MCP hosting

| Option | Pros | Cons |
|--------|------|------|
| **I1 Separate stdio process** | Classic local MCP | Extra process; duplicates lifecycle vs long-lived Vault |
| **I2 Vault embeds MCP Streamable HTTP** | One process; matches `vault serve`; hosts connect by URL | Hosts must support Streamable HTTP + Bearer |
| **I3 Stdio wrapper that proxies to Vault** | Spawning hosts keep working | Second binary; still need serve up |

### J. Deployment of Central

| Option | Pros | Cons |
|--------|------|------|
| **J1 Single VM/Docker Compose** | Simple | Manual HA |
| **J2 Kubernetes** | Scale | Overkill early |
| **J3 Serverless + managed PG** | Low ops | Cold start; WS/long pull less natural |

### K. Story / taxonomy entity sync

| Option | Pros | Cons |
|--------|------|------|
| **K1 Parallel `meta_events` + scoped story filter + unfiltered tags** (reference) | Matches subscription wording; empty in-scope stories still update via known_story_ids / side-fetch | Second stream; filter logic |
| **K2 Side-fetch stories on note apply + periodic full taxonomy GET only** | No story meta filter | Title edits for quiet stories need poll; more RTTs |
| **K3 Fold tag/story upserts into `note_events` with nullable `note_id`** | One cursor | Muddies note revision rules |
| **K4 Unfiltered meta for tags and stories** | Simple | Diverges from product "match subscriptions"; metadata leak |

### L. Sync event note body delivery

| Option | Pros | Cons |
|--------|------|------|
| **L1 Inline full note snapshot per event** | One round-trip; easy apply | Bandwidth; p95 risk on large bodies |
| **L2 Event envelope + `GET /v1/notes/:id` if hash/revision miss** | Smaller streams | Extra RTT; more failure modes |
| **L3 Inline snapshot but body truncated + separate blob fetch** | Compromise | Complexity |

### M. Vault pull scheduling

| Option | Pros | Cons |
|--------|------|------|
| **M1 Timer interval while logged in (e.g. 60s)** | Fresh without user action | Battery/CPU; IdP refresh chatter |
| **M2 On-demand only (CLI/MCP/VS Code pull)** | Simple | Stale until user remembers |
| **M3 Pull-on-client-request + optional timer** | Balanced | Two knobs to tune |

---


## Resolved Open Questions

All former Open Questions are **final**. Do not re-open without an ADR.

| # | Topic | Decision |
|---|--------|----------|
| 1 | Language | **A** TypeScript/Node throughout |
| 2 | Central DB | **A** PostgreSQL |
| 3 | Vault DB | **A** SQLite file in user data dir (`better-sqlite3`) |
| 4 | OIDC IdP | **A** Keycloak or Authelia in Docker Compose (self-host) |
| 5 | Contributor auth | **C** Both IdP role `contributor` / `notes:write` **and** API keys |
| 6 | Note body format | **AG-UI** — `body` is AG-UI event stream JSON (`protocol: ag-ui`, `protocol_version: 1.0`), not Markdown. Pin: https://docs.ag-ui.com/concepts/messages , https://docs.ag-ui.com/ |
| 7 | Mutation storage | In-place row + **`version` in-row** + `note_events` log (term **`version`** / **`version_at`** everywhere) |
| 8 | Story clustering MVP | **A** Manual only |
| 9 | Sync cursor | **A** Global event id + tag filter (before∪after) |
| 10 | Vault packaging | **A** Node + pnpm/npm CLI for MVP |
| 11 | MCP hosting | **I2** Embedded in Vault at `/mcp` (Streamable HTTP); no separate stdio package |
| 11b | Vault personal UI | Local web UI served by `vault serve` (same process); VS Code is project-only |
| 12 | Vault secrets | **C** OS keychain abstraction (`keytar`) |
| 13 | Central HTTP | **A** Hono |
| 14 | Monorepo | **A** pnpm workspaces |
| 15 | Vault bind | **A** `127.0.0.1:8787` |
| 16 | Summarization | **A** MCP returns digests (AG-UI text extract); host LLM summarizes |
| 17 | Deploy | **A** Docker Compose (Central + PG + IdP) |
| 18 | Retag-out | **A** Soft-remove from inbox (keep cache) |
| 19 | Story/taxonomy sync | **A** Parallel `meta_events`; scoped stories + side-fetch; tags unfiltered |
| 20 | Sync body delivery | **A** Inline full note snapshot for MVP |
| 21 | Pull scheduling | **C** Pull on MCP/VS Code request + timer (**timer default on**, 60s) |
| 22 | Contributor bootstrap | **A** Admin HTTP APIs + env bootstrap admin `sub` |
| 23 | Story create/patch | **A** Any contributor with `notes:write` (and admin) |
| 24 | Unknown tags | **A** Reject `400 TAG_NOT_FOUND` |

---


## Key Decisions

### Locked by product docs

1. **Two core services: thin News Central + thick User Vault** — ownership of shared SoT vs personal state (`architecture.md`).
2. **Vault is the personal workspace** (HTTP API + local web UI + MCP). **VS Code is project-workspace only** (one inbox; workspace-scoped config). Clients talk to Vault only.
3. **Central is SoT for notes; mutations/retractions are in-note; retags allowed** — Vault caches and must pull.
4. **Pull-primary sync** — no Central push queues required.
5. **OIDC for Central ↔ Vault; Vault-issued tokens for web UI / MCP / VS Code** — dual auth planes.
6. **Central owns taxonomy + story identity; Vault owns inboxes, read/unread, catch-up, personal UI, MCP**.
7. **Contributor vs user roles are distinct**.
8. **Read state stays with note id across retags**.
9. **Retracted notes remain visible as retracted after pull**.

### Resolved from Open Questions (implement these)

10. **TypeScript/Node 22** across Central, Vault, shared, VS Code — one language.
11. **PostgreSQL** for Central; **SQLite** (`better-sqlite3`) for Vault in OS user data dir.
12. **Hono** for Central and Vault HTTP (incl. static web UI + `/mcp`); **pnpm workspaces** monorepo; **Drizzle** migrations; **Zod** contracts.
13. **OIDC IdP:** Keycloak or Authelia via Docker Compose; Central is resource server.
14. **Contributor auth:** both IdP `notes:write` and hashed API keys.
15. **Note body is AG-UI 1.0 JSON event stream** (`body.protocol = "ag-ui"`), not Markdown; web UI / MCP / VS Code extract/render text parts; size ≤ 256 KiB JSON.
16. **Mutations:** in-place note row with normative in-row **`version`** / **`version_at`**, plus **`note_events`** (always include `tag_slugs_before`/`after`); attach/detach bump `version`.
17. **Manual story clustering only** for MVP; contributors with `notes:write` (or admin) create/patch stories.
18. **Sync:** global `note_events.id` + before∪after tag filter; parallel scoped `meta_events`; inline note snapshots; Central omits out-of-scope story meta; `next_cursor` = last scanned.
19. **Vault packaging:** Node + pnpm/npm CLI; `vault serve`; bind **`127.0.0.1:8787`**; secrets via **`keytar`**; no separate `mcp-server` package.
20. **MCP:** embedded in Vault at **`/mcp`** (Streamable HTTP) with Vault Bearer auth; digests for host LLM summarize.
21. **Pull scheduling:** client-triggered pull + background timer default on (60s) + startup pull.
22. **Retag-out:** soft-remove inbox membership; keep cache/read_state.
23. **Bootstrap:** admin HTTP + `CENTRAL_BOOTSTRAP_ADMIN_SUB`; unknown tags → `TAG_NOT_FOUND`.
24. **Deploy:** Docker Compose for Central + PostgreSQL + IdP.
25. **Vault local web UI** for personal inbox config and non-project reading; VS Code does not own global Vault admin.

Former Open Questions are recorded as **Resolved Open Questions** above — not open for re-litigation in implementation.



## Risks (summary)

| Risk | Severity | Mitigation |
|------|----------|------------|
| Retag-in missed by tag-filtered cursor | High | `tag_slugs_before`+`after` columns; before∪after filter; PR4 fixtures |
| `story_attach` skipped (version not bumped) | High | Attach/detach **version++**; PR4/PR7b fixtures |
| Global story meta vs subscriptions | High | Scoped story meta + snapshot; negative PR4 test |
| Story UI without entity cache | High | `stories_cache`/`tags_cache` + scoped meta / snapshot / side-fetch |
| Localhost bind mistake | High | Hard default + startup check |
| Inline snapshot bandwidth | Medium | Body cap 256 KiB; inline snapshots decided; load test in PR11 |
| Stale Vault without pull habit | Medium | Timer default on + client pull |
| Scope creep into push/LLM clustering | Medium | MVP cut table; PR plan gates |
| Dual auth confusion | Medium | Docs + integration tests; MCP/web share Vault token plane |
| Event log / DB growth | Low-Med | Accept for MVP; monitor row count |

---


## References

- `C:\Users\User\Projects\news-digest\README.md`
- `C:\Users\User\Projects\news-digest\docs\architecture.md`
- `C:\Users\User\Projects\news-digest\docs\stories-and-taxonomy.md`
- `C:\Users\User\Projects\news-digest\docs\sync.md`
- `C:\Users\User\Projects\news-digest\docs\auth.md`
- `C:\Users\User\Projects\news-digest\docs\mcp.md`
- `C:\Users\User\Projects\news-digest\docs\vscode.md`
- Model Context Protocol — https://modelcontextprotocol.io/ ; Streamable HTTP transport (Vault `/mcp`)
- AG-UI — https://docs.ag-ui.com/ ; messages https://docs.ag-ui.com/concepts/messages (MVP `protocol_version` 1.0)
- OIDC Core / PKCE — OpenID specifications

---
