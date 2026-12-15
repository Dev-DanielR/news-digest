# Concepts for contributors

## Notes

A **note** is the atomic unit of news. You post notes to **News Central**. Each note has tags and may belong to one or more **stories**.

Central stores the canonical note. Corrections are **in-note**: modify, retract, or retag the same id—not silent replacements that drop history from the API’s point of view.

## Tags

Central owns the shared **taxonomy**. You tag and retag against that set. Vault operators subscribe to tags via inboxes; they do not invent global tags.

## Stories

A **story** is a shared timeline of related notes. Attach notes so operators can follow coverage as it develops. Manual attach is the MVP path.

## Flow

1. You create or update a note on Central.
2. Vaults **pull** matching notes (by inbox tags, including retags that newly match).
3. Operators read and track unread locally; Central never sees their read state.

Deeper rules: [stories-and-taxonomy.md](../developer/stories-and-taxonomy.md), [sync.md](../developer/sync.md).
