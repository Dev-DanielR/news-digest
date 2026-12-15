import { Hono } from "hono";
import { readFileSync, existsSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { VaultStore } from "../db/client.js";
import type { SecretStore } from "../auth/secrets.js";
import type { Env } from "./context.js";
import { buildV1Routes } from "./routes/v1.js";
import { handleMcpPost } from "../mcp/jsonrpc.js";

const PUBLIC_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function resolvePublicDir(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(here, "public"),
    join(here, "..", "public"),
    join(here, "..", "..", "public"),
  ];
  for (const p of candidates) {
    if (existsSync(join(p, "index.html"))) return p;
  }
  return null;
}

function safePublicFile(publicDir: string, name: string): string | null {
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\")) return null;
  const full = resolve(publicDir, name);
  return existsSync(full) ? full : null;
}

export function createApp(store: VaultStore, secrets: SecretStore): Hono<Env> {
  const app = new Hono<Env>();

  app.use("*", async (c, next) => {
    c.set("store", store);
    c.set("secrets", secrets);
    await next();
  });

  app.route("/v1", buildV1Routes());

  app.post("/mcp", (c) => handleMcpPost(c));
  app.get("/mcp", (c) =>
    c.json(
      {
        jsonrpc: "2.0",
        error: { code: -32000, message: "Method not allowed. Use POST." },
        id: null,
      },
      405,
    ),
  );

  const publicDir = resolvePublicDir();
  const indexPath = publicDir ? join(publicDir, "index.html") : null;
  const indexHtml = indexPath && existsSync(indexPath)
    ? readFileSync(indexPath, "utf8")
    : "<html><body>UI missing</body></html>";

  app.get("/", (c) => c.html(indexHtml));
  app.get("/ui", (c) => c.redirect("/"));
  app.get("/index.html", (c) => c.html(indexHtml));

  if (publicDir) {
    app.get("/:file", (c) => {
      const name = c.req.param("file");
      const full = safePublicFile(publicDir, name);
      if (!full) return c.notFound();
      const mime = PUBLIC_MIME[extname(name)] || "application/octet-stream";
      const body = readFileSync(full);
      return c.body(body, 200, { "Content-Type": mime });
    });
  }

  return app;
}
