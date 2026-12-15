# Auth and contributors

Two auth planes: **OIDC** between Vault and Central, **tokens** between local clients and the Vault.

```mermaid
flowchart TB
  subgraph central_plane [News Central plane]
    IdP[OIDC provider / Central]
    NC[News Central API]
    IdP --- NC
  end

  subgraph vault [User Vault - personal workspace]
    UV[Vault process]
  end

  subgraph local_clients [Local clients]
    UI[Local web UI]
    Host[LLM host via MCP HTTP]
    VSC[VS Code project workspace]
  end

  UV -->|OIDC| IdP
  UV -->|API with OIDC access token| NC
  UI -->|Vault token| UV
  Host -->|Vault token| UV
  VSC -->|Vault token| UV
```

## Roles

### Contributors

Registered parties that **post notes** to Central. A contributor may be a human or an LLM-backed agent. Only registered contributors can ingest notes. Contributor auth to Central is separate from Vault sync; details can follow the same OIDC IdP or a dedicated contributor path.

### Users

People who **subscribe and read**. They configure Vault inboxes (personal workspace), pull notes by tag, and track read state. A person can be both a contributor and a user; the roles stay distinct in the API.

## News Central ↔ User Vault (OIDC)

The Vault acts as an OIDC client when syncing with Central. The user (or a machine identity they control) signs in via the IdP; the Vault uses the resulting access token to call Central’s API. Central never sees Vault read state.

## User Vault ↔ local clients (tokens)

The local web UI, LLM hosts (MCP Streamable HTTP), and the VS Code extension authenticate to the **local Vault** with Vault-issued tokens. Central does not authenticate these clients. The Vault is the trust boundary for the personal workspace and all local extensions.

## What Central does not do

Central does not issue or validate tokens for the web UI, MCP, or VS Code. Those stay on the Vault.

See also: [Architecture](architecture.md), [Sync](sync.md).
