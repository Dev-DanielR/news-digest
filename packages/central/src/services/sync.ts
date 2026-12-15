import { asc, gt, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import {
  metaEvents,
  noteEvents,
  noteTags,
  stories,
  storyNotes,
  tags,
} from "../db/schema.js";
import { requireIso } from "../http.js";
import { loadNoteSnapshot, notesMatchingTags } from "./notes.js";
import { serializeStory, serializeTag } from "./serialize.js";

function parseCursor(cursor: string | undefined): bigint {
  if (!cursor || cursor === "0") return 0n;
  try {
    return BigInt(cursor);
  } catch {
    return 0n;
  }
}

function intersects(a: string[] | null, b: Set<string>): boolean {
  if (!a || a.length === 0) return false;
  for (const x of a) if (b.has(x)) return true;
  return false;
}

export async function syncNoteEvents(
  db: Db,
  opts: { cursor?: string; tags?: string[]; limit?: number },
) {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
  const after = parseCursor(opts.cursor);
  const tagSet = new Set((opts.tags ?? []).filter(Boolean));

  const rows = await db
    .select()
    .from(noteEvents)
    .where(gt(noteEvents.id, after))
    .orderBy(asc(noteEvents.id))
    .limit(tagSet.size ? Math.max(limit * 20, 1000) : limit + 1);

  const events = [];
  let lastScanned: bigint | null = null;
  let scanned = 0;

  for (const row of rows) {
    scanned += 1;
    lastScanned = row.id;
    const before = row.tagSlugsBefore ?? [];
    const afterTags = row.tagSlugsAfter ?? [];
    if (tagSet.size > 0) {
      const unionOk =
        intersects(before, tagSet) || intersects(afterTags, tagSet);
      if (!unionOk) continue;
    }
    const note = await loadNoteSnapshot(db, row.noteId);
    if (!note) continue;
    events.push({
      cursor: String(row.id),
      id: String(row.id),
      note_id: row.noteId,
      version: row.version,
      event_type: row.eventType,
      tag_slugs_before: before,
      tag_slugs_after: afterTags,
      payload: (row.payload as Record<string, unknown> | null) ?? undefined,
      created_at: requireIso(row.createdAt),
      note,
    });
    if (events.length >= limit) break;
  }

  const maxScan = tagSet.size ? Math.max(limit * 20, 1000) : limit + 1;
  const hitScanBound = scanned >= maxScan && rows.length >= maxScan;
  let hasMore = hitScanBound;
  if (!hasMore && lastScanned != null) {
    const [more] = await db
      .select({ id: noteEvents.id })
      .from(noteEvents)
      .where(gt(noteEvents.id, lastScanned))
      .limit(1);
    hasMore = !!more;
  }

  return {
    events,
    next_cursor: lastScanned != null ? String(lastScanned) : String(after),
    has_more: hasMore,
  };
}

async function storyIdsWithTagIntersection(
  db: Db,
  tagFilter: string[],
): Promise<Set<string>> {
  if (tagFilter.length === 0) return new Set();
  const noteLinks = await db
    .select({ noteId: noteTags.noteId })
    .from(noteTags)
    .where(inArray(noteTags.tagSlug, tagFilter));
  const noteIds = [...new Set(noteLinks.map((n) => n.noteId))];
  if (noteIds.length === 0) return new Set();
  const sn = await db
    .select({ storyId: storyNotes.storyId })
    .from(storyNotes)
    .where(inArray(storyNotes.noteId, noteIds));
  return new Set(sn.map((s) => s.storyId));
}

export async function syncMetaEvents(
  db: Db,
  opts: {
    cursor?: string;
    tags?: string[];
    known_story_ids?: string[];
    limit?: number;
  },
) {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
  const after = parseCursor(opts.cursor);
  const tagFilter = (opts.tags ?? []).filter(Boolean);
  const known = new Set((opts.known_story_ids ?? []).filter(Boolean));
  const taggedStories = await storyIdsWithTagIntersection(db, tagFilter);
  const maxScan = Math.max(limit * 20, 1000);

  const rows = await db
    .select()
    .from(metaEvents)
    .where(gt(metaEvents.id, after))
    .orderBy(asc(metaEvents.id))
    .limit(maxScan);

  const events = [];
  let lastScanned: bigint | null = null;
  let scanned = 0;

  for (const row of rows) {
    scanned += 1;
    lastScanned = row.id;
    if (row.entityType === "tag") {
      events.push({
        cursor: String(row.id),
        id: String(row.id),
        entity_type: row.entityType,
        entity_id: row.entityId,
        event_type: row.eventType,
        snapshot: row.snapshot as Record<string, unknown>,
        created_at: requireIso(row.createdAt),
      });
    } else if (row.entityType === "story") {
      const inScope =
        known.has(row.entityId) || taggedStories.has(row.entityId);
      if (!inScope) continue;
      events.push({
        cursor: String(row.id),
        id: String(row.id),
        entity_type: row.entityType,
        entity_id: row.entityId,
        event_type: row.eventType,
        snapshot: row.snapshot as Record<string, unknown>,
        created_at: requireIso(row.createdAt),
      });
    }
    if (events.length >= limit) break;
  }

  const hitScanBound = scanned >= maxScan && rows.length >= maxScan;
  let hasMore = hitScanBound;
  if (!hasMore && lastScanned != null) {
    const [more] = await db
      .select({ id: metaEvents.id })
      .from(metaEvents)
      .where(gt(metaEvents.id, lastScanned))
      .limit(1);
    hasMore = !!more;
  }

  return {
    events,
    next_cursor: lastScanned != null ? String(lastScanned) : String(after),
    has_more: hasMore,
  };
}

export async function syncSnapshot(db: Db, tagsFilter: string[]) {
  const noteList = await notesMatchingTags(db, tagsFilter);
  const allTags = await db.select().from(tags);
  const storyIdSet = new Set<string>();
  for (const n of noteList) {
    for (const sid of n.story_ids) storyIdSet.add(sid);
  }
  let storyRows: (typeof stories.$inferSelect)[] = [];
  if (storyIdSet.size) {
    storyRows = await db
      .select()
      .from(stories)
      .where(inArray(stories.id, [...storyIdSet]));
  }

  const [noteCursorRow] = await db
    .select({ m: sql<string>`coalesce(max(${noteEvents.id})::text, '0')` })
    .from(noteEvents);
  const [metaCursorRow] = await db
    .select({ m: sql<string>`coalesce(max(${metaEvents.id})::text, '0')` })
    .from(metaEvents);

  return {
    notes: noteList,
    tags: allTags.map(serializeTag),
    stories: storyRows.map(serializeStory),
    note_events_cursor: noteCursorRow?.m ?? "0",
    meta_events_cursor: metaCursorRow?.m ?? "0",
  };
}
