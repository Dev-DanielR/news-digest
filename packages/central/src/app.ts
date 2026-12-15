import { Hono } from "hono";
import type { Db } from "./db/index.js";
import {
  authMiddleware,
  type AppVariables,
} from "./auth.js";
import { ErrorCodes, jsonError } from "./http.js";
import { logger } from "./logger.js";
import { adminRoutes } from "./routes/admin.js";
import { tagsRoutes } from "./routes/tags.js";
import { storiesRoutes } from "./routes/stories.js";
import { notesRoutes } from "./routes/notes.js";
import { syncRoutes } from "./routes/sync.js";

export function createApp(db: Db) {
  const app = new Hono<{ Variables: AppVariables }>();

  app.use("*", async (c, next) => {
    c.set("db", db);
    await next();
  });
  app.use("/v1/*", authMiddleware);

  app.get("/v1/health", (c) =>
    c.json({ ok: true, version: "0.1.0", service: "central" }),
  );

  app.route("/v1/admin", adminRoutes);
  app.route("/v1/tags", tagsRoutes);
  app.route("/v1/stories", storiesRoutes);
  app.route("/v1/notes", notesRoutes);
  app.route("/v1/sync", syncRoutes);

  app.onError((err, c) => {
    logger.error({ err }, "unhandled error");
    return jsonError(c, ErrorCodes.INTERNAL, err.message || "Internal error", 500);
  });

  return app;
}

export type CentralApp = ReturnType<typeof createApp>;
