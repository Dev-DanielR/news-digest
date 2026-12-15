# News Digest

News digest service that accepts notes from contributors (human or LLM), maintains a taxonomy of tags, and keeps track of developing stories.

Users can:

- Set up inboxes that receive notes by tag (Vault personal workspace)
- Follow story timelines as coverage develops
- Read individual notes and track read/unread locally
- Use the Vault local web UI for personal news and Vault configuration
- Use MCP (on the Vault, over HTTP) to summarize unread news and catch up on stories *(later)*
- Use a VS Code extension for **project-scoped** news in the editor *(later)*

## Architecture at a glance

**Core**

- **News Central** — source of truth for notes (create, in-note modify/retract, retag), shared tags and stories, contributor ingest, OIDC for Vaults
- **User Vault** — personal workspace: inboxes, pull sync, read/unread, tokens, local web UI, MCP over HTTP

**Clients**

- **Vault local web UI** — personal reading and inbox/Vault configuration (primary way to test today)
- **MCP** — LLM tools against the Vault (deferred polish)
- **VS Code extension** — project-scoped inbox (deferred)

Central stays thin; the Vault owns personal state. Sync is pull-primary: note changes on Central appear in the Vault only after a pull.

## Packages

| Package | Role | Default port |
|---------|------|--------------|
| `packages/shared` | Zod schemas, AG-UI helpers, errors | — |
| `packages/central` | News Central (Hono + PGlite or Postgres) | `8788` |
| `packages/vault` | Personal workspace (`/v1`, web UI, `/mcp`) | `8787` |
| `packages/vscode-extension` | Project-scoped inbox TreeView (later) | — |

Local Central uses embedded **PGlite** by default. Set `PGLITE_DATA_DIR` for persistence across restarts, or `DATABASE_URL` for real Postgres.

## Quick start (web UI test loop)

More detail: [operator guides](docs/operator/).

```powershell
pnpm install
pnpm build
pnpm test
```

### 1. Persistent Central + seed

```powershell
$env:PGLITE_DATA_DIR = "$env:TEMP\nd-central"
$env:CENTRAL_BOOTSTRAP_ADMIN_SUB = "admin-dev"

# Seed contributor, tag `ai`, story, and a note (prints api_key)
.\scripts\seed-local.ps1

# Serve Central with the SAME PGLITE_DATA_DIR
$env:PORT = "8788"
pnpm --filter @news-digest/central start
```

Auth for Central pull/admin: contributor API key (`ndc_…`), or `Authorization: Bearer admin:admin-dev` / `X-Bootstrap-Admin: admin-dev`.

### 2. Vault login + serve

In another terminal (paste the `api_key` from seed):

```powershell
pnpm --filter @news-digest/vault exec tsx src/cli.ts login --token <ndc_…> --central-url http://127.0.0.1:8788
pnpm --filter @news-digest/vault exec tsx src/cli.ts serve
```

(`pnpm vault -- …` also works; the CLI ignores a leading `--` from pnpm.)

### 3. Browser

1. Open `http://127.0.0.1:8787/`
2. Click **Bootstrap first token** (or paste an `ndv_` token from `pnpm vault -- token-mint --name web`)
3. Create an inbox with tag `ai`
4. Click **Pull**
5. Open the note, mark read; use **Stories** for catch-up when notes are attached to stories

## Docs

**Vault operators** — [Web UI](docs/operator/vault-web-ui.md) · [Tokens & login](docs/operator/tokens-and-login.md) · [MCP](docs/operator/mcp.md) · [VS Code](docs/operator/vscode.md) · [index](docs/operator/README.md)

**News contributors** — [Getting started](docs/contributor/getting-started.md) · [Posting notes](docs/contributor/posting-notes.md) · [CLI & HTTP](docs/contributor/cli-and-http.md) · [index](docs/contributor/README.md)

**Developers** — [Architecture](docs/developer/architecture.md) · [Sync](docs/developer/sync.md) · [Auth](docs/developer/auth.md) · [Design overview](docs/developer/design-overview.md) · [index](docs/developer/README.md)
