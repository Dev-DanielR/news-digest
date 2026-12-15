import { eq } from "drizzle-orm";
import { newId, CreateInboxRequestSchema, PatchInboxRequestSchema } from "@news-digest/shared";
import type { VaultDb } from "../db/client.js";
import { inboxes, inboxTags, inboxNotes } from "../db/schema.js";

export type InboxDto = {
  id: string;
  name: string;
  tags: string[];
  created_at: string;
};

export function listInboxes(db: VaultDb): InboxDto[] {
  const rows = db.select().from(inboxes).all();
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    tags: db
      .select()
      .from(inboxTags)
      .where(eq(inboxTags.inboxId, r.id))
      .all()
      .map((t) => t.tagSlug),
    created_at: r.createdAt,
  }));
}

export function getInbox(db: VaultDb, id: string): InboxDto | null {
  const r = db.select().from(inboxes).where(eq(inboxes.id, id)).get();
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    tags: db
      .select()
      .from(inboxTags)
      .where(eq(inboxTags.inboxId, id))
      .all()
      .map((t) => t.tagSlug),
    created_at: r.createdAt,
  };
}

export function createInbox(db: VaultDb, body: unknown): InboxDto {
  const parsed = CreateInboxRequestSchema.parse(body);
  const id = newId();
  const now = new Date().toISOString();
  db.transaction((tx) => {
    tx.insert(inboxes).values({ id, name: parsed.name, createdAt: now }).run();
    for (const tag of parsed.tags) {
      tx.insert(inboxTags).values({ inboxId: id, tagSlug: tag }).run();
    }
  });
  return getInbox(db, id)!;
}

export function patchInbox(db: VaultDb, id: string, body: unknown): InboxDto | null {
  const existing = getInbox(db, id);
  if (!existing) return null;
  const parsed = PatchInboxRequestSchema.parse(body);
  db.transaction((tx) => {
    if (parsed.name !== undefined) {
      tx.update(inboxes).set({ name: parsed.name }).where(eq(inboxes.id, id)).run();
    }
    if (parsed.tags !== undefined) {
      tx.delete(inboxTags).where(eq(inboxTags.inboxId, id)).run();
      for (const tag of parsed.tags) {
        tx.insert(inboxTags).values({ inboxId: id, tagSlug: tag }).run();
      }
    }
  });
  return getInbox(db, id);
}

export function deleteInbox(db: VaultDb, id: string): boolean {
  const existing = getInbox(db, id);
  if (!existing) return false;
  db.transaction((tx) => {
    tx.delete(inboxNotes).where(eq(inboxNotes.inboxId, id)).run();
    tx.delete(inboxTags).where(eq(inboxTags.inboxId, id)).run();
    tx.delete(inboxes).where(eq(inboxes.id, id)).run();
  });
  return true;
}

export function allSubscribedTags(db: VaultDb): string[] {
  const tags = db.select().from(inboxTags).all().map((t) => t.tagSlug);
  return [...new Set(tags)];
}
