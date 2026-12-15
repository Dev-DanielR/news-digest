import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables } from "../auth.js";
import { requireAuth, requireNotesWrite } from "../auth.js";
import { AppError, ErrorCodes, jsonError } from "../http.js";
import * as storiesSvc from "../services/stories.js";

export const storiesRoutes = new Hono<{ Variables: AppVariables }>();

storiesRoutes.get("/", requireAuth(), async (c) => {
  const stories = await storiesSvc.listStories(c.get("db"));
  return c.json({ stories });
});

storiesRoutes.get("/:id", requireAuth(), async (c) => {
  try {
    const story = await storiesSvc.getStory(c.get("db"), c.req.param("id"));
    return c.json({ story });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

storiesRoutes.post("/", requireNotesWrite(), async (c) => {
  const raw = await c.req.json();
  const schema = z.object({
    title: z.string().min(1),
    summary: z.string().nullable().optional(),
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      c,
      ErrorCodes.VALIDATION_ERROR,
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  try {
    const story = await storiesSvc.createStory(c.get("db"), parsed.data);
    return c.json({ story }, 201);
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

storiesRoutes.patch("/:id", requireNotesWrite(), async (c) => {
  const raw = await c.req.json();
  const schema = z.object({
    title: z.string().min(1).optional(),
    summary: z.string().nullable().optional(),
    closed: z.boolean().optional(),
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      c,
      ErrorCodes.VALIDATION_ERROR,
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  try {
    const story = await storiesSvc.patchStory(
      c.get("db"),
      c.req.param("id"),
      parsed.data,
    );
    return c.json({ story });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});
