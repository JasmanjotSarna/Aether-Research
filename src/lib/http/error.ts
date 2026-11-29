/**
 * Structured JSON errors for the public API routes.
 *
 * Every non-2xx response from `/api/agent` and `/api/pdf` uses this shape so a
 * client never has to guess whether `error` is a string, an object, or an SSE
 * event:
 *
 *   { "error": { "code": "rate_limited", "message": "...", "retryAfterSeconds": 42 } }
 *
 * A 429 also carries the standard `Retry-After` header. The real cause is
 * written to the server log (Vercel function logs) with secrets redacted.
 */

import { redactSecrets } from "../errors";

export type ApiErrorCode =
  | "invalid_json"
  | "invalid_request"
  | "payload_too_large"
  | "rate_limited"
  | "internal_error";

export interface ApiErrorPayload {
  error: {
    code: ApiErrorCode;
    message: string;
    retryAfterSeconds?: number;
  };
}

/** Log the underlying cause without leaking keys or provider secrets. */
export function logApiError(code: string, cause: unknown): void {
  const message =
    cause instanceof Error
      ? cause.message
      : typeof cause === "string"
        ? cause
        : JSON.stringify(cause);
  console.error(`[api] ${code}: ${redactSecrets(message).slice(0, 600)}`);
  if (cause instanceof Error && cause.stack) {
    console.error(`[api] ${code} stack: ${redactSecrets(cause.stack).slice(0, 2000)}`);
  }
}

export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
  retryAfterSeconds?: number,
  cause?: unknown
): Response {
  if (cause !== undefined) logApiError(code, cause);

  const payload: ApiErrorPayload = {
    error: {
      code,
      message,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    },
  };

  return Response.json(payload, {
    status,
    headers:
      status === 429 && retryAfterSeconds !== undefined
        ? { "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds))), "Cache-Control": "no-store" }
        : { "Cache-Control": "no-store" },
  });
}

/** Map a validation status to the matching error code. */
export function codeForStatus(status: number): ApiErrorCode {
  if (status === 413) return "payload_too_large";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "internal_error";
  return "invalid_request";
}
