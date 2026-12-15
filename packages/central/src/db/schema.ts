import {
  bigserial,
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const contributorKindEnum = pgEnum("contributor_kind", ["human", "llm"]);
export const noteStatusEnum = pgEnum("note_status", ["active", "retracted"]);
export const noteEventTypeEnum = pgEnum("note_event_type", [
  "create",
  "modify",
  "retract",
  "retag",
  "story_attach",
  "story_detach",
]);
export const metaEntityTypeEnum = pgEnum("meta_entity_type", ["tag", "story"]);
export const metaEventTypeEnum = pgEnum("meta_event_type", [
  "upsert",
  "archive",
  "close",
]);

export const contributors = pgTable("contributors", {
  id: text("id").primaryKey(),
  displayName: text("display_name").notNull(),
  kind: contributorKindEnum("kind").notNull().default("human"),
  oidcSub: text("oidc_sub").unique(),
  apiKeyHash: text("api_key_hash"),
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  disabledAt: timestamp("disabled_at", { withTimezone: true, mode: "date" }),
});

export const tags = pgTable("tags", {
  slug: text("slug").primaryKey(),
  label: text("label").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
});

export const stories = pgTable("stories", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  summary: text("summary"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }),
});

export const notes = pgTable("notes", {
  id: text("id").primaryKey(),
  contributorId: text("contributor_id")
    .notNull()
    .references(() => contributors.id),
  title: text("title").notNull(),
  body: jsonb("body").notNull(),
  status: noteStatusEnum("status").notNull().default("active"),
  version: integer("version").notNull().default(1),
  versionAt: timestamp("version_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  retractionReason: text("retraction_reason"),
});

export const noteTags = pgTable(
  "note_tags",
  {
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id),
    tagSlug: text("tag_slug")
      .notNull()
      .references(() => tags.slug),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.tagSlug] })],
);

export const storyNotes = pgTable(
  "story_notes",
  {
    storyId: text("story_id")
      .notNull()
      .references(() => stories.id),
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id),
    attachedAt: timestamp("attached_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.storyId, t.noteId] })],
);

export const noteEvents = pgTable("note_events", {
  id: bigserial("id", { mode: "bigint" }).primaryKey(),
  noteId: text("note_id").notNull(),
  version: integer("version").notNull(),
  eventType: noteEventTypeEnum("event_type").notNull(),
  tagSlugsBefore: text("tag_slugs_before").array().notNull(),
  tagSlugsAfter: text("tag_slugs_after").array().notNull(),
  payload: jsonb("payload"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const metaEvents = pgTable("meta_events", {
  id: bigserial("id", { mode: "bigint" }).primaryKey(),
  entityType: metaEntityTypeEnum("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  eventType: metaEventTypeEnum("event_type").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});
