import { eq } from "drizzle-orm";
import type { VaultDb } from "../db/client.js";
import { settings } from "../db/schema.js";

export function getSetting(db: VaultDb, key: string): string | null {
  const row = db.select().from(settings).where(eq(settings.key, key)).get();
  return row?.value ?? null;
}

export function setSetting(db: VaultDb, key: string, value: string): void {
  db.insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run();
}

export function deleteSetting(db: VaultDb, key: string): void {
  db.delete(settings).where(eq(settings.key, key)).run();
}

export const SettingKeys = {
  centralBaseUrl: "central_base_url",
  lastPullAt: "last_pull_at",
  lastPullError: "last_pull_error",
  lastPullRequestId: "last_pull_request_id",
  pullIntervalMs: "pull_interval_ms",
  scheduledPullEnabled: "scheduled_pull_enabled",
  accessTokenFileHint: "has_access_token",
} as const;
