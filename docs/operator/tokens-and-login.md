# Tokens and login

Two different secrets:

| Secret | Prefix | Purpose |
|--------|--------|---------|
| Central access (contributor API key or future OIDC) | `ndc_…` (API key today) | Vault **pull** from Central |
| Vault client token | `ndv_…` | Web UI, MCP, VS Code → Vault `/v1` and `/mcp` |

## Login to Central (Vault process)

Stores the Central credential for background and on-demand pull:

```powershell
pnpm vault -- login --token <ndc_…> --central-url http://127.0.0.1:8788
```

Or set `CENTRAL_ACCESS_TOKEN` (and optional Central URL). Check with `pnpm vault -- status` (`secrets_backend` shows keytar vs encrypted file).

Logout: `pnpm vault -- logout`.

Full OIDC Auth Code + PKCE is deferred; `--pkce` is a stub.

## Vault tokens (clients)

- **Bootstrap** — first active token only, from the web UI or `POST /v1/tokens/bootstrap` on loopback.
- **Mint** — `pnpm vault -- token-mint --name web`, or Tokens UI after you already have a session token.
- **Revoke** — Tokens UI (multiselect) or Vault API.

Send as `Authorization: Bearer <ndv_…>` to Vault.

## Where secrets live

- Central credential: OS keychain via **keytar** when available; otherwise AES file under the Vault data dir.
- Data dir (default): Windows `%LOCALAPPDATA%\news-digest\vault`; override with `--data-dir` / `VAULT_DATA_DIR`.
- Vault token hashes are stored in the local Vault DB; plaintext `ndv_` values are shown once at mint/bootstrap.

## Related

- [Vault web UI](vault-web-ui.md)
- [Developer auth](../developer/auth.md)
