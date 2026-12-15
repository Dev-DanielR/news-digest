# VS Code extension (operator)

Project-scoped inbox in the editor. Personal Vault admin (create inboxes, mint tokens, all-inbox browsing) stays in the [web UI](vault-web-ui.md).

## Setup

1. Run Vault locally and mint an `ndv_…` token.
2. Install / run the `packages/vscode-extension` extension in development.
3. Command **News Digest: Set Vault Token** (stored in SecretStorage).
4. Set `newsDigest.vaultUrl` if not `http://127.0.0.1:8787`.
5. Command **News Digest: Bind Inbox to Workspace** (or set `newsDigest.inboxId` on the workspace).

## Use

- **News Digest** activity bar → Inbox tree (notes / stories).
- **Pull**, **Refresh Tree**, **Open Note**, **Mark Read**.

The extension talks only to the local Vault HTTP API.

## Related

- [Developer VS Code boundary](../developer/vscode.md)
