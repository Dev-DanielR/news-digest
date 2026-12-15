import { sql } from "drizzle-orm";
import type { Db } from "./index.js";

async function exec(db: Db, statement: string): Promise<void> {
  await db.execute(sql.raw(statement));
}

/** Idempotent DDL for MVP (pglite + postgres). One statement per exec for PGlite. */
export async function applyMigrations(db: Db): Promise<void> {
  const stmts = [
    `DO $$ BEGIN
  CREATE TYPE contributor_kind AS ENUM ('human', 'llm');
EXCEPTION WHEN duplicate_object THEN null; END $$`,
    `DO $$ BEGIN
  CREATE TYPE note_status AS ENUM ('active', 'retracted');
EXCEPTION WHEN duplicate_object THEN null; END $$`,
    `DO $$ BEGIN
  CREATE TYPE note_event_type AS ENUM ('create', 'modify', 'retract', 'retag', 'story_attach', 'story_detach');
EXCEPTION WHEN duplicate_object THEN null; END $$`,
    `DO $$ BEGIN
  CREATE TYPE meta_entity_type AS ENUM ('tag', 'story');
EXCEPTION WHEN duplicate_object THEN null; END $$`,
    `DO $$ BEGIN
  CREATE TYPE meta_event_type AS ENUM ('upsert', 'archive', 'close');
EXCEPTION WHEN duplicate_object THEN null; END $$`,
    `CREATE TABLE IF NOT EXISTS contributors (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  kind contributor_kind NOT NULL DEFAULT 'human',
  oidc_sub text UNIQUE,
  api_key_hash text,
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
)`,
    `CREATE TABLE IF NOT EXISTS tags (
  slug text PRIMARY KEY,
  label text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
)`,
    `CREATE TABLE IF NOT EXISTS stories (
  id text PRIMARY KEY,
  title text NOT NULL,
  summary text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
)`,
    `CREATE TABLE IF NOT EXISTS notes (
  id text PRIMARY KEY,
  contributor_id text NOT NULL REFERENCES contributors(id),
  title text NOT NULL,
  body jsonb NOT NULL,
  status note_status NOT NULL DEFAULT 'active',
  version integer NOT NULL DEFAULT 1,
  version_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  retraction_reason text
)`,
    `CREATE TABLE IF NOT EXISTS note_tags (
  note_id text NOT NULL REFERENCES notes(id),
  tag_slug text NOT NULL REFERENCES tags(slug),
  PRIMARY KEY (note_id, tag_slug)
)`,
    `CREATE TABLE IF NOT EXISTS story_notes (
  story_id text NOT NULL REFERENCES stories(id),
  note_id text NOT NULL REFERENCES notes(id),
  attached_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, note_id)
)`,
    `CREATE TABLE IF NOT EXISTS note_events (
  id bigserial PRIMARY KEY,
  note_id text NOT NULL,
  version integer NOT NULL,
  event_type note_event_type NOT NULL,
  tag_slugs_before text[] NOT NULL,
  tag_slugs_after text[] NOT NULL,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
    `CREATE TABLE IF NOT EXISTS meta_events (
  id bigserial PRIMARY KEY,
  entity_type meta_entity_type NOT NULL,
  entity_id text NOT NULL,
  event_type meta_event_type NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
    `CREATE INDEX IF NOT EXISTS note_events_id_idx ON note_events (id)`,
    `CREATE INDEX IF NOT EXISTS meta_events_id_idx ON meta_events (id)`,
    `CREATE INDEX IF NOT EXISTS note_tags_tag_idx ON note_tags (tag_slug)`,
    `CREATE INDEX IF NOT EXISTS story_notes_note_idx ON story_notes (note_id)`,
  ];

  for (const s of stmts) {
    await exec(db, s);
  }
}
