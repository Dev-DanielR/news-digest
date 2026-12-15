import { z } from "zod";
import { NoteBodySchema } from "./agui.js";
import { TagSlugSchema } from "./ids.js";

export const TagSlug = z
  .string()
  .regex(TagSlugSchema, "tag slug must be lowercase kebab-case");

export const TagSchema = z.object({
  slug: TagSlug,
  label: z.string().min(1),
  description: z.string().nullable().optional(),
  created_at: z.string(),
  archived_at: z.string().nullable().optional(),
});

export const StorySchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  summary: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  closed_at: z.string().nullable().optional(),
});

export const NoteStatus = z.enum(["active", "retracted"]);

export const NoteSchema = z.object({
  id: z.string(),
  contributor_id: z.string(),
  title: z.string().min(1).max(500),
  body: NoteBodySchema,
  status: NoteStatus,
  version: z.number().int().positive(),
  version_at: z.string(),
  created_at: z.string(),
  retraction_reason: z.string().nullable().optional(),
  tags: z.array(TagSlug).max(32),
  story_ids: z.array(z.string()).default([]),
});

export const NoteEventType = z.enum([
  "create",
  "modify",
  "retract",
  "retag",
  "story_attach",
  "story_detach",
]);

export const NoteSyncEventSchema = z.object({
  id: z.union([z.string(), z.number()]),
  note_id: z.string(),
  version: z.number().int().positive(),
  event_type: NoteEventType,
  tag_slugs_before: z.array(z.string()),
  tag_slugs_after: z.array(z.string()),
  payload: z.record(z.unknown()).optional(),
  created_at: z.string(),
  note: NoteSchema,
});

export const MetaEntityType = z.enum(["tag", "story"]);
export const MetaEventType = z.enum(["upsert", "archive", "close"]);

export const MetaSyncEventSchema = z.object({
  id: z.union([z.string(), z.number()]),
  entity_type: MetaEntityType,
  entity_id: z.string(),
  event_type: MetaEventType,
  snapshot: z.record(z.unknown()),
  created_at: z.string(),
});

export const CreateNoteRequestSchema = z.object({
  title: z.string().min(1).max(500),
  body: NoteBodySchema,
  tags: z.array(TagSlug).min(1).max(32),
  story_ids: z.array(z.string()).optional().default([]),
});

export const PatchNoteRequestSchema = z
  .object({
    title: z.string().min(1).max(500).optional(),
    body: NoteBodySchema.optional(),
  })
  .refine((v) => v.title !== undefined || v.body !== undefined, {
    message: "title or body required",
  });

export const RetagRequestSchema = z.object({
  tags: z.array(TagSlug).min(1).max(32),
});

export const CreateInboxRequestSchema = z.object({
  name: z.string().min(1),
  tags: z.array(TagSlug).min(1),
});

export const PatchInboxRequestSchema = z.object({
  name: z.string().min(1).optional(),
  tags: z.array(TagSlug).min(1).optional(),
});

export type Tag = z.infer<typeof TagSchema>;
export type Story = z.infer<typeof StorySchema>;
export type Note = z.infer<typeof NoteSchema>;
export type NoteSyncEvent = z.infer<typeof NoteSyncEventSchema>;
export type MetaSyncEvent = z.infer<typeof MetaSyncEventSchema>;
