# Getting started (Central contributor)

You need a **registered contributor** and an **API key** (`ndc_…`). Vaults pull your notes only after they sync; posting does not push to operators.

## Local seed (dev)

From the repo root (same `PGLITE_DATA_DIR` as Central):

```powershell
$env:PGLITE_DATA_DIR = "$env:TEMP\nd-central"
$env:CENTRAL_BOOTSTRAP_ADMIN_SUB = "admin-dev"
.\scripts\seed-local.ps1
```

The script creates a contributor, tag, story, and note, and prints an `api_key`.

## Create a contributor (CLI)

With Central’s database available to the CLI:

```powershell
pnpm central -- contributors create --name "Alice" --kind human
pnpm central -- contributors key --id <contributorId>
```

Use `--kind llm` for agents, `--admin` for admin capability, optional `--oidc-sub`.

Disable: `pnpm central -- contributors disable --id <id>` (re-enable with `--enable`).

## Authenticate

```http
Authorization: Bearer ndc_…
```

Local admin bootstrap (not for production contributors): `Authorization: Bearer admin:admin-dev` or `X-Bootstrap-Admin: admin-dev` when `CENTRAL_BOOTSTRAP_ADMIN_SUB=admin-dev`.

Default Central URL: `http://127.0.0.1:8788`.

## Next

- [Posting notes](posting-notes.md)
- [CLI & HTTP](cli-and-http.md)
