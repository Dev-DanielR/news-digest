import { and, eq, inArray } from "drizzle-orm";
import {
  CreateNoteRequestSchema,
  PatchNoteRequestSchema,
  RetagRequestSchema,
  TITLE_MAX_CHARS,
  newId,
  validateNoteBody,
} from "@news-digest/shared";
import type { Db } from "../db/index.js";
import {
  noteEvents,
  noteTags,
  notes,
  storyNotes,
} from "../db/schema.js";
import { AppError, ErrorCodes } from "../http.js";
import { assertActiveTags } from "./tags.js";
import { assertStoriesExist } from "./stories.js";
import { serializeNote } from "./serialize.js";

async function tagSlugsForNote(db: Db, noteId: string): Promise<string[]> {
  const rows = await db
    .select({ tagSlug: noteTags.tagSlug })
    .from(noteTags)
    .where(eq(noteTags.noteId, noteId));
  return rows.map((r) => r.tagSlug).sort();
}

async function storyIdsForNote(db: Db, noteId: string): Promise<string[]> {
  const rows = await db
    .select({ storyId: storyNotes.storyId })
    .from(storyNotes)
    .where(eq(storyNotes.noteId, noteId));
  return rows.map((r) => r.storyId);
}

export async function loadNoteSnapshot(db: Db, noteId: string) {
  const [row] = await db.select().from(notes).where(eq(notes.id, noteId)).limit(1);
  if (!row) return null;
  const tags = await tagSlugsForNote(db, noteId);
  const storyIds = await storyIdsForNote(db, noteId);
  return serializeNote(row, tags, storyIds);
}

async function requireNote(db: Db, noteId: string) {
  const [row] = await db.select().from(notes).where(eq(notes.id, noteId)).limit(1);
  if (!row) {
    throw new AppError(ErrorCodes.NOTE_NOT_FOUND, `Note not found: ${noteId}`, 404);
  }
  return row;
}

function checkTitle(title: string) {
  if (title.length > TITLE_MAX_CHARS) {
    throw new AppError(
      ErrorCodes.NOTE_TOO_LARGE,
      `Title exceeds ${TITLE_MAX_CHARS} chars`,
      413,
    );
  }
}

export async function getNote(db: Db, id: string) {
  const snap = await loadNoteSnapshot(db, id);
  if (!snap) {
    throw new AppError(ErrorCodes.NOTE_NOT_FOUND, `Note not found: ${id}`, 404);
  }
  return snap;
}

export async function createNote(
  db: Db,
  contributorId: string,
  raw: unknown,
) {
  const parsed = CreateNoteRequestSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      ErrorCodes.VALIDATION_ERROR,
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  const input = parsed.data;
  checkTitle(input.title);
  const bodyCheck = validateNoteBody(input.body);
  if (!bodyCheck.ok) {
    throw new AppError(
      bodyCheck.code,
      bodyCheck.message,
      bodyCheck.code === "NOTE_TOO_LARGE" ? 413 : 400,
    );
  }
  await assertActiveTags(db, input.tags);
  await assertStoriesExist(db, input.story_ids ?? []);

  const id = newId();
  const now = new Date();
  const tagAfter = [...input.tags].sort();

  await db.insert(notes).values({
    id,
    contributorId,
    title: input.title,
    body: bodyCheck.body,
    status: "active",
    version: 1,
    versionAt: now,
    createdAt: now,
  });

  if (tagAfter.length) {
    await db.insert(noteTags).values(
      tagAfter.map((tagSlug) => ({ noteId: id, tagSlug })),
    );
  }
  for (const storyId of input.story_ids ?? []) {
    await db.insert(storyNotes).values({
      storyId,
      noteId: id,
      attachedAt: now,
    });
  }

  await db.insert(noteEvents).values({
    noteId: id,
    version: 1,
    eventType: "create",
    tagSlugsBefore: [],
    tagSlugsAfter: tagAfter,
    payload: { title: input.title, story_ids: input.story_ids ?? [] },
    createdAt: now,
  });

  return (await loadNoteSnapshot(db, id))!;
}

export async function patchNote(db: Db, noteId: string, raw: unknown) {
  const parsed = PatchNoteRequestSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      ErrorCodes.VALIDATION_ERROR,
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  const input = parsed.data;
  if (input.title) checkTitle(input.title);
  if (input.body) {
    const bodyCheck = validateNoteBody(input.body);
    if (!bodyCheck.ok) {
      throw new AppError(
        bodyCheck.code,
        bodyCheck.message,
        bodyCheck.code === "NOTE_TOO_LARGE" ? 413 : 400,
      );
    }
  }

  const row = await requireNote(db, noteId);
  const tags = await tagSlugsForNote(db, noteId);
  const now = new Date();
  const nextVersion = row.version + 1;

  let nextBody = row.body;
  if (input.body) {
    const bodyCheck = validateNoteBody(input.body);
    if (!bodyCheck.ok) {
      throw new AppError(bodyCheck.code, bodyCheck.message);
    }
    nextBody = bodyCheck.body;
  }

  await db
    .update(notes)
    .set({
      title: input.title ?? row.title,
      body: nextBody,
      version: nextVersion,
      versionAt: now,
    })
    .where(eq(notes.id, noteId));

  await db.insert(noteEvents).values({
    noteId,
    version: nextVersion,
    eventType: "modify",
    tagSlugsBefore: tags,
    tagSlugsAfter: tags,
    payload: {
      title: input.title !== undefined,
      body: input.body !== undefined,
    },
    createdAt: now,
  });

  return (await loadNoteSnapshot(db, noteId))!;
}

export async function retractNote(
  db: Db,
  noteId: string,
  reason?: string | null,
) {
  const row = await requireNote(db, noteId);
  const tags = await tagSlugsForNote(db, noteId);
  const now = new Date();
  const nextVersion = row.version + 1;

  await db
    .update(notes)
    .set({
      status: "retracted",
      retractionReason: reason ?? null,
      version: nextVersion,
      versionAt: now,
    })
    .where(eq(notes.id, noteId));

  await db.insert(noteEvents).values({
    noteId,
    version: nextVersion,
    eventType: "retract",
    tagSlugsBefore: tags,
    tagSlugsAfter: tags,
    payload: { reason: reason ?? null },
    createdAt: now,
  });

  return (await loadNoteSnapshot(db, noteId))!;
}

export async function retagNote(db: Db, noteId: string, raw: unknown) {
  const parsed = RetagRequestSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      ErrorCodes.VALIDATION_ERROR,
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  await assertActiveTags(db, parsed.data.tags);
  const row = await requireNote(db, noteId);
  const before = await tagSlugsForNote(db, noteId);
  const after = [...parsed.data.tags].sort();
  const now = new Date();
  const nextVersion = row.version + 1;

  await db.delete(noteTags).where(eq(noteTags.noteId, noteId));
  if (after.length) {
    await db.insert(noteTags).values(
      after.map((tagSlug) => ({ noteId, tagSlug })),
    );
  }
  await db
    .update(notes)
    .set({ version: nextVersion, versionAt: now })
    .where(eq(notes.id, noteId));

  await db.insert(noteEvents).values({
    noteId,
    version: nextVersion,
    eventType: "retag",
    tagSlugsBefore: before,
    tagSlugsAfter: after,
    payload: {},
    createdAt: now,
  });

  return (await loadNoteSnapshot(db, noteId))!;
}

export async function attachStory(db: Db, noteId: string, storyId: string) {
  await assertStoriesExist(db, [storyId]);
  const row = await requireNote(db, noteId);
  const tags = await tagSlugsForNote(db, noteId);
  const existing = await storyIdsForNote(db, noteId);
  if (existing.includes(storyId)) {
    return (await loadNoteSnapshot(db, noteId))!;
  }
  const now = new Date();
  const nextVersion = row.version + 1;

  await db.insert(storyNotes).values({
    storyId,
    noteId,
    attachedAt: now,
  });
  await db
    .update(notes)
    .set({ version: nextVersion, versionAt: now })
    .where(eq(notes.id, noteId));
  await db.insert(noteEvents).values({
    noteId,
    version: nextVersion,
    eventType: "story_attach",
    tagSlugsBefore: tags,
    tagSlugsAfter: tags,
    payload: { story_id: storyId },
    createdAt: now,
  });

  return (await loadNoteSnapshot(db, noteId))!;
}

export async function detachStory(db: Db, noteId: string, storyId: string) {
  await requireNote(db, noteId);
  const row = await requireNote(db, noteId);
  const tags = await tagSlugsForNote(db, noteId);
  const now = new Date();
  const nextVersion = row.version + 1;

  await db
    .delete(storyNotes)
    .where(
      and(eq(storyNotes.noteId, noteId), eq(storyNotes.storyId, storyId)),
    );
  await db
    .update(notes)
    .set({ version: nextVersion, versionAt: now })
    .where(eq(notes.id, noteId));
  await db.insert(noteEvents).values({
    noteId,
    version: nextVersion,
    eventType: "story_detach",
    tagSlugsBefore: tags,
    tagSlugsAfter: tags,
    payload: { story_id: storyId },
    createdAt: now,
  });

  return (await loadNoteSnapshot(db, noteId))!;
}

export async function notesMatchingTags(db: Db, tagFilter: string[]) {
  if (tagFilter.length === 0) return [];
  const links = await db
    .select()
    .from(noteTags)
    .where(inArray(noteTags.tagSlug, tagFilter));
  const noteIds = [...new Set(links.map((l) => l.noteId))];
  const out = [];
  for (const id of noteIds) {
    const snap = await loadNoteSnapshot(db, id);
    if (snap) out.push(snap);
  }
  return out;
}
