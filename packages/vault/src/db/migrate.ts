import type Database from "better-sqlite3";

const SQL = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inboxes (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inbox_tags (
  inbox_id TEXT NOT NULL REFERENCES inboxes(id) ON DELETE CASCADE,
  tag_slug TEXT NOT NULL,
  PRIMARY KEY (inbox_id, tag_slug)
);

CREATE TABLE IF NOT EXISTS notes_cache (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  version INTEGER NOT NULL,
  version_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  contributor_id TEXT NOT NULL,
  retraction_reason TEXT,
  tag_slugs TEXT NOT NULL,
  story_ids TEXT NOT NULL,
  raw_json TEXT
);

CREATE TABLE IF NOT EXISTS tags_cache (
  slug TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  description TEXT,
  archived_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stories_cache (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE TABLE IF NOT EXISTS inbox_notes (
  inbox_id TEXT NOT NULL,
  note_id TEXT NOT NULL,
  added_at TEXT NOT NULL,
  removed_at TEXT,
  PRIMARY KEY (inbox_id, note_id)
);

CREATE TABLE IF NOT EXISTS read_state (
  note_id TEXT PRIMARY KEY NOT NULL,
  read_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS story_cursors (
  story_id TEXT PRIMARY KEY NOT NULL,
  last_read_version_at TEXT NOT NULL,
  last_read_note_id TEXT
);

CREATE TABLE IF NOT EXISTS pull_cursors (
  scope TEXT PRIMARY KEY NOT NULL,
  cursor TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  prefix TEXT NOT NULL,
  scopes TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_inbox_notes_note ON inbox_notes(note_id);
CREATE INDEX IF NOT EXISTS idx_vault_tokens_hash ON vault_tokens(token_hash);
`;

export function migrate(sqlite: Database.Database): void {
  sqlite.exec(SQL);
}
