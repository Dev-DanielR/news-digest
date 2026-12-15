# News Digest — Observability and security

_Part of the accepted implementation design. See [developer index](README.md)._

## Observability

| Signal | Central | Vault |
|--------|---------|-------|
| Logs | Structured JSON (pino): request id, route, status, latency, `sub` | Same; never log raw vault tokens or note bodies at info |
| Metrics | ingest_rate, sync_events_served, auth_fail, db_latency | pull_success/fail, apply_events, local_req |
| Tracing | OpenTelemetry HTTP (optional MVP) | Optional |
| Alerting | Central 5xx rate, IdP outage | Local: surface last pull error in `sync/status` + VS Code status bar |

**Correlation:** Central returns `x-request-id`; Vault stores last pull request id on failure.

---


## Security & Privacy Considerations

| Threat | Severity | Mitigation |
|--------|----------|------------|
| Vault bound to non-loopback | High | Default 127.0.0.1; warn/refuse otherwise |
| Vault token theft from config files | Medium | VS Code workspace SecretStorage; host MCP config with file perms; web UI token handling; hash-at-rest in Vault DB |
| OIDC refresh token theft | High | **keytar** OS keychain |
| Contributor spoofing | High | Only registered contributors; admin lifecycle APIs + hashed API keys / OIDC roles |
| Ingest / pull DoS | Medium | Body ≤ 256 KiB; title ≤ 500; tags ≤ 32; pull `limit` ≤ 500; ingest 60 rpm/contributor; pull 120 rpm/client |
| Health info leak | Low | Unauthenticated `{ ok, version }` only on loopback; no cursors/PII |
| Retracted content still local | Medium | By design (visible as retracted); document retention; future purge tool |
| Prompt injection via note body into MCP summarize | Medium | Treat note body as untrusted data; tool returns data, host model wraps as quoted content |
| Central data breach | High | Standard DB encryption at rest (ops); least-privilege DB role; no Vault personal state on Central |

Privacy: Central never receives read/unread or inbox layout. Summaries stay on-machine.

---
