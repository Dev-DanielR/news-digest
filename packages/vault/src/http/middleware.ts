import { createMiddleware } from "hono/factory";
import { apiError, ErrorCodes, HTTP_STATUS } from "@news-digest/shared";
import { validateBearer } from "../auth/tokens.js";
import type { Env } from "./context.js";

export const vaultAuth = createMiddleware<Env>(async (c, next) => {
  const store = c.get("store");
  const result = validateBearer(store.db, c.req.header("Authorization"));
  if (!result.ok) {
    return c.json(apiError(ErrorCodes.UNAUTHORIZED, "Invalid or missing vault token"), HTTP_STATUS[ErrorCodes.UNAUTHORIZED] as 401);
  }
  c.set("tokenId", result.tokenId);
  c.set("scopes", result.scopes);
  await next();
});
