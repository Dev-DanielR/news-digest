export const ErrorCodes = {
  NOTE_NOT_FOUND: "NOTE_NOT_FOUND",
  TAG_NOT_FOUND: "TAG_NOT_FOUND",
  STORY_NOT_FOUND: "STORY_NOT_FOUND",
  INVALID_NOTE_BODY: "INVALID_NOTE_BODY",
  NOTE_TOO_LARGE: "NOTE_TOO_LARGE",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  CONFLICT: "CONFLICT",
  INBOX_NOT_FOUND: "INBOX_NOT_FOUND",
  TOKEN_NOT_FOUND: "TOKEN_NOT_FOUND",
  RATE_LIMITED: "RATE_LIMITED",
  INTERNAL: "INTERNAL",
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export type ApiErrorBody = {
  error: {
    code: ErrorCode | string;
    message: string;
  };
};

export function apiError(code: ErrorCode | string, message: string): ApiErrorBody {
  return { error: { code, message } };
}

export const HTTP_STATUS: Record<string, number> = {
  [ErrorCodes.NOTE_NOT_FOUND]: 404,
  [ErrorCodes.TAG_NOT_FOUND]: 400,
  [ErrorCodes.STORY_NOT_FOUND]: 400,
  [ErrorCodes.INVALID_NOTE_BODY]: 400,
  [ErrorCodes.NOTE_TOO_LARGE]: 413,
  [ErrorCodes.VALIDATION_ERROR]: 400,
  [ErrorCodes.UNAUTHORIZED]: 401,
  [ErrorCodes.FORBIDDEN]: 403,
  [ErrorCodes.CONFLICT]: 409,
  [ErrorCodes.INBOX_NOT_FOUND]: 404,
  [ErrorCodes.TOKEN_NOT_FOUND]: 404,
  [ErrorCodes.RATE_LIMITED]: 429,
  [ErrorCodes.INTERNAL]: 500,
};
