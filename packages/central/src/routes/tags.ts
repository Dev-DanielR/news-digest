import { Hono } from "hono";
import { z } from "zod";
import { TagSlug } from "@news-digest/shared";
import type { AppVariables } from "../auth.js";
import { requireAdmin, requireAuth } from "../auth.js";
import { AppError, ErrorCodes, jsonError } from "../http.js";
import * as tagsSvc from "../services/tags.js";

export const tagsRoutes = new Hono<{ Variables: AppVariables }>();

tagsRoutes.get("/", requireAuth(), async (c) => {
  const tags = await tagsSvc.listTags(c.get("db"));
  return c.json({ tags });
});

tagsRoutes.post("/", requireAdmin(), async (c) => {
  const raw = await c.req.json();
  const schema = z.object({
    slug: TagSlug,
    label: z.string().min(1),
    description: z.string().nullable().optional(),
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
    const tag = await tagsSvc.createTag(c.get("db"), parsed.data);
    return c.json({ tag }, 201);
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

tagsRoutes.patch("/:slug", requireAdmin(), async (c) => {
  const raw = await c.req.json();
  const schema = z.object({
    label: z.string().min(1).optional(),
    description: z.string().nullable().optional(),
    archived: z.boolean().optional(),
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
    const tag = await tagsSvc.patchTag(
      c.get("db"),
      c.req.param("slug"),
      parsed.data,
    );
    return c.json({ tag });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});
