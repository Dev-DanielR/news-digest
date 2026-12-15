import { and, eq, isNull } from "drizzle-orm";
import type { NoteBody } from "@news-digest/shared";
import type { VaultDb } from "../db/client.js";
import {
  inboxNotes,
  notesCache,
  readState,
  storiesCache,
  storyCursors,
  inboxTags,
} from "../db/schema.js";
import type { NoteDto } from "./notes.js";

function toNoteDto(
  row: typeof notesCache.$inferSelect,
  readAt: string | null,
): NoteDto {
  return {
    id: row.id,
    title: row.title,
    body: JSON.parse(row.body) as NoteBody,
    status: row.status as "active" | "retracted",
    version: row.version,
    version_at: row.versionAt,
    created_at: row.createdAt,
    contributor_id: row.contributorId,
    retraction_reason: row.retractionReason,
    tags: JSON.parse(row.tagSlugs) as string[],
    story_ids: JSON.parse(row.storyIds) as string[],
    read_at: readAt,
  };
}

function membershipNoteIds(db: VaultDb, inboxId?: string): Set<string> {
  const rows = inboxId
    ? db
        .select()
        .from(inboxNotes)
        .where(and(eq(inboxNotes.inboxId, inboxId), isNull(inboxNotes.removedAt)))
        .all()
    : db.select().from(inboxNotes).where(isNull(inboxNotes.removedAt)).all();
  return new Set(rows.map((r) => r.noteId));
}

export function catchupUnread(
  db: VaultDb,
  opts: { inboxId?: string; includeRetracted?: boolean; limit?: number } = {},
): NoteDto[] {
  const includeRetracted = opts.includeRetracted ?? false;
  const limit = opts.limit ?? 50;
  const ids = membershipNoteIds(db, opts.inboxId);
  const out: NoteDto[] = [];
  for (const id of ids) {
    const row = db.select().from(notesCache).where(eq(notesCache.id, id)).get();
    if (!row) continue;
    if (!includeRetracted && row.status === "retracted") continue;
    const rs = db.select().from(readState).where(eq(readState.noteId, id)).get();
    if (rs?.readAt) continue;
    out.push(toNoteDto(row, null));
  }
  out.sort((a, b) => (a.version_at < b.version_at ? 1 : -1));
  return out.slice(0, limit);
}

export function catchupStories(
  db: VaultDb,
  opts: { inboxId?: string; storyId?: string; limit?: number } = {},
): {
  stories: Array<{
    story: {
      id: string;
      title: string;
      summary: string | null;
      created_at: string;
      updated_at: string;
      closed_at: string | null;
    };
    new_notes: NoteDto[];
  }>;
} {
  const limit = opts.limit ?? 20;
  let storyIds: string[];
  if (opts.storyId) {
    storyIds = [opts.storyId];
  } else {
    const noteIds = membershipNoteIds(db, opts.inboxId);
    const set = new Set<string>();
    for (const nid of noteIds) {
      const row = db.select().from(notesCache).where(eq(notesCache.id, nid)).get();
      if (!row) continue;
      for (const sid of JSON.parse(row.storyIds) as string[]) set.add(sid);
    }
    // also include stories referenced by inbox tags via any cached note
    if (!opts.inboxId) {
      for (const s of db.select().from(storiesCache).all()) set.add(s.id);
    } else {
      void inboxTags;
    }
    storyIds = [...set];
  }

  const stories: Array<{
    story: {
      id: string;
      title: string;
      summary: string | null;
      created_at: string;
      updated_at: string;
      closed_at: string | null;
    };
    new_notes: NoteDto[];
  }> = [];

  for (const sid of storyIds) {
    const story = db.select().from(storiesCache).where(eq(storiesCache.id, sid)).get();
    if (!story) continue;
    const cursor = db.select().from(storyCursors).where(eq(storyCursors.storyId, sid)).get();
    const watermark = cursor?.lastReadVersionAt ?? "";
    const newNotes: NoteDto[] = [];
    for (const row of db.select().from(notesCache).all()) {
      const sids = JSON.parse(row.storyIds) as string[];
      if (!sids.includes(sid)) continue;
      if (row.versionAt <= watermark) continue;
      const rs = db.select().from(readState).where(eq(readState.noteId, row.id)).get();
      newNotes.push(toNoteDto(row, rs?.readAt ?? null));
    }
    newNotes.sort((a, b) => (a.version_at < b.version_at ? -1 : 1));
    if (newNotes.length === 0 && !opts.storyId) continue;
    stories.push({
      story: {
        id: story.id,
        title: story.title,
        summary: story.summary,
        created_at: story.createdAt,
        updated_at: story.updatedAt,
        closed_at: story.closedAt,
      },
      new_notes: newNotes.slice(0, limit),
    });
  }

  return { stories: stories.slice(0, limit) };
}
