# News Digest — Full Implementation Design

| Field | Value |
|-------|-------|
| **Author** | TBD |
| **Date** | 2026-12-02 |
| **Status** | Accepted — Ready for implementation |
| **Audience** | Senior engineers / coding agents implementing MVP |

---
## Overview

News Digest lets registered contributors (humans or LLM agents) post notes to a shared **News Central**, which owns note content (including in-note modifications, retractions, and retags), the shared tag taxonomy, and story identity. Each user runs a thick **User Vault** as their **personal workspace**: tag-based inboxes, pull-sync from Central over OIDC, read/unread and catch-up state, a **local web UI**, and **MCP over Streamable HTTP** — all in one long-lived process. The **VS Code** extension is a **project workspace** client (one inbox per workspace). All local clients authenticate with Vault-issued tokens.

This document is a one-shot implementation design: concrete data models, API shapes, sync algorithm, auth flows, MCP tools, VS Code behavior, MVP cut, and PR plan. Product decisions from `docs/developer/` concepts and all former Open Questions are **resolved** (see [Key Decisions](design-decisions.md)). Sibling `design-*.md` files hold the rest of this design. Implement against them without re-litigating stack or protocol choices.

---


## Background & Motivation

### Current state

The design was written when the repo was greenfield (`README.md` + product docs). Product boundaries are decided (Central thin / Vault thick, pull-primary sync, dual auth planes, distinct contributor vs user roles). No application code, schemas, or stack exists yet.

### Pain points this design addresses

- Without concrete schemas and sync rules, implementers would invent incompatible note-mutation and retag semantics.
- Dual auth (OIDC for Central↔Vault, tokens for Vault↔clients) needs implementable flows, not slogans.
- Windows-local Vault (API + web UI + MCP HTTP) + project-scoped VS Code must be realistic (packaging, localhost HTTP, token storage).
- One-shot MVP needs a clear cut: what ships first vs deferred (push, aliases, multi-story UI polish, etc.).

### Constraints from product docs

- Central is SoT for notes; mutations and retractions are **in-note**; notes can be **retagged**; Vaults must **pull** to see changes.
- Central owns taxonomy and story identity; Vault owns inboxes, read state, local catch-up, personal UI, and MCP.
- OIDC: Central ↔ Vault. Token auth: Vault ↔ web UI / MCP / VS Code.
- Vault = personal workspace; VS Code = project workspace only (workspace-scoped config).
- Contributors post; users subscribe/read; roles are distinct even if one person holds both.

---


## Goals & Non-Goals

### Goals (MVP)

1. Central: contributor note ingest (create / modify / retract / retag), tag taxonomy CRUD (admin/contributor-scoped), story identity + membership, OIDC-protected pull API for Vaults.
2. Vault personal workspace: inbox config by tags, pull sync with cursors, local note + **stories + tags** caches, read/unread, story last-read cursors, local HTTP API, token minting, scheduled and on-demand pull, **local web UI**, **MCP Streamable HTTP**.
3. MCP (on Vault): summarize unread, story catch-up, list/open notes.
4. VS Code: workspace-scoped bind to one inbox; project news only (no global Vault admin in the extension).
5. Observable enough to debug sync and auth; secure enough for local-first + shared Central.

### Non-Goals (MVP)

- Push/webhooks from Central to Vaults.
- Per-user tag aliases / mute lists (Vault-side later).
- Multi-Vault federation or Central-side per-user delivery queues.
- Full contributor UX on Central (web UI beyond minimal admin/API); rich editorial workflows.
- Separate stdio MCP process or standalone `mcp-server` package.
- Global / multi-inbox admin inside the VS Code extension.
- End-to-end encryption of note bodies at rest on Central.
- Mobile clients.
- Automatic LLM story clustering as a required path (manual story attach is enough for MVP; auto-cluster is optional later).

---


## Proposed Design

### High-level architecture

```mermaid
flowchart TB
  subgraph contrib [Contributors]
    H[Human / CLI]
    L[LLM agent]
  end

  subgraph central_plane [News Central]
    IdP[OIDC IdP]
    API[Central HTTP API]
    DB[(Central DB)]
    IdP --- API
    API --- DB
  end

  subgraph user_machine [User machine - Windows]
    UV[User Vault personal workspace]
    VDB[(Vault DB)]
    Host[LLM host]
    VSC[VS Code project workspace]
    UV --- VDB
    Host -->|MCP Streamable HTTP + Bearer| UV
    VSC -->|Bearer vault token| UV
  end

  H -->|contributor auth| API
  L -->|contributor auth| API
  UV -->|OIDC access token + pull| API
```

Vault process surfaces: **`/v1` HTTP API**, **local web UI** (static/SPA on same origin), **`/mcp` Streamable HTTP**.

### Tech stack (decided)

| Layer | Choice | Rationale (brief) |
|-------|--------------------|-------------------|
| Language (Central + Vault + VS Code) | **TypeScript (Node 22 LTS)** | One language; strong JSON Schema / Zod ecosystem; Windows-friendly |
| Central HTTP | **Hono** | Small surface, OpenAPI-friendly |
| Vault HTTP | **Hono** | API + static web UI + MCP endpoint |
| Central DB | **PostgreSQL 16** | Relational fit for notes/tags/stories; strong concurrent writes |
| Vault DB | **SQLite** via `better-sqlite3` (file in OS user data dir) | Zero local ops on Windows; single-file backup |
| Migrations | **Drizzle** + SQL migrations | Type-safe queries |
| OIDC | Central as OIDC **resource server**; IdP **Keycloak or Authelia** (Docker Compose) |
| Validation | **Zod** + JSON Schema export | Shared request/response contracts |
| MCP SDK | Official **`@modelcontextprotocol/sdk`** Streamable HTTP | Embedded in Vault; long-lived process |
| VS Code | TypeScript extension, `axios`/`fetch` to Vault `/v1` | Project workspace client only |
| Packaging Vault | **Node + pnpm/npm CLI** (`pnpm vault` / `npx`); `vault serve` | MVP packaging; single .exe later optional |
| Monorepo | **pnpm workspaces** + `packages/*` | Shared types; decided |
| Vault OIDC secrets | **`keytar`** | OS keychain abstraction |
| MCP hosting | **In Vault** at `/mcp` (Streamable HTTP) | One process; no separate stdio package |

Historical trade-offs remain in [Alternatives Considered](design-decisions.md). Decisions are locked in [Key Decisions](design-decisions.md) / [Resolved Open Questions](design-decisions.md).

### Repository layout

```
news-digest/
  packages/
    shared/           # Zod schemas, types, error codes
    central/          # News Central service
    vault/            # User Vault: /v1 API, web UI, /mcp
    vscode-extension/ # VS Code project-workspace client
  docs/               # operator / contributor / developer docs
  README.md
```

### Conventions

- IDs: **ULID** (sortable) for notes, stories, inboxes, tokens; tags use stable **slug** (`string`, `^[a-z0-9]+(?:-[a-z0-9]+)*$`).
- Timestamps: ISO-8601 UTC (`created_at`, `updated_at`, `version_at`).
- Errors: `{ "error": { "code": "NOTE_NOT_FOUND", "message": "..." } }` with HTTP status mapping.
- Auth header: `Authorization: Bearer <token>`.
- API versioning: `/v1/...` prefix on both Central and Vault.

---
