import { createMiddleware } from "hono/factory";
import { eq } from "drizzle-orm";
import type { Db } from "./db/index.js";
import { contributors } from "./db/schema.js";
import { safeEqualHex, sha256Hex } from "./lib/hash.js";
import { ErrorCodes, jsonError } from "./http.js";

export type AuthPrincipal =
  | {
      kind: "admin";
      sub: string;
      contributorId?: string;
    }
  | {
      kind: "contributor";
      contributorId: string;
      displayName: string;
      isAdmin: boolean;
    };

export type AppVariables = {
  db: Db;
  auth?: AuthPrincipal;
};

function bootstrapSub(): string | undefined {
  return process.env.CENTRAL_BOOTSTRAP_ADMIN_SUB || undefined;
}

function devOidcSub(): string | undefined {
  return process.env.CENTRAL_DEV_OIDC_SUB || undefined;
}

async function findContributorByApiKey(db: Db, apiKey: string) {
  const hash = sha256Hex(apiKey);
  const rows = await db.select().from(contributors);
  for (const row of rows) {
    if (!row.apiKeyHash) continue;
    if (safeEqualHex(row.apiKeyHash, hash)) {
      if (row.disabledAt) return { disabled: true as const };
      return { contributor: row };
    }
  }
  return null;
}

async function findContributorByOidcSub(db: Db, sub: string) {
  const [row] = await db
    .select()
    .from(contributors)
    .where(eq(contributors.oidcSub, sub))
    .limit(1);
  if (!row) return null;
  if (row.disabledAt) return { disabled: true as const };
  return { contributor: row };
}

/** Resolve auth from Authorization / X-Bootstrap-Admin. */
export async function resolveAuth(
  db: Db,
  authorization: string | undefined,
  bootstrapHeader: string | undefined,
): Promise<AuthPrincipal | null> {
  const boot = bootstrapSub();

  if (bootstrapHeader && boot && bootstrapHeader === boot) {
    return { kind: "admin", sub: boot };
  }

  if (!authorization?.startsWith("Bearer ")) return null;
  const token = authorization.slice("Bearer ".length).trim();
  if (!token) return null;

  if (token.startsWith("admin:")) {
    const sub = token.slice("admin:".length);
    if (boot && sub === boot) return { kind: "admin", sub };
    return null;
  }

  const byKey = await findContributorByApiKey(db, token);
  if (byKey && "disabled" in byKey) return null;
  if (byKey?.contributor) {
    const c = byKey.contributor;
    if (c.isAdmin) {
      return {
        kind: "admin",
        sub: c.oidcSub ?? c.id,
        contributorId: c.id,
      };
    }
    return {
      kind: "contributor",
      contributorId: c.id,
      displayName: c.displayName,
      isAdmin: false,
    };
  }

  const stub = devOidcSub();
  if (stub && token === stub) {
    if (boot && stub === boot) return { kind: "admin", sub: stub };
    const byOidc = await findContributorByOidcSub(db, stub);
    if (byOidc && "contributor" in byOidc && byOidc.contributor) {
      const c = byOidc.contributor;
      if (c.isAdmin) {
        return { kind: "admin", sub: stub, contributorId: c.id };
      }
      return {
        kind: "contributor",
        contributorId: c.id,
        displayName: c.displayName,
        isAdmin: false,
      };
    }
    if (boot && stub === boot) return { kind: "admin", sub: stub };
  }

  const byOidc = await findContributorByOidcSub(db, token);
  if (byOidc && "disabled" in byOidc) return null;
  if (byOidc?.contributor) {
    const c = byOidc.contributor;
    if (c.isAdmin || (boot && c.oidcSub === boot)) {
      return { kind: "admin", sub: c.oidcSub ?? c.id, contributorId: c.id };
    }
    return {
      kind: "contributor",
      contributorId: c.id,
      displayName: c.displayName,
      isAdmin: false,
    };
  }

  if (boot && token === boot) return { kind: "admin", sub: boot };

  return null;
}

export function isAdmin(auth: AuthPrincipal | undefined): boolean {
  return auth?.kind === "admin" || (auth?.kind === "contributor" && auth.isAdmin);
}

export function canWriteNotes(auth: AuthPrincipal | undefined): boolean {
  return auth?.kind === "admin" || auth?.kind === "contributor";
}

export function canPull(auth: AuthPrincipal | undefined): boolean {
  return !!auth;
}

export const authMiddleware = createMiddleware<{ Variables: AppVariables }>(
  async (c, next) => {
    const db = c.get("db");
    const auth = await resolveAuth(
      db,
      c.req.header("Authorization"),
      c.req.header("X-Bootstrap-Admin"),
    );
    if (auth) c.set("auth", auth);
    await next();
  },
);

export function requireAuth() {
  return createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    if (!c.get("auth")) {
      return jsonError(c, ErrorCodes.UNAUTHORIZED, "Authentication required", 401);
    }
    await next();
  });
}

export function requireAdmin() {
  return createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const auth = c.get("auth");
    if (!auth) {
      return jsonError(c, ErrorCodes.UNAUTHORIZED, "Authentication required", 401);
    }
    if (!isAdmin(auth)) {
      return jsonError(c, ErrorCodes.FORBIDDEN, "Admin required", 403);
    }
    await next();
  });
}

export function requireNotesWrite() {
  return createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const auth = c.get("auth");
    if (!auth) {
      return jsonError(c, ErrorCodes.UNAUTHORIZED, "Authentication required", 401);
    }
    if (!canWriteNotes(auth)) {
      return jsonError(c, ErrorCodes.FORBIDDEN, "notes:write required", 403);
    }
    await next();
  });
}

export function requirePull() {
  return createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const auth = c.get("auth");
    if (!auth || !canPull(auth)) {
      return jsonError(c, ErrorCodes.UNAUTHORIZED, "Authentication required", 401);
    }
    await next();
  });
}

export function contributorIdFromAuth(auth: AuthPrincipal): string | undefined {
  if (auth.kind === "contributor") return auth.contributorId;
  return auth.contributorId;
}
