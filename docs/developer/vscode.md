# VS Code extension

The VS Code extension is a **project workspace** client. It connects to **one User Vault inbox** with a **Vault-issued token** and surfaces news related to the current project.

Personal / global Vault work (create inboxes, change tag subscriptions, browse all inboxes, mint tokens, sync hygiene) lives in the **Vault local web UI**, not in the extension.

## Behavior (sketch)

- Bind the **workspace** to a single inbox (tag set chosen for that project). Binding and secrets are workspace-scoped (`settings` / `.vscode/news-digest.json` / SecretStorage keyed to the workspace).
- Show notes and story updates that match that inbox (as of the Vault’s last pull from Central).
- Use Vault read/unread so status stays consistent with MCP and the Vault web UI.

## Boundary

- Talks only to the local Vault HTTP API. Does not call News Central; does not use OIDC against Central.
- Does **not** own global Vault configuration, multi-inbox management, or a personal “all news” browser.
- Project relevance comes only from which inbox (tags) the user attached to this workspace.

See also: [Architecture](architecture.md), [Auth](auth.md), [MCP](mcp.md).
