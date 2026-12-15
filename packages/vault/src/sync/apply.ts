import { and, eq } from "drizzle-orm";
import type { MetaSyncEvent, Note, NoteSyncEvent, Story, Tag } from "@news-digest/shared";
import type { VaultDb } from "../db/client.js";
import {
  inboxNotes,
  inboxTags,
  inboxes,
  notesCache,
  storiesCache,
  tagsCache,
} from "../db/schema.js";
import { getCachedVersion, upsertNoteCache } from "../services/notes.js";

function intersects(a: string[], b: Set<string>): boolean {
  return a.some((t) => b.has(t));
}

export function inboxTagSets(db: VaultDb): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const inbox of db.select().from(inboxes).all()) {
    const tags = db
      .select()
      .from(inboxTags)
      .where(eq(inboxTags.inboxId, inbox.id))
      .all()
      .map((t) => t.tagSlug);
    map.set(inbox.id, new Set(tags));
  }
  return map;
}

export function recomputeMembership(db: VaultDb, note: Note): void {
  const tagSets = inboxTagSets(db);
  const noteTags = note.tags;
  const now = new Date().toISOString();
  for (const [inboxId, tags] of tagSets) {
    const matches = intersects(noteTags, tags);
    const existing = db
      .select()
      .from(inboxNotes)
      .where(and(eq(inboxNotes.inboxId, inboxId), eq(inboxNotes.noteId, note.id)))
      .get();
    if (matches) {
      if (!existing) {
        db.insert(inboxNotes)
          .values({ inboxId, noteId: note.id, addedAt: now, removedAt: null })
          .run();
      } else if (existing.removedAt) {
        db.update(inboxNotes)
          .set({ removedAt: null, addedAt: now })
          .where(and(eq(inboxNotes.inboxId, inboxId), eq(inboxNotes.noteId, note.id)))
          .run();
      }
    } else if (existing && !existing.removedAt) {
      db.update(inboxNotes)
        .set({ removedAt: now })
        .where(and(eq(inboxNotes.inboxId, inboxId), eq(inboxNotes.noteId, note.id)))
        .run();
    }
  }
}

export function applyNoteEvent(db: VaultDb, event: NoteSyncEvent): boolean {
  const cached = getCachedVersion(db, event.note_id);
  if (cached !== null && event.version <= cached) return false;
  const note = event.note;
  upsertNoteCache(db, note);
  recomputeMembership(db, note);
  return true;
}

export function applySnapshotNote(db: VaultDb, note: Note): void {
  const cached = getCachedVersion(db, note.id);
  if (cached !== null && note.version <= cached) {
    recomputeMembership(db, note);
    return;
  }
  upsertNoteCache(db, note);
  recomputeMembership(db, note);
}

export function applyTag(db: VaultDb, tag: Tag): void {
  db.insert(tagsCache)
    .values({
      slug: tag.slug,
      label: tag.label,
      description: tag.description ?? null,
      archivedAt: tag.archived_at ?? null,
      updatedAt: tag.created_at,
    })
    .onConflictDoUpdate({
      target: tagsCache.slug,
      set: {
        label: tag.label,
        description: tag.description ?? null,
        archivedAt: tag.archived_at ?? null,
        updatedAt: new Date().toISOString(),
      },
    })
    .run();
}

export function applyStory(db: VaultDb, story: Story): void {
  db.insert(storiesCache)
    .values({
      id: story.id,
      title: story.title,
      summary: story.summary ?? null,
      createdAt: story.created_at,
      updatedAt: story.updated_at,
      closedAt: story.closed_at ?? null,
    })
    .onConflictDoUpdate({
      target: storiesCache.id,
      set: {
        title: story.title,
        summary: story.summary ?? null,
        updatedAt: story.updated_at,
        closedAt: story.closed_at ?? null,
      },
    })
    .run();
}

export function applyMetaEvent(db: VaultDb, event: MetaSyncEvent): void {
  if (event.entity_type === "tag") {
    const snap = event.snapshot as Partial<Tag> & { slug?: string };
    const slug = snap.slug ?? event.entity_id;
    if (event.event_type === "archive") {
      db.insert(tagsCache)
        .values({
          slug,
          label: (snap.label as string) ?? slug,
          description: (snap.description as string | null) ?? null,
          archivedAt: (snap.archived_at as string) ?? new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })
        .onConflictDoUpdate({
          target: tagsCache.slug,
          set: {
            archivedAt: (snap.archived_at as string) ?? new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        })
        .run();
      return;
    }
    applyTag(db, {
      slug,
      label: (snap.label as string) ?? slug,
      description: (snap.description as string | null | undefined) ?? null,
      created_at: (snap.created_at as string) ?? new Date().toISOString(),
      archived_at: (snap.archived_at as string | null | undefined) ?? null,
    });
    return;
  }

  const snap = event.snapshot as Partial<Story>;
  applyStory(db, {
    id: (snap.id as string) ?? event.entity_id,
    title: (snap.title as string) ?? event.entity_id,
    summary: (snap.summary as string | null | undefined) ?? null,
    created_at: (snap.created_at as string) ?? new Date().toISOString(),
    updated_at: (snap.updated_at as string) ?? new Date().toISOString(),
    closed_at:
      event.event_type === "close"
        ? ((snap.closed_at as string) ?? new Date().toISOString())
        : ((snap.closed_at as string | null | undefined) ?? null),
  });
}

export function knownStoryIds(db: VaultDb): string[] {
  return db.select().from(storiesCache).all().map((s) => s.id);
}

export function missingStoryIds(db: VaultDb, storyIds: string[]): string[] {
  return storyIds.filter((id) => !db.select().from(storiesCache).where(eq(storiesCache.id, id)).get());
}

/** Direct cache apply for offline tests (no Central). */
export function applyLocalNote(db: VaultDb, note: Note): void {
  applySnapshotNote(db, note);
}
