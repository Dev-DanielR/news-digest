# News Digest — Auth flows

_Part of the accepted implementation design. See [developer index](README.md)._

## Auth Design

### Plane A — OIDC (Vault ↔ Central)

```mermaid
sequenceDiagram
  participant User
  participant UV as User Vault
  participant IdP as OIDC IdP
  participant NC as News Central

  User->>UV: vault login / connect
  UV->>IdP: Authorization Code + PKCE (or device code)
  IdP-->>User: authenticate
  IdP-->>UV: access_token + refresh_token
  UV->>NC: API calls with Bearer access_token
  NC->>IdP: validate JWT (JWKS) / introspection
  NC-->>UV: 200 / 401
```

**Implementable details:**

- Grant: **Authorization Code + PKCE** for interactive; **Device Code** optional for headless Vault.
- Access token: JWT; Central validates signature via IdP JWKS, `aud` includes Central API identifier, `scope` includes `vault:pull`.
- Refresh: Vault stores refresh token via **OS keychain abstraction (`keytar`)**.
- Contributor auth: **both** IdP role/scope `notes:write` **and** hashed API keys on `contributors`.

**Vault login UX (PR7a acceptance):**

| Command | Behavior |
|---------|----------|
| `vault login` | Default: Auth Code + PKCE; spawn loopback redirect listener on `127.0.0.1:<ephemeral>` (register redirect URI pattern with IdP); open system browser; exchange code; store tokens via keytar; run initial pull |
| `vault login --device` | Device Code flow: print user code + verification URL; poll IdP; store tokens |
| `vault logout` | Revoke locally; delete stored refresh/access |
| `vault status` | Logged-in subject (if any), token expiry, last pull / last_error |

Windows: use `start` to open browser; callback must bind loopback only. IdP is Keycloak or Authelia in Compose.

### Plane B — Vault tokens (web UI / MCP / VS Code ↔ Vault)

- Generate: `crypto.randomBytes(32)` → `ndv_` + base64url; store **SHA-256** hash.
- Validate: constant-time hash compare; check `revoked_at` / `expires_at` / scopes.
- Transport: localhost HTTPS optional; MVP **HTTP on 127.0.0.1** with token still required (defense in depth against other local processes). Same token plane for `/v1`, `/mcp`, and the web UI.

**Risk (high if misbound):** binding `0.0.0.0` exposes tokens/notes on LAN. Mitigation: default `127.0.0.1`; refuse start if bind not loopback unless `--i-understand` flag.

---
