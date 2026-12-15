# MCP

MCP runs **inside the User Vault process** and is exposed over **Streamable HTTP** on the same loopback server as the Vault HTTP API (for example `http://127.0.0.1:8787/mcp`). LLM hosts authenticate with a **Vault-issued token**. Tools help the user glance at news and catch up without opening every note.

## Transport

- **Streamable HTTP** (MCP standard remote/local HTTP transport), not stdio.
- Same long-lived `vault serve` process as `/v1` and the local web UI.
- Authorization: `Authorization: Bearer <vault_token>` (same token plane as other Vault clients).

Hosts point their MCP config at the Vault MCP URL and supply the token; they do not spawn a separate news-digest MCP binary.

## Intended tools (sketch)

- **Summarize unread** — short summary of unread notes in one or more inboxes.
- **Story catch-up** — what has developed on followed stories since the user last read them.
- **List / open notes** — browse or fetch specific notes the Vault already holds (including retracted or updated copies after the last pull).

Exact tool names and schemas are in [design-clients.md](design-clients.md). All of them read Vault state (subscriptions, unread, story cursors) in-process — not Central directly.

## Why on the Vault

Summaries and catch-up need personal read state. Embedding MCP in the Vault keeps that data on the user’s machine, shares one process and DB with the personal workspace, and matches the thick-Vault design. Freshness of note content still depends on the Vault’s pull from Central.

See also: [Architecture](architecture.md), [Auth](auth.md), [Sync](sync.md), [design-clients.md](design-clients.md).
