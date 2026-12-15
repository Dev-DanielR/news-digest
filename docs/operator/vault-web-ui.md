# Vault web UI

Personal reading and Vault configuration on loopback (default `http://127.0.0.1:8787/`).

Prerequisites: Central is running with seed data, and you have logged the Vault into Central (`vault login`). See the root [README](../../README.md) quick start and [Tokens & login](tokens-and-login.md).

## Open the UI

1. Start the Vault: `pnpm vault -- serve` (or `pnpm --filter @news-digest/vault exec tsx src/cli.ts serve`).
2. Open `http://127.0.0.1:8787/` in a browser.

## First token

1. Open **Settings** (menu button), or go to **Tokens** (`#/tokens`).
2. Click **Bootstrap** (title: “Bootstrap first token”) to mint the first Vault token when none exist.
3. Save the shown `ndv_…` token in the session field (or mint later with a name).

You can also mint from the CLI: `pnpm vault -- token-mint --name web`.

## Create an inbox

1. Open **Inboxes** (`#/inboxes`) or use **Manage inboxes** from Settings.
2. Create an inbox and set tags that match notes on Central (seed uses `ai`).
3. In Settings, choose that inbox as the **Reading inbox**.

## Pull and read

1. On the Stories pane, click **Pull from Central and refresh**.
2. Open a story, then a note in the timeline.
3. Mark notes read from the note actions; use story catch-up / mark story read when notes are attached to stories.

Filters: **Unread**, **Hide retracted**, **Catch-up**.

## Settings drawer

Appearance (light/dark), connection status (Central URL, last pull, errors), reading inbox selector, and links to manage inboxes and tokens.

## Related

- [Tokens & login](tokens-and-login.md)
- [Developer architecture](../developer/architecture.md) (ownership overview)
