import { eq } from "drizzle-orm";
import { TagSlug } from "@news-digest/shared";
import type { Db } from "../db/index.js";
import { metaEvents, tags } from "../db/schema.js";
import { AppError, ErrorCodes } from "../http.js";
import { serializeTag } from "./serialize.js";

export async function listTags(db: Db) {
  const rows = await db.select().from(tags);
  return rows.map(serializeTag);
}

export async function createTag(
  db: Db,
  input: { slug: string; label: string; description?: string | null },
) {
  const slug = TagSlug.parse(input.slug);
  const [existing] = await db
    .select()
    .from(tags)
    .where(eq(tags.slug, slug))
    .limit(1);
  if (existing) {
    throw new AppError(ErrorCodes.CONFLICT, `Tag already exists: ${slug}`, 409);
  }
  const [row] = await db
    .insert(tags)
    .values({
      slug,
      label: input.label,
      description: input.description ?? null,
    })
    .returning();
  if (!row) throw new AppError(ErrorCodes.INTERNAL, "Failed to create tag");
  const snap = serializeTag(row);
  await db.insert(metaEvents).values({
    entityType: "tag",
    entityId: slug,
    eventType: "upsert",
    snapshot: snap,
  });
  return snap;
}

export async function patchTag(
  db: Db,
  slug: string,
  input: {
    label?: string;
    description?: string | null;
    archived?: boolean;
  },
) {
  const [existing] = await db
    .select()
    .from(tags)
    .where(eq(tags.slug, slug))
    .limit(1);
  if (!existing) {
    throw new AppError(ErrorCodes.TAG_NOT_FOUND, `Tag not found: ${slug}`);
  }
  const [row] = await db
    .update(tags)
    .set({
      label: input.label ?? existing.label,
      description:
        input.description !== undefined ? input.description : existing.description,
      archivedAt:
        input.archived === undefined
          ? existing.archivedAt
          : input.archived
            ? existing.archivedAt ?? new Date()
            : null,
    })
    .where(eq(tags.slug, slug))
    .returning();
  if (!row) throw new AppError(ErrorCodes.INTERNAL, "Failed to patch tag");
  const snap = serializeTag(row);
  const eventType = row.archivedAt ? "archive" : "upsert";
  await db.insert(metaEvents).values({
    entityType: "tag",
    entityId: slug,
    eventType,
    snapshot: snap,
  });
  return snap;
}

export async function assertActiveTags(db: Db, slugs: string[]): Promise<void> {
  for (const slug of slugs) {
    TagSlug.parse(slug);
    const [row] = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1);
    if (!row || row.archivedAt) {
      throw new AppError(
        ErrorCodes.TAG_NOT_FOUND,
        `Tag not found or archived: ${slug}`,
      );
    }
  }
}
