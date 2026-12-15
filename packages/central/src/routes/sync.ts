import { Hono } from "hono";
import type { AppVariables } from "../auth.js";
import { requirePull } from "../auth.js";
import * as syncSvc from "../services/sync.js";

export const syncRoutes = new Hono<{ Variables: AppVariables }>();

syncRoutes.use("*", requirePull());

function parseCsv(v: string | undefined): string[] {
  if (!v) return [];
  return v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

syncRoutes.get("/events", async (c) => {
  const cursor = c.req.query("cursor") ?? undefined;
  const tags = parseCsv(c.req.query("tags") ?? undefined);
  const limit = Number(c.req.query("limit") ?? "100");
  const result = await syncSvc.syncNoteEvents(c.get("db"), {
    cursor,
    tags,
    limit: Number.isFinite(limit) ? limit : 100,
  });
  return c.json(result);
});

syncRoutes.get("/meta", async (c) => {
  const cursor = c.req.query("cursor") ?? undefined;
  const tags = parseCsv(c.req.query("tags") ?? undefined);
  const known = parseCsv(c.req.query("known_story_ids") ?? undefined);
  const limit = Number(c.req.query("limit") ?? "100");
  const result = await syncSvc.syncMetaEvents(c.get("db"), {
    cursor,
    tags,
    known_story_ids: known,
    limit: Number.isFinite(limit) ? limit : 100,
  });
  return c.json(result);
});

syncRoutes.get("/snapshot", async (c) => {
  const tags = parseCsv(c.req.query("tags") ?? undefined);
  const result = await syncSvc.syncSnapshot(c.get("db"), tags);
  return c.json(result);
});
