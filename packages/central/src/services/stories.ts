import { eq, inArray } from "drizzle-orm";
import { newId } from "@news-digest/shared";
import type { Db } from "../db/index.js";
import { metaEvents, stories } from "../db/schema.js";
import { AppError, ErrorCodes } from "../http.js";
import { serializeStory } from "./serialize.js";

export async function listStories(db: Db) {
  const rows = await db.select().from(stories);
  return rows.map(serializeStory);
}

export async function getStory(db: Db, id: string) {
  const [row] = await db.select().from(stories).where(eq(stories.id, id)).limit(1);
  if (!row) {
    throw new AppError(ErrorCodes.STORY_NOT_FOUND, `Story not found: ${id}`);
  }
  return serializeStory(row);
}

export async function createStory(
  db: Db,
  input: { title: string; summary?: string | null },
) {
  const id = newId();
  const now = new Date();
  const [row] = await db
    .insert(stories)
    .values({
      id,
      title: input.title,
      summary: input.summary ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!row) throw new AppError(ErrorCodes.INTERNAL, "Failed to create story");
  const snap = serializeStory(row);
  await db.insert(metaEvents).values({
    entityType: "story",
    entityId: id,
    eventType: "upsert",
    snapshot: snap,
  });
  return snap;
}

export async function patchStory(
  db: Db,
  id: string,
  input: { title?: string; summary?: string | null; closed?: boolean },
) {
  const [existing] = await db
    .select()
    .from(stories)
    .where(eq(stories.id, id))
    .limit(1);
  if (!existing) {
    throw new AppError(ErrorCodes.STORY_NOT_FOUND, `Story not found: ${id}`);
  }
  const now = new Date();
  const [row] = await db
    .update(stories)
    .set({
      title: input.title ?? existing.title,
      summary:
        input.summary !== undefined ? input.summary : existing.summary,
      updatedAt: now,
      closedAt:
        input.closed === undefined
          ? existing.closedAt
          : input.closed
            ? existing.closedAt ?? now
            : null,
    })
    .where(eq(stories.id, id))
    .returning();
  if (!row) throw new AppError(ErrorCodes.INTERNAL, "Failed to patch story");
  const snap = serializeStory(row);
  const eventType = row.closedAt ? "close" : "upsert";
  await db.insert(metaEvents).values({
    entityType: "story",
    entityId: id,
    eventType,
    snapshot: snap,
  });
  return snap;
}

export async function assertStoriesExist(db: Db, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const rows = await db.select().from(stories).where(inArray(stories.id, ids));
  const found = new Set(rows.map((r) => r.id));
  for (const id of ids) {
    if (!found.has(id)) {
      throw new AppError(ErrorCodes.STORY_NOT_FOUND, `Story not found: ${id}`);
    }
  }
}
