# MCP (operator)

MCP runs inside the Vault process at `http://127.0.0.1:8787/mcp` (same server as the web UI). Authenticate with a Vault-issued `ndv_…` token.

## Connect a host

1. Mint a Vault token ([Tokens & login](tokens-and-login.md)).
2. Point the host at the Vault MCP URL and send `Authorization: Bearer <ndv_…>`.
3. Keep `vault serve` running; there is no separate MCP binary.

Example shape (host-specific config varies):

```json
{
  "mcpServers": {
    "news-digest": {
      "url": "http://127.0.0.1:8787/mcp",
      "headers": {
        "Authorization": "Bearer ndv_…"
      }
    }
  }
}
```

Transport today is minimal JSON-RPC over `POST /mcp` (Streamable HTTP polish is deferred).

## Tools

| Tool | Role |
|------|------|
| `news_summarize_unread` | Summarize unread notes in an inbox |
| `news_story_catchup` | Catch up on a story since last read |
| `news_list_notes` | List notes the Vault holds |
| `news_get_note` | Fetch one note |
| `news_mark_read` | Mark a note read |
| `news_pull` | Pull from Central |
| `news_list_inboxes` | List inboxes |

Tools read Vault state only (not Central directly). Freshness depends on pull.

## Related

- [Developer MCP](../developer/mcp.md)
- [design-clients.md](../developer/design-clients.md)
