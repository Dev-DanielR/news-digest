# Developer docs

For **repo developers** changing News Digest. Design status: **Accepted** — implement against these docs; do not re-litigate [Key Decisions](design-decisions.md).

Vault operators: see [`docs/operator/`](../operator/). News Central note authors: see [`docs/contributor/`](../contributor/).

## Concepts

| Doc | Topic |
|-----|--------|
| [Architecture](architecture.md) | Central, Vault, clients, ownership |
| [Stories & taxonomy](stories-and-taxonomy.md) | Notes, mutations, stories, tags |
| [Sync](sync.md) | Pull model, note updates, catch-up |
| [Auth](auth.md) | OIDC vs Vault tokens; roles |
| [MCP](mcp.md) | MCP on Vault (transport / why) |
| [VS Code](vscode.md) | Project workspace boundary |

## Implementation design

Split from the former monolithic design doc. Start with [overview](design-overview.md).

| Doc | Topic |
|-----|--------|
| [Overview](design-overview.md) | Goals, stack, layout, conventions |
| [Data model](design-data-model.md) | Central + Vault schemas |
| [API](design-api.md) | `/v1` contracts |
| [Sync protocol](design-sync-protocol.md) | Cursors, before∪after, membership |
| [Auth flows](design-auth-flows.md) | OIDC + Vault tokens |
| [Clients](design-clients.md) | MCP tools, web UI, VS Code sketches |
| [Observability & security](design-observability-security.md) | Logging, threats |
| [Decisions & risks](design-decisions.md) | Alternatives, resolved questions, Key Decisions |
| [MVP & rollout](design-mvp-and-rollout.md) | Scope cut, PR plan, revisions |

## Deferred / later

Near-term follow-ups (see also [MVP & rollout](design-mvp-and-rollout.md)):

- Full OIDC Auth Code + PKCE (Vault login currently `--token` / env)
- Docker Compose for Central + Postgres + IdP
- MCP Streamable HTTP polish (minimal JSON-RPC `POST /mcp` already present)
- VS Code extension packaging
