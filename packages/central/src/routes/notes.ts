import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables } from "../auth.js";
import {
  contributorIdFromAuth,
  requireAuth,
  requireNotesWrite,
} from "../auth.js";
import { AppError, ErrorCodes, jsonError } from "../http.js";
import * as notesSvc from "../services/notes.js";

export const notesRoutes = new Hono<{ Variables: AppVariables }>();

notesRoutes.get("/:id", requireAuth(), async (c) => {
  try {
    const note = await notesSvc.getNote(c.get("db"), c.req.param("id"));
    return c.json({ note });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

notesRoutes.post("/", requireNotesWrite(), async (c) => {
  const auth = c.get("auth")!;
  const contributorId = contributorIdFromAuth(auth);
  if (!contributorId) {
    return jsonError(
      c,
      ErrorCodes.FORBIDDEN,
      "Admin bootstrap without contributor cannot create notes; create a contributor first",
      403,
    );
  }
  try {
    const note = await notesSvc.createNote(
      c.get("db"),
      contributorId,
      await c.req.json(),
    );
    return c.json({ note }, 201);
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

notesRoutes.patch("/:id", requireNotesWrite(), async (c) => {
  try {
    const note = await notesSvc.patchNote(
      c.get("db"),
      c.req.param("id"),
      await c.req.json(),
    );
    return c.json({ note });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

notesRoutes.post("/:id/retract", requireNotesWrite(), async (c) => {
  const raw = await c.req.json().catch(() => ({}));
  const reason =
    raw && typeof raw === "object" && "reason" in raw
      ? (raw as { reason?: string | null }).reason
      : undefined;
  try {
    const note = await notesSvc.retractNote(
      c.get("db"),
      c.req.param("id"),
      reason,
    );
    return c.json({ note });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

notesRoutes.put("/:id/tags", requireNotesWrite(), async (c) => {
  try {
    const note = await notesSvc.retagNote(
      c.get("db"),
      c.req.param("id"),
      await c.req.json(),
    );
    return c.json({ note });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

notesRoutes.post("/:id/stories", requireNotesWrite(), async (c) => {
  const schema = z.object({ story_id: z.string().min(1) });
  const parsed = schema.safeParse(await c.req.json());
  if (!parsed.success) {
    return jsonError(c, ErrorCodes.VALIDATION_ERROR, "story_id required");
  }
  try {
    const note = await notesSvc.attachStory(
      c.get("db"),
      c.req.param("id"),
      parsed.data.story_id,
    );
    return c.json({ note });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

notesRoutes.delete("/:id/stories/:storyId", requireNotesWrite(), async (c) => {
  try {
    const note = await notesSvc.detachStory(
      c.get("db"),
      c.req.param("id"),
      c.req.param("storyId"),
    );
    return c.json({ note });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});
