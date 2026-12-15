# Architecture

News Digest has two **core** services. The **User Vault** is the user’s personal workspace. Clients attach either to that personal workspace (web UI, MCP) or to a project lens (VS Code).

```mermaid
flowchart LR
  subgraph contributors [Contributors]
    H[Human]
    L[LLM agent]
  end

  NC[News Central]

  subgraph vault [User Vault - personal workspace]
    API[HTTP API]
    UI[Local web UI]
    MCP[MCP Streamable HTTP]
  end

  subgraph project [Project workspace]
    VSC[VS Code extension]
  end

  Host[LLM host]

  H -->|notes| NC
  L -->|notes| NC
  vault -->|OIDC pull| NC
  Host -->|Vault token| MCP
  VSC -->|Vault token| API
  UI -->|Vault token| API
```

## Core

### News Central

Thin shared service. It handles auth (OIDC for Vaults), accepts notes from registered contributors, and exposes an API for notes, tags, and stories. It is the **source of truth for notes**: creates, in-note modifications and retractions, and retags all live here. It owns the shared taxonomy and story identity. It does not track per-user read state or inbox layout.

### User Vault (personal workspace)

Thick local long-lived process. It is the user’s **global / personal workspace**: configures inboxes (tags per inbox), pull-syncs matching notes from Central over OIDC, and owns read/unread and catch-up state. One process exposes:

- **HTTP API** (`/v1`) for inbox CRUD, notes, read state, sync, tokens
- **Local web UI** for personal (non-project) reading and Vault configuration
- **MCP** over **Streamable HTTP** for LLM hosts

Local clients authenticate with Vault-issued tokens. Catch-up and summaries run against Vault data on the user’s machine.

## Clients

### Local web UI

Served by the Vault process. Manages inboxes, browses notes across inboxes, opens note bodies, marks read, and shows sync status. This is the primary human UI for personal news outside a project.

### MCP (on Vault)

Exposed by the same Vault process over Streamable HTTP. LLM hosts connect with a Vault token and call tools for summarize unread, story catch-up, and list/open notes. Tool handlers use Vault state in-process (no separate MCP daemon).

### VS Code extension (project workspace)

Connects to **one** Vault inbox with a token and surfaces news related to the **current workspace**. All extension config and data bindings are **workspace-scoped** (which inbox this project uses). The extension does not manage global Vault settings, multi-inbox admin, or personal browsing across inboxes — that stays in the Vault web UI.

## Ownership summary

| Concern | Owner |
|---------|--------|
| Note content (incl. edits, retractions, retags) | News Central |
| Shared tags and stories | News Central |
| Contributor ingest + OIDC for Vaults | News Central |
| Inboxes, tag subscriptions | User Vault |
| Cached notes + pull of updates | User Vault |
| Read / unread | User Vault |
| Tokens for local clients | User Vault |
| Personal news UI + Vault config UI | Vault local web UI |
| Summaries and catch-up tools | MCP endpoint on Vault |
| Project-scoped news UI | VS Code via Vault API |

See also: [Stories & taxonomy](stories-and-taxonomy.md), [Sync](sync.md), [Auth](auth.md), [MCP](mcp.md), [VS Code](vscode.md).
