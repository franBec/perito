import type { ErrorCode } from "./errors";
import { isAppError } from "./errors";

export type AppErrorShape = {
  code: ErrorCode;
  reason?: string;
  message: string;
  fields?: Record<string, string[]>;
  retryable: boolean;
  traceId: string;
};

const statusByCode: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  UPSTREAM_UNAVAILABLE: 503,
  INTERNAL: 500,
};

const titleByCode: Record<ErrorCode, string> = {
  VALIDATION_FAILED: "Validation failed",
  UNAUTHENTICATED: "Authentication required",
  FORBIDDEN: "Forbidden",
  NOT_FOUND: "Not found",
  CONFLICT: "Conflict",
  RATE_LIMITED: "Too many requests",
  UPSTREAM_UNAVAILABLE: "Upstream unavailable",
  INTERNAL: "Internal error",
};

const safeMessageByCode: Record<ErrorCode, string> = {
  VALIDATION_FAILED: "Check the highlighted fields.",
  UNAUTHENTICATED: "Sign in to continue.",
  FORBIDDEN: "You do not have access to this action.",
  NOT_FOUND: "The requested item does not exist.",
  CONFLICT: "The item changed. Reload and try again.",
  RATE_LIMITED: "Too many requests. Try again shortly.",
  UPSTREAM_UNAVAILABLE: "A dependency is unavailable. Try again shortly.",
  INTERNAL: "Something went wrong. Try again.",
};

const retryableByCode: Record<ErrorCode, boolean> = {
  VALIDATION_FAILED: false,
  UNAUTHENTICATED: false,
  FORBIDDEN: false,
  NOT_FOUND: false,
  CONFLICT: false,
  RATE_LIMITED: true,
  UPSTREAM_UNAVAILABLE: true,
  INTERNAL: false,
};

export function statusFor(code: ErrorCode): number {
  return statusByCode[code];
}

export function toAppErrorShape(
  error: unknown,
  traceId: string,
): AppErrorShape {
  if (!isAppError(error)) {
    return {
      code: "INTERNAL",
      message: safeMessageByCode.INTERNAL,
      retryable: retryableByCode.INTERNAL,
      traceId,
    };
  }

  return {
    code: error.code,
    reason: error.reason,
    message: error.message || safeMessageByCode[error.code],
    fields: error.fields,
    retryable: error.retryable ?? retryableByCode[error.code],
    traceId,
  };
}

export function problemResponse(
  error: AppErrorShape,
  instance: string,
): Response {
  const status = statusFor(error.code);

  return Response.json(
    {
      type: `https://perito.pollito.tech/problems/${error.code.toLowerCase().replaceAll("_", "-")}`,
      title: titleByCode[error.code],
      status,
      detail: error.message,
      instance,
      code: error.code,
      reason: error.reason,
      retryable: error.retryable,
      traceId: error.traceId,
      errors: error.fields,
    },
    {
      status,
      headers: {
        "content-type": "application/problem+json",
        "x-trace-id": error.traceId,
      },
    },
  );
}
