import { eq } from "drizzle-orm";
import type { NoteSyncEvent } from "@news-digest/shared";
import type { VaultStore } from "../db/client.js";
import { pullCursors, storiesCache } from "../db/schema.js";
import { CentralClient } from "../central/client.js";
import { allSubscribedTags } from "../services/inboxes.js";
import { getSetting, setSetting, SettingKeys } from "../services/settings.js";
import type { SecretStore } from "../auth/secrets.js";
import { SECRET_ACCOUNTS } from "../auth/secrets.js";
import {
  applyMetaEvent,
  applyNoteEvent,
  applySnapshotNote,
  applyStory,
  applyTag,
  knownStoryIds,
  missingStoryIds,
} from "./apply.js";
import { logger } from "../logger.js";

const NOTE_SCOPE = "note_events";
const META_SCOPE = "meta_events";

export type PullResult = {
  ok: boolean;
  applied_notes: number;
  applied_meta: number;
  error?: string;
  request_id?: string | null;
};

function getCursor(store: VaultStore, scope: string): string | null {
  const row = store.db.select().from(pullCursors).where(eq(pullCursors.scope, scope)).get();
  return row?.cursor ?? null;
}

function setCursor(store: VaultStore, scope: string, cursor: string): void {
  const now = new Date().toISOString();
  store.db
    .insert(pullCursors)
    .values({ scope, cursor, updatedAt: now })
    .onConflictDoUpdate({ target: pullCursors.scope, set: { cursor, updatedAt: now } })
    .run();
}

async function sideFetchStories(
  store: VaultStore,
  client: CentralClient,
  storyIds: string[],
): Promise<void> {
  const missing = missingStoryIds(store.db, storyIds);
  for (const id of missing) {
    const story = await client.getStory(id);
    if (story) applyStory(store.db, story);
  }
}

export async function pullFromCentral(
  store: VaultStore,
  secrets: SecretStore,
): Promise<PullResult> {
  const baseUrl = getSetting(store.db, SettingKeys.centralBaseUrl);
  const accessToken =
    (await secrets.get(SECRET_ACCOUNTS.access)) ?? process.env.CENTRAL_ACCESS_TOKEN ?? null;

  if (!baseUrl) {
    return { ok: false, applied_notes: 0, applied_meta: 0, error: "central_base_url not set" };
  }
  if (!accessToken) {
    return { ok: false, applied_notes: 0, applied_meta: 0, error: "not logged in (no access token)" };
  }

  const tags = allSubscribedTags(store.db);
  const client = new CentralClient({ baseUrl, accessToken });
  let appliedNotes = 0;
  let appliedMeta = 0;
  let lastRequestId: string | null = null;

  try {
    // Always refresh Central taxonomy so inbox UI can pick tags before any inbox exists.
    {
      const { data, requestId } = await client.listTags();
      lastRequestId = requestId;
      for (const tag of data.tags ?? []) {
        applyTag(store.db, tag);
        appliedMeta++;
      }
    }

    if (tags.length === 0) {
      setSetting(store.db, SettingKeys.lastPullAt, new Date().toISOString());
      setSetting(store.db, SettingKeys.lastPullError, "");
      setSetting(store.db, SettingKeys.lastPullRequestId, lastRequestId ?? "");
      return {
        ok: true,
        applied_notes: 0,
        applied_meta: appliedMeta,
        request_id: lastRequestId,
      };
    }

    let noteCursor = getCursor(store, NOTE_SCOPE);
    let metaCursor = getCursor(store, META_SCOPE);

    if (!noteCursor && !metaCursor) {
      const { data: snap, requestId } = await client.snapshot(tags);
      lastRequestId = requestId;
      for (const tag of snap.tags) applyTag(store.db, tag);
      for (const story of snap.stories) applyStory(store.db, story);
      for (const note of snap.notes) {
        applySnapshotNote(store.db, note);
        appliedNotes++;
      }
      if (snap.note_events_cursor) setCursor(store, NOTE_SCOPE, String(snap.note_events_cursor));
      if (snap.meta_events_cursor) setCursor(store, META_SCOPE, String(snap.meta_events_cursor));
      noteCursor = getCursor(store, NOTE_SCOPE);
      metaCursor = getCursor(store, META_SCOPE);
    }

    let metaMore = true;
    while (metaMore) {
      const { data, requestId } = await client.meta({
        cursor: metaCursor,
        tags,
        knownStoryIds: knownStoryIds(store.db),
      });
      lastRequestId = requestId;
      for (const ev of data.events) {
        applyMetaEvent(store.db, ev);
        appliedMeta++;
      }
      if (data.next_cursor) {
        setCursor(store, META_SCOPE, String(data.next_cursor));
        metaCursor = String(data.next_cursor);
      }
      metaMore = data.has_more;
      if (!data.events.length && !data.has_more) break;
    }

    let noteMore = true;
    while (noteMore) {
      const { data, requestId } = await client.events({ cursor: noteCursor, tags });
      lastRequestId = requestId;
      const storyIds: string[] = [];
      for (const ev of data.events as NoteSyncEvent[]) {
        if (applyNoteEvent(store.db, ev)) appliedNotes++;
        if (ev.note?.story_ids) storyIds.push(...ev.note.story_ids);
      }
      await sideFetchStories(store, client, storyIds);
      if (data.next_cursor) {
        setCursor(store, NOTE_SCOPE, String(data.next_cursor));
        noteCursor = String(data.next_cursor);
      }
      noteMore = data.has_more;
      if (!data.events.length && !data.has_more) break;
    }

    setSetting(store.db, SettingKeys.lastPullAt, new Date().toISOString());
    setSetting(store.db, SettingKeys.lastPullError, "");
    setSetting(store.db, SettingKeys.lastPullRequestId, lastRequestId ?? "");
    return { ok: true, applied_notes: appliedNotes, applied_meta: appliedMeta, request_id: lastRequestId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err: message }, "pull failed");
    setSetting(store.db, SettingKeys.lastPullError, message);
    setSetting(store.db, SettingKeys.lastPullRequestId, lastRequestId ?? "");
    return {
      ok: false,
      applied_notes: appliedNotes,
      applied_meta: appliedMeta,
      error: message,
      request_id: lastRequestId,
    };
  }
}

export function syncStatus(
  store: VaultStore,
  extras?: { logged_in?: boolean },
): {
  last_pull_at: string | null;
  note_cursor: string | null;
  meta_cursor: string | null;
  last_error: string | null;
  last_request_id: string | null;
  scheduled_pull_enabled: boolean;
  interval_ms: number;
  stories_cached: number;
  central_base_url: string | null;
  logged_in: boolean;
  has_inbox_tags: boolean;
} {
  const interval = Number(getSetting(store.db, SettingKeys.pullIntervalMs) ?? "60000");
  const enabled = (getSetting(store.db, SettingKeys.scheduledPullEnabled) ?? "true") !== "false";
  const err = getSetting(store.db, SettingKeys.lastPullError);
  const tags = allSubscribedTags(store.db);
  return {
    last_pull_at: getSetting(store.db, SettingKeys.lastPullAt),
    note_cursor: getCursor(store, NOTE_SCOPE),
    meta_cursor: getCursor(store, META_SCOPE),
    last_error: err || null,
    last_request_id: getSetting(store.db, SettingKeys.lastPullRequestId),
    scheduled_pull_enabled: enabled,
    interval_ms: Number.isFinite(interval) ? interval : 60000,
    stories_cached: store.db.select().from(storiesCache).all().length,
    central_base_url: getSetting(store.db, SettingKeys.centralBaseUrl),
    logged_in:
      extras?.logged_in ??
      getSetting(store.db, SettingKeys.accessTokenFileHint) === "1",
    has_inbox_tags: tags.length > 0,
  };
}

export type PullScheduler = { stop: () => void };

export function startPullScheduler(
  store: VaultStore,
  secrets: SecretStore,
  getIntervalMs: () => number,
): PullScheduler {
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  const tick = async () => {
    if (running) return;
    const token =
      (await secrets.get(SECRET_ACCOUNTS.access)) ?? process.env.CENTRAL_ACCESS_TOKEN ?? null;
    if (!token) return;
    const enabled = (getSetting(store.db, SettingKeys.scheduledPullEnabled) ?? "true") !== "false";
    if (!enabled) return;
    running = true;
    try {
      await pullFromCentral(store, secrets);
    } finally {
      running = false;
    }
  };

  const ms = getIntervalMs();
  timer = setInterval(() => {
    void tick();
  }, ms);
  void tick();

  return {
    stop: () => {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
