# Posting notes

Central is the **source of truth** for note content. Mutations stay **on the same note id** (modify, retract, retag). Operators see changes only after their Vault **pulls**.

## Create

CLI:

```powershell
pnpm central -- notes create `
  --contributor-id <id> `
  --title "Title" `
  --tag ai `
  --body-text "Plain text body" `
  --story-id <optionalStoryId>
```

Repeat `--tag` for multiple tags. Tags must already exist (admin/contributor taxonomy APIs).

HTTP (shape): `POST /v1/notes` with Bearer contributor key, JSON body including title, tags, AG-UI-style body, optional story ids. See [design-api.md](../developer/design-api.md) for fields.

## Modify / retract / retag

- **Modify** — update body or metadata; same note id; version bumps; Vaults pull the new snapshot.
- **Retract** — mark withdrawn; note remains addressable; UIs can hide retracted by default.
- **Retag** — replace tag set; inbox membership on Vaults re-evaluates on the next pull (including retag-in via before∪after filter).

Prefer the HTTP note routes documented in [design-api.md](../developer/design-api.md) for modify/retract/retag (CLI today focuses on create plus taxonomy helpers).

## Stories

```powershell
pnpm central -- stories create --title "Developing topic" --summary "…"
```

Attach at create with `--story-id`, or use story attach/detach APIs so many notes share one timeline. Central owns story identity.

## What operators see

1. You write on Central.
2. Their Vault pulls (manual or scheduled).
3. Notes matching inbox tags appear; read state stays on the Vault.

## Related

- [Concepts](concepts.md)
- [Stories & taxonomy (developer)](../developer/stories-and-taxonomy.md)
