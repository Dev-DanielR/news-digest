import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { apiError, ErrorCodes, HTTP_STATUS } from "@news-digest/shared";
import { VAULT_VERSION } from "../../version.js";
import { vaultAuth } from "../middleware.js";
import type { Env } from "../context.js";
import { listInboxes, createInbox, getInbox, patchInbox, deleteInbox } from "../../services/inboxes.js";
import { getNote, listInboxNotes } from "../../services/notes.js";
import { markNoteRead, markStoryRead } from "../../services/read.js";
import { catchupUnread, catchupStories } from "../../services/catchup.js";
import {
  bootstrapFirstToken,
  countActiveTokens,
  createVaultToken,
  DEFAULT_WEB_SCOPES,
  listVaultTokens,
  revokeVaultToken,
} from "../../auth/tokens.js";
import { pullFromCentral, syncStatus } from "../../sync/pull.js";
import { tagsCache, storiesCache } from "../../db/schema.js";
import { SECRET_ACCOUNTS } from "../../auth/secrets.js";
import { getSetting, SettingKeys } from "../../services/settings.js";

export function buildV1Routes(): Hono<Env> {
  const app = new Hono<Env>();
  const authed = new Hono<Env>();
  authed.use("*", vaultAuth);

  app.get("/health", (c) => c.json({ ok: true, version: VAULT_VERSION }));

  /** First-token bootstrap when no active tokens exist (Vault is loopback-only). */
  app.get("/tokens/bootstrap-status", (c) => {
    const active = countActiveTokens(c.get("store").db);
    return c.json({
      needs_bootstrap: active === 0,
      active_token_count: active,
    });
  });

  app.post("/tokens/bootstrap", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { name?: string };
    const minted = bootstrapFirstToken(c.get("store").db, { name: body.name });
    if (!minted) {
      return c.json(
        apiError(
          ErrorCodes.FORBIDDEN,
          "Bootstrap unavailable: an active vault token already exists. Use CLI token-mint or authenticate to mint.",
        ),
        403,
      );
    }
    return c.json(
      {
        ...minted,
        scopes: [...DEFAULT_WEB_SCOPES],
        message: "Copy this token once; it will not be shown again.",
      },
      201,
    );
  });

  authed.get("/inboxes", (c) => c.json({ inboxes: listInboxes(c.get("store").db) }));

  authed.post("/inboxes", async (c) => {
    try {
      const body = await c.req.json();
      const inbox = createInbox(c.get("store").db, body);
      return c.json({ inbox }, 201);
    } catch (err) {
      return c.json(
        apiError(ErrorCodes.VALIDATION_ERROR, err instanceof Error ? err.message : "invalid"),
        400,
      );
    }
  });

  authed.get("/inboxes/:id", (c) => {
    const inbox = getInbox(c.get("store").db, c.req.param("id"));
    if (!inbox) {
      return c.json(apiError(ErrorCodes.INBOX_NOT_FOUND, "Inbox not found"), 404);
    }
    return c.json({ inbox });
  });

  authed.patch("/inboxes/:id", async (c) => {
    try {
      const body = await c.req.json();
      const inbox = patchInbox(c.get("store").db, c.req.param("id"), body);
      if (!inbox) {
        return c.json(apiError(ErrorCodes.INBOX_NOT_FOUND, "Inbox not found"), 404);
      }
      return c.json({ inbox });
    } catch (err) {
      return c.json(
        apiError(ErrorCodes.VALIDATION_ERROR, err instanceof Error ? err.message : "invalid"),
        400,
      );
    }
  });

  authed.delete("/inboxes/:id", (c) => {
    const ok = deleteInbox(c.get("store").db, c.req.param("id"));
    if (!ok) {
      return c.json(apiError(ErrorCodes.INBOX_NOT_FOUND, "Inbox not found"), 404);
    }
    return c.json({ ok: true });
  });

  authed.get("/inboxes/:id/notes", (c) => {
    const inbox = getInbox(c.get("store").db, c.req.param("id"));
    if (!inbox) {
      return c.json(apiError(ErrorCodes.INBOX_NOT_FOUND, "Inbox not found"), 404);
    }
    const unread = c.req.query("unread") === "true";
    const includeRetracted = c.req.query("include_retracted") !== "false";
    const limit = c.req.query("limit") ? Number(c.req.query("limit")) : undefined;
    const cursor = c.req.query("cursor") ?? undefined;
    const result = listInboxNotes(c.get("store").db, inbox.id, {
      unread,
      includeRetracted,
      limit,
      cursor,
    });
    return c.json(result);
  });

  authed.get("/notes/:id", (c) => {
    const note = getNote(c.get("store").db, c.req.param("id"));
    if (!note) {
      return c.json(apiError(ErrorCodes.NOTE_NOT_FOUND, "Note not found"), 404);
    }
    return c.json({ note });
  });

  authed.post("/notes/:id/read", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { read?: boolean };
    const read = body.read !== false;
    const ok = markNoteRead(c.get("store").db, c.req.param("id"), read);
    if (!ok) {
      return c.json(apiError(ErrorCodes.NOTE_NOT_FOUND, "Note not found"), 404);
    }
    return c.json({ ok: true });
  });

  authed.post("/stories/:id/read", (c) => {
    const ok = markStoryRead(c.get("store").db, c.req.param("id"));
    if (!ok) {
      return c.json(apiError(ErrorCodes.STORY_NOT_FOUND, "Story not found"), 404);
    }
    return c.json({ ok: true });
  });

  authed.get("/tags", (c) => {
    const tags = c
      .get("store")
      .db.select()
      .from(tagsCache)
      .all()
      .map((t) => ({
        slug: t.slug,
        label: t.label,
        description: t.description,
        archived_at: t.archivedAt,
        updated_at: t.updatedAt,
      }));
    return c.json({ tags });
  });

  authed.get("/stories/:id", (c) => {
    const s = c
      .get("store")
      .db.select()
      .from(storiesCache)
      .where(eq(storiesCache.id, c.req.param("id")))
      .get();
    if (!s) {
      return c.json(apiError(ErrorCodes.STORY_NOT_FOUND, "Story not found"), 404);
    }
    return c.json({
      story: {
        id: s.id,
        title: s.title,
        summary: s.summary,
        created_at: s.createdAt,
        updated_at: s.updatedAt,
        closed_at: s.closedAt,
      },
    });
  });

  authed.post("/sync/pull", async (c) => {
    const result = await pullFromCentral(c.get("store"), c.get("secrets"));
    return c.json(result, result.ok ? 200 : 502);
  });

  authed.get("/sync/status", async (c) => {
    const secrets = c.get("secrets");
    const token =
      (await secrets.get(SECRET_ACCOUNTS.access)) ?? process.env.CENTRAL_ACCESS_TOKEN ?? null;
    return c.json(
      syncStatus(c.get("store"), {
        logged_in: Boolean(token) || getSetting(c.get("store").db, SettingKeys.accessTokenFileHint) === "1",
      }),
    );
  });

  authed.get("/catchup/unread", (c) => {
    const notes = catchupUnread(c.get("store").db, {
      inboxId: c.req.query("inbox_id") ?? undefined,
      includeRetracted: c.req.query("include_retracted") === "true",
      limit: c.req.query("limit") ? Number(c.req.query("limit")) : undefined,
    });
    return c.json({ notes });
  });

  authed.get("/catchup/stories", (c) => {
    const result = catchupStories(c.get("store").db, {
      inboxId: c.req.query("inbox_id") ?? undefined,
      storyId: c.req.query("story_id") ?? undefined,
      limit: c.req.query("limit") ? Number(c.req.query("limit")) : undefined,
    });
    return c.json(result);
  });

  authed.get("/tokens", (c) => c.json({ tokens: listVaultTokens(c.get("store").db) }));

  authed.post("/tokens", async (c) => {
    try {
      const body = (await c.req.json()) as {
        name?: string;
        scopes?: string[];
        expires_at?: string | null;
      };
      if (!body.name || !Array.isArray(body.scopes)) {
        return c.json(apiError(ErrorCodes.VALIDATION_ERROR, "name and scopes required"), 400);
      }
      const minted = createVaultToken(c.get("store").db, {
        name: body.name,
        scopes: body.scopes,
        expiresAt: body.expires_at ?? null,
      });
      return c.json(minted, 201);
    } catch (err) {
      return c.json(
        apiError(ErrorCodes.VALIDATION_ERROR, err instanceof Error ? err.message : "invalid"),
        400,
      );
    }
  });

  authed.delete("/tokens/:id", (c) => {
    const ok = revokeVaultToken(c.get("store").db, c.req.param("id"));
    if (!ok) {
      return c.json(
        apiError(ErrorCodes.TOKEN_NOT_FOUND, "Token not found"),
        HTTP_STATUS[ErrorCodes.TOKEN_NOT_FOUND] as 404,
      );
    }
    return c.json({ ok: true });
  });

  app.route("/", authed);
  return app;
}
