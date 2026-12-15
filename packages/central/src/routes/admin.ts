import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables } from "../auth.js";
import { requireAdmin } from "../auth.js";
import { AppError, ErrorCodes, jsonError } from "../http.js";
import * as contributorsSvc from "../services/contributors.js";

const createBody = z.object({
  display_name: z.string().min(1),
  kind: z.enum(["human", "llm"]).optional(),
  oidc_sub: z.string().nullable().optional(),
  is_admin: z.boolean().optional(),
});

const disableBody = z.object({
  disabled: z.boolean(),
});

export const adminRoutes = new Hono<{ Variables: AppVariables }>();

adminRoutes.use("*", requireAdmin());

adminRoutes.get("/contributors", async (c) => {
  const list = await contributorsSvc.listContributors(c.get("db"));
  return c.json({ contributors: list });
});

adminRoutes.post("/contributors", async (c) => {
  const raw = await c.req.json();
  const parsed = createBody.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      c,
      ErrorCodes.VALIDATION_ERROR,
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  try {
    const contributor = await contributorsSvc.createContributor(
      c.get("db"),
      parsed.data,
    );
    return c.json({ contributor }, 201);
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

adminRoutes.post("/contributors/:id/api-keys", async (c) => {
  try {
    const result = await contributorsSvc.issueApiKey(
      c.get("db"),
      c.req.param("id"),
    );
    return c.json(result, 201);
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

adminRoutes.delete("/contributors/:id/api-keys", async (c) => {
  try {
    await contributorsSvc.clearApiKey(c.get("db"), c.req.param("id"));
    return c.json({ ok: true });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});

adminRoutes.post("/contributors/:id/disable", async (c) => {
  const raw = await c.req.json();
  const parsed = disableBody.safeParse(raw);
  if (!parsed.success) {
    return jsonError(c, ErrorCodes.VALIDATION_ERROR, "disabled boolean required");
  }
  try {
    const contributor = await contributorsSvc.setDisabled(
      c.get("db"),
      c.req.param("id"),
      parsed.data.disabled,
    );
    return c.json({ contributor });
  } catch (e) {
    if (e instanceof AppError) return jsonError(c, e.code, e.message, e.status);
    throw e;
  }
});
