# Sync

Delivery between News Central and User Vault is **pull-primary**. Central is the source of truth for notes; the Vault refreshes its cache by pulling.

```mermaid
sequenceDiagram
  participant C as Contributor
  participant NC as News Central
  participant UV as User Vault
  participant Client as Web UI / MCP / VS Code

  C->>NC: Post / modify / retract / retag note
  UV->>NC: OIDC pull (tags, since cursor)
  NC-->>UV: Notes and updates
  UV->>UV: Apply to cache, update inboxes
  Client->>UV: Token auth
  UV-->>Client: Unread / stories / notes
```

## Pull

The Vault authenticates to Central with OIDC and fetches notes (and story updates) that match its inbox tag subscriptions. That includes **new notes** and **changes to notes already held** (modifications, retractions, retags). Central does not push into every Vault or own delivery queues per user.

Push or webhooks can be added later as an optimization; they are not required for the core model. Until the Vault pulls, local clients still see the last cached revision.

## Note updates

| Change on Central | Vault behavior after pull |
|-------------------|---------------------------|
| New note | Insert into matching inboxes |
| In-note modification | Replace cached body / metadata |
| In-note retraction | Mark note retracted in cache (still visible as retracted) |
| Retag | Re-evaluate inbox membership; add or drop from inboxes |

Retags can move a note into or out of an inbox. Read state for a note the Vault already knew stays with that note id unless product rules say otherwise later.

## What each side stores

| Data | Central | Vault |
|------|---------|-------|
| Notes (canonical, incl. edits/retractions/tags) | Yes (source of truth) | Cached copies matching subscriptions |
| Stories, shared taxonomy | Yes | Cached as needed |
| Inbox configuration | No | Yes |
| Read / unread | No | Yes |
| Last-read / catch-up / pull cursors | No | Yes |

## Catch-up

Catch-up is computed locally in the Vault:

- **Unread notes** — notes in an inbox the user has not marked read.
- **Story progress** — stories that gained new notes (or material updates) since the user last read that story.

The Vault web UI, MCP, and VS Code extension read these Vault views; they do not query Central for personal state.

See also: [Architecture](architecture.md), [Stories & taxonomy](stories-and-taxonomy.md), [Auth](auth.md), [MCP](mcp.md).
