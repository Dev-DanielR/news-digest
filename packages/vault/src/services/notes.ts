import { and, eq, isNull } from "drizzle-orm";
import type { Note, NoteBody } from "@news-digest/shared";
import type { VaultDb } from "../db/client.js";
import { notesCache, inboxNotes, readState } from "../db/schema.js";

export type NoteDto = Note & { read_at: string | null };

function rowToNote(row: typeof notesCache.$inferSelect, readAt: string | null): NoteDto {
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

export function getNote(db: VaultDb, id: string): NoteDto | null {
  const row = db.select().from(notesCache).where(eq(notesCache.id, id)).get();
  if (!row) return null;
  const rs = db.select().from(readState).where(eq(readState.noteId, id)).get();
  return rowToNote(row, rs?.readAt ?? null);
}

export function listInboxNotes(
  db: VaultDb,
  inboxId: string,
  opts: {
    unread?: boolean;
    includeRetracted?: boolean;
    limit?: number;
    cursor?: string;
  } = {},
): { notes: NoteDto[]; next_cursor: string | null } {
  const includeRetracted = opts.includeRetracted ?? true;
  const limit = Math.min(opts.limit ?? 50, 200);

  const membership = db
    .select()
    .from(inboxNotes)
    .where(and(eq(inboxNotes.inboxId, inboxId), isNull(inboxNotes.removedAt)))
    .all();

  const notes: NoteDto[] = [];
  for (const m of membership) {
    const row = db.select().from(notesCache).where(eq(notesCache.id, m.noteId)).get();
    if (!row) continue;
    if (!includeRetracted && row.status === "retracted") continue;
    const rs = db.select().from(readState).where(eq(readState.noteId, row.id)).get();
    if (opts.unread && rs?.readAt) continue;
    if (opts.cursor && row.id <= opts.cursor) continue;
    notes.push(rowToNote(row, rs?.readAt ?? null));
  }

  notes.sort((a, b) => (a.version_at < b.version_at ? 1 : a.version_at > b.version_at ? -1 : 0));
  const page = notes.slice(0, limit);
  const next = notes.length > limit ? page[page.length - 1]?.id ?? null : null;
  return { notes: page, next_cursor: next };
}

export function upsertNoteCache(db: VaultDb, note: Note): void {
  const values = {
    id: note.id,
    title: note.title,
    body: JSON.stringify(note.body),
    status: note.status,
    version: note.version,
    versionAt: note.version_at,
    createdAt: note.created_at,
    contributorId: note.contributor_id,
    retractionReason: note.retraction_reason ?? null,
    tagSlugs: JSON.stringify(note.tags),
    storyIds: JSON.stringify(note.story_ids ?? []),
    rawJson: JSON.stringify(note),
  };
  db.insert(notesCache)
    .values(values)
    .onConflictDoUpdate({
      target: notesCache.id,
      set: {
        title: values.title,
        body: values.body,
        status: values.status,
        version: values.version,
        versionAt: values.versionAt,
        retractionReason: values.retractionReason,
        tagSlugs: values.tagSlugs,
        storyIds: values.storyIds,
        rawJson: values.rawJson,
      },
    })
    .run();
}

export function getCachedVersion(db: VaultDb, noteId: string): number | null {
  const row = db.select({ version: notesCache.version }).from(notesCache).where(eq(notesCache.id, noteId)).get();
  return row?.version ?? null;
}

