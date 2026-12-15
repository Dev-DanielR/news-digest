import {
  apiError,
  ErrorCodes,
  HTTP_STATUS,
  type ErrorCode,
} from "@news-digest/shared";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class AppError extends Error {
  constructor(
    public code: ErrorCode | string,
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function jsonError(
  c: Context,
  code: ErrorCode | string,
  message: string,
  status?: number,
) {
  const s = (status ?? HTTP_STATUS[code] ?? 400) as ContentfulStatusCode;
  return c.json(apiError(code, message), s);
}

export function toIso(d: Date | string | null | undefined): string | null {
  if (d == null) return null;
  if (typeof d === "string") return new Date(d).toISOString();
  return d.toISOString();
}

export function requireIso(d: Date | string): string {
  return toIso(d) ?? new Date().toISOString();
}

export { ErrorCodes, apiError };
