import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { eq, isNull, and } from "drizzle-orm";
import { newId } from "@news-digest/shared";
import type { VaultDb } from "../db/client.js";
import { vaultTokens } from "../db/schema.js";

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function mintRawToken(): { token: string; prefix: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  const token = `ndv_${raw}`;
  return { token, prefix: token.slice(0, 8), hash: hashToken(token) };
}

export type TokenRow = {
  id: string;
  name: string;
  scopes: string[];
  prefix: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
};

export function createVaultToken(
  db: VaultDb,
  opts: { name: string; scopes: string[]; expiresAt?: string | null },
): { token: string; token_id: string; prefix: string } {
  const { token, prefix, hash } = mintRawToken();
  const id = newId();
  const now = new Date().toISOString();
  db.insert(vaultTokens)
    .values({
      id,
      name: opts.name,
      tokenHash: hash,
      prefix,
      scopes: JSON.stringify(opts.scopes),
      createdAt: now,
      expiresAt: opts.expiresAt ?? null,
      revokedAt: null,
    })
    .run();
  return { token, token_id: id, prefix };
}

export function listVaultTokens(db: VaultDb): TokenRow[] {
  return db
    .select()
    .from(vaultTokens)
    .all()
    .map((r) => ({
      id: r.id,
      name: r.name,
      scopes: JSON.parse(r.scopes) as string[],
      prefix: r.prefix,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      revokedAt: r.revokedAt,
    }));
}

/** Active = not revoked and not expired. */
export function countActiveTokens(db: VaultDb): number {
  const now = new Date().toISOString();
  return db
    .select()
    .from(vaultTokens)
    .all()
    .filter((r) => !r.revokedAt && (!r.expiresAt || r.expiresAt >= now)).length;
}

export const DEFAULT_WEB_SCOPES = [
  "read",
  "write:read_state",
  "write:inbox",
  "admin",
] as const;

/** Mint the first vault token when none are active (loopback bootstrap). */
export function bootstrapFirstToken(
  db: VaultDb,
  opts?: { name?: string },
): { token: string; token_id: string; prefix: string } | null {
  if (countActiveTokens(db) > 0) return null;
  return createVaultToken(db, {
    name: opts?.name ?? "web",
    scopes: [...DEFAULT_WEB_SCOPES],
  });
}

export function revokeVaultToken(db: VaultDb, id: string): boolean {
  const now = new Date().toISOString();
  const res = db
    .update(vaultTokens)
    .set({ revokedAt: now })
    .where(and(eq(vaultTokens.id, id), isNull(vaultTokens.revokedAt)))
    .run();
  return res.changes > 0;
}

export function validateBearer(
  db: VaultDb,
  bearer: string | undefined,
): { ok: true; tokenId: string; scopes: string[] } | { ok: false } {
  if (!bearer?.startsWith("Bearer ")) return { ok: false };
  const token = bearer.slice("Bearer ".length).trim();
  if (!token.startsWith("ndv_")) return { ok: false };
  const hash = hashToken(token);
  const row = db.select().from(vaultTokens).where(eq(vaultTokens.tokenHash, hash)).get();
  if (!row || row.revokedAt) return { ok: false };
  if (row.expiresAt && row.expiresAt < new Date().toISOString()) return { ok: false };
  const stored = Buffer.from(row.tokenHash, "utf8");
  const got = Buffer.from(hash, "utf8");
  if (stored.length !== got.length || !timingSafeEqual(stored, got)) return { ok: false };
  return { ok: true, tokenId: row.id, scopes: JSON.parse(row.scopes) as string[] };
}
