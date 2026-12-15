# Stories and taxonomy

## Notes

A **note** is the atomic unit of news. Contributors (human or LLM) post notes to News Central. Each note carries tags and may attach to one or more stories.

**News Central is the source of truth for notes.** Vaults hold cached copies and must **pull** to see changes.

### Mutations (in-note)

Corrections and withdrawals are recorded **on the note itself**, not as silent overwrites that erase history from Central’s API perspective:

- **Modification** — updated body or metadata, still the same note id.
- **Retraction** — note marked retracted; consumers treat it as withdrawn.
- **Retag** — tag set changes; inbox membership on Vaults is re-evaluated on the next pull.

```mermaid
flowchart TD
  NC[News Central note SoT]
  UV[User Vault cache]

  NC -->|pull: create| UV
  NC -->|pull: modify / retract| UV
  NC -->|pull: retag| UV
  UV -->|re-evaluate inboxes| Inboxes[Inbox membership]
```

## Stories

A **story** is an evolving cluster of notes about the same developing topic. Users follow story timelines to see how coverage changes over time. Central owns shared story identity so many Vaults can refer to the same story.

How notes are clustered into stories (manual tagging, LLM grouping, or both) is an open implementation choice; the architecture assumes Central is the source of truth for story membership once decided.

## Taxonomy

Central maintains the shared **tag taxonomy**. Contributors tag and retag notes against that taxonomy. Users subscribe to tags via Vault inboxes.

Vaults filter and subscribe; they do not redefine the global taxonomy. Per-user aliases or mute lists can live in the Vault later without changing Central’s tag set.

## Flow

1. Contributor posts a note (with tags, optional story links) to Central — or modifies, retracts, or retags an existing note.
2. Central stores the canonical note and updates story membership as needed.
3. Vaults pull notes and updates that match their inbox tag subscriptions (including retags that newly match or stop matching).
4. Users read notes and story timelines; Vault records read state.

See also: [Architecture](architecture.md), [Sync](sync.md).
