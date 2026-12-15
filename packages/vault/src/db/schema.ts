import { sqliteTable, text, integer, primaryKey } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const inboxes = sqliteTable("inboxes", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
});

export const inboxTags = sqliteTable(
  "inbox_tags",
  {
    inboxId: text("inbox_id")
      .notNull()
      .references(() => inboxes.id, { onDelete: "cascade" }),
    tagSlug: text("tag_slug").notNull(),
  },
  (t) => [primaryKey({ columns: [t.inboxId, t.tagSlug] })],
);

export const notesCache = sqliteTable("notes_cache", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull(),
  version: integer("version").notNull(),
  versionAt: text("version_at").notNull(),
  createdAt: text("created_at").notNull(),
  contributorId: text("contributor_id").notNull(),
  retractionReason: text("retraction_reason"),
  tagSlugs: text("tag_slugs").notNull(),
  storyIds: text("story_ids").notNull(),
  rawJson: text("raw_json"),
});

export const tagsCache = sqliteTable("tags_cache", {
  slug: text("slug").primaryKey(),
  label: text("label").notNull(),
  description: text("description"),
  archivedAt: text("archived_at"),
  updatedAt: text("updated_at").notNull(),
});

export const storiesCache = sqliteTable("stories_cache", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  summary: text("summary"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  closedAt: text("closed_at"),
});

export const inboxNotes = sqliteTable(
  "inbox_notes",
  {
    inboxId: text("inbox_id").notNull(),
    noteId: text("note_id").notNull(),
    addedAt: text("added_at").notNull(),
    removedAt: text("removed_at"),
  },
  (t) => [primaryKey({ columns: [t.inboxId, t.noteId] })],
);

export const readState = sqliteTable("read_state", {
  noteId: text("note_id").primaryKey(),
  readAt: text("read_at"),
  updatedAt: text("updated_at").notNull(),
});

export const storyCursors = sqliteTable("story_cursors", {
  storyId: text("story_id").primaryKey(),
  lastReadVersionAt: text("last_read_version_at").notNull(),
  lastReadNoteId: text("last_read_note_id"),
});

export const pullCursors = sqliteTable("pull_cursors", {
  scope: text("scope").primaryKey(),
  cursor: text("cursor").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const vaultTokens = sqliteTable("vault_tokens", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull(),
  prefix: text("prefix").notNull(),
  scopes: text("scopes").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at"),
  revokedAt: text("revoked_at"),
});
