import { serve } from "@hono/node-server";
import { getDbHandle } from "./db/index.js";
import { createApp } from "./app.js";
import { logger } from "./logger.js";

async function main() {
  const handle = await getDbHandle();
  const app = createApp(handle.db);
  const port = Number(process.env.PORT ?? "8788");
  logger.info(
    { port, db: handle.kind },
    "News Central listening",
  );
  serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" });
}

main().catch((err) => {
  logger.error({ err }, "fatal");
  process.exit(1);
});
