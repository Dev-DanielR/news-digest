import type { Context } from "hono";
import { validateBearer } from "../auth/tokens.js";
import type { Env } from "../http/context.js";
import { TOOL_DEFS, callTool } from "./tools.js";
import { VAULT_VERSION } from "../version.js";

type JsonRpcId = string | number | null;

type JsonRpcRequest = {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
};

function rpcResult(id: JsonRpcId | undefined, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcError(id: JsonRpcId | undefined, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

/**
 * Minimal MCP JSON-RPC over POST /mcp (Streamable HTTP–compatible simple POST).
 * Official SDK transport expects Node IncomingMessage; Hono uses Fetch, so we
 * implement initialize / tools/list / tools/call directly.
 */
export async function handleMcpPost(c: Context<Env>): Promise<Response> {
  const store = c.get("store");
  const auth = validateBearer(store.db, c.req.header("Authorization"));
  if (!auth.ok) {
    return c.json(rpcError(null, -32001, "Unauthorized"), 401);
  }

  let body: JsonRpcRequest;
  try {
    body = (await c.req.json()) as JsonRpcRequest;
  } catch {
    return c.json(rpcError(null, -32700, "Parse error"), 400);
  }

  const id = body.id;
  const method = body.method ?? "";
  const params = (body.params ?? {}) as Record<string, unknown>;

  switch (method) {
    case "initialize":
      return c.json(
        rpcResult(id, {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "news-digest-vault", version: VAULT_VERSION },
        }),
      );
    case "notifications/initialized":
    case "initialized":
      return c.body(null, 204);
    case "ping":
      return c.json(rpcResult(id, {}));
    case "tools/list":
      return c.json(
        rpcResult(id, {
          tools: TOOL_DEFS.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        }),
      );
    case "tools/call": {
      const name = String(params.name ?? "");
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      const result = await callTool(store, c.get("secrets"), name, args);
      return c.json(rpcResult(id, result));
    }
    default:
      return c.json(rpcError(id, -32601, `Method not found: ${method}`), 400);
  }
}
