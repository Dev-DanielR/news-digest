# CLI and HTTP

## CLI

Root helper: `pnpm central -- <command>` (leading `--` from pnpm is ignored).

```text
central serve
central migrate
central contributors create --name <n> [--kind human|llm] [--oidc-sub <s>] [--admin]
central contributors key --id <contributorId>
central contributors disable --id <id> [--enable]
central tags create --slug <s> --label <l> [--description <d>]
central stories create --title <t> [--summary <s>]
central notes create --contributor-id <id> --title <t> --tag <slug> [--tag ...] [--body-text <text>] [--story-id <id>]
```

Use the same `PGLITE_DATA_DIR` or `DATABASE_URL` as the running Central process when mutating data.

Package filter form:

```powershell
pnpm --filter @news-digest/central exec tsx src/cli.ts notes create --contributor-id <id> --title "Hi" --tag ai
```

## HTTP (minimal)

Base: `http://127.0.0.1:8788` (default).

```http
Authorization: Bearer ndc_…
Content-Type: application/json
```

Common contributor operations (details in [design-api.md](../developer/design-api.md)):

| Method | Path | Role |
|--------|------|------|
| `POST` | `/v1/notes` | Create note |
| `PATCH` | `/v1/notes/:id` | Modify |
| `POST` | `/v1/notes/:id/retract` | Retract |
| `PUT` | `/v1/notes/:id/tags` | Retag |
| `POST` | `/v1/stories` | Create story |
| `POST` | `/v1/notes/:id/stories` | Attach story |
| `DELETE` | `/v1/notes/:id/stories/:storyId` | Detach story |

Admin/taxonomy (`POST/PATCH /v1/tags`, `/v1/admin/*`) need admin auth.

Example create:

```powershell
$headers = @{ Authorization = "Bearer $apiKey"; "Content-Type" = "application/json" }
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8788/v1/notes" -Headers $headers -Body (@{
  title = "Hello"
  tag_slugs = @("ai")
  body = @{ /* AG-UI message parts; see shared schemas */ }
} | ConvertTo-Json -Depth 6)
```

For exact body schemas, use `@news-digest/shared` Zod types and [design-api.md](../developer/design-api.md).

## Related

- [Getting started](getting-started.md)
- [Posting notes](posting-notes.md)
- Package README: `packages/central/README.md`
