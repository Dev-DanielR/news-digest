import { eq } from "drizzle-orm";
import type { VaultDb } from "../db/client.js";
import { readState, storyCursors, notesCache, storiesCache } from "../db/schema.js";

export function markNoteRead(db: VaultDb, noteId: string, read: boolean): boolean {
  const note = db.select().from(notesCache).where(eq(notesCache.id, noteId)).get();
  if (!note) return false;
  const now = new Date().toISOString();
  db.insert(readState)
    .values({
      noteId,
      readAt: read ? now : null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: readState.noteId,
      set: { readAt: read ? now : null, updatedAt: now },
    })
    .run();
  return true;
}

export function markStoryRead(db: VaultDb, storyId: string): boolean {
  const story = db.select().from(storiesCache).where(eq(storiesCache.id, storyId)).get();
  if (!story) return false;
  const notes = db.select().from(notesCache).all().filter((n) => {
    const ids = JSON.parse(n.storyIds) as string[];
    return ids.includes(storyId);
  });
  let latestAt = story.updatedAt;
  let latestNoteId: string | null = null;
  for (const n of notes) {
    if (n.versionAt >= latestAt) {
      latestAt = n.versionAt;
      latestNoteId = n.id;
    }
  }
  db.insert(storyCursors)
    .values({
      storyId,
      lastReadVersionAt: latestAt,
      lastReadNoteId: latestNoteId,
    })
    .onConflictDoUpdate({
      target: storyCursors.storyId,
      set: { lastReadVersionAt: latestAt, lastReadNoteId: latestNoteId },
    })
    .run();
  return true;
}
