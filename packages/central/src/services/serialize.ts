import { requireIso, toIso } from "../http.js";
import type { notes, stories, tags } from "../db/schema.js";

type NoteRow = typeof notes.$inferSelect;
type TagRow = typeof tags.$inferSelect;
type StoryRow = typeof stories.$inferSelect;

export function serializeTag(row: TagRow) {
  return {
    slug: row.slug,
    label: row.label,
    description: row.description ?? null,
    created_at: requireIso(row.createdAt),
    archived_at: toIso(row.archivedAt),
  };
}

export function serializeStory(row: StoryRow) {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary ?? null,
    created_at: requireIso(row.createdAt),
    updated_at: requireIso(row.updatedAt),
    closed_at: toIso(row.closedAt),
  };
}

export function serializeNote(
  row: NoteRow,
  tagSlugs: string[],
  storyIds: string[],
) {
  return {
    id: row.id,
    contributor_id: row.contributorId,
    title: row.title,
    body: row.body,
    status: row.status,
    version: row.version,
    version_at: requireIso(row.versionAt),
    created_at: requireIso(row.createdAt),
    retraction_reason: row.retractionReason ?? null,
    tags: tagSlugs,
    story_ids: storyIds,
  };
}

export function serializeContributor(row: {
  id: string;
  displayName: string;
  kind: "human" | "llm";
  oidcSub: string | null;
  apiKeyHash: string | null;
  isAdmin: boolean;
  createdAt: Date;
  disabledAt: Date | null;
}) {
  return {
    id: row.id,
    display_name: row.displayName,
    kind: row.kind,
    oidc_sub: row.oidcSub,
    has_api_key: !!row.apiKeyHash,
    is_admin: row.isAdmin,
    created_at: requireIso(row.createdAt),
    disabled_at: toIso(row.disabledAt),
  };
}
