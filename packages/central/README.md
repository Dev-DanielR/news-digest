# @news-digest/central

News Central HTTP service: notes, tags, stories, contributor admin, and Vault pull sync.

## Quick start

```bash
pnpm install
pnpm --filter @news-digest/shared build
pnpm --filter @news-digest/central build
pnpm --filter @news-digest/central start   # PORT=8788, embedded PGlite
```

CLI:

```bash
pnpm --filter @news-digest/central exec tsx src/cli.ts migrate
pnpm --filter @news-digest/central exec tsx src/cli.ts contributors create --name Alice --admin
pnpm --filter @news-digest/central exec tsx src/cli.ts contributors key --id <id>
pnpm --filter @news-digest/central exec tsx src/cli.ts tags create --slug typescript --label TypeScript
pnpm --filter @news-digest/central exec tsx src/cli.ts notes create --contributor-id <id> --title "Hi" --tag typescript --body-text "hello"
```

## Database

- Default: embedded **PGlite** (no Docker). Optional `PGLITE_DATA_DIR` for persistence.
- If `DATABASE_URL` is set, uses `postgres` (postgres.js) against that URL.

## Auth (MVP)

| Mechanism | Use |
|-----------|-----|
| `Authorization: Bearer <api_key>` | Contributor (`ndc_…` key; SHA-256 stored) |
| `X-Bootstrap-Admin: <sub>` | Admin when `<sub>` equals `CENTRAL_BOOTSTRAP_ADMIN_SUB` |
| `Authorization: Bearer admin:<sub>` | Same bootstrap admin |
| `Authorization: Bearer <oidc_sub>` | Match `contributors.oidc_sub`, or `CENTRAL_DEV_OIDC_SUB` stub |

Admin-only: `/v1/admin/*`, `POST/PATCH /v1/tags`. Notes/stories write: contributor API key or admin with `contributorId`. Sync pull: any authenticated principal.

## Env

| Var | Default | Meaning |
|-----|---------|---------|
| `PORT` | `8788` | HTTP listen port (Vault uses 8787) |
| `HOST` | `127.0.0.1` | Bind address |
| `DATABASE_URL` | unset | Postgres URL; else PGlite |
| `PGLITE_DATA_DIR` | in-memory | PGlite data directory |
| `CENTRAL_BOOTSTRAP_ADMIN_SUB` | unset | Bootstrap admin subject |
| `CENTRAL_DEV_OIDC_SUB` | unset | Dev OIDC stub bearer value |
| `LOG_LEVEL` | `info` | pino level |

## HTTP `/v1`

- `GET /v1/health`
- Admin contributors + API keys + disable
- Tags / stories / notes (create, patch, retract, retag, story attach/detach)
- `GET /v1/sync/events|meta|snapshot`
