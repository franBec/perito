import { Data } from "effect";

export const ERROR_CODES = [
  "VALIDATION_FAILED",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "UPSTREAM_UNAVAILABLE",
  "INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const errorCodes: ReadonlySet<string> = new Set(ERROR_CODES);

/**
 * Every failure that crosses an application boundary satisfies this shape.
 * The boundary adds a trace id and strips causes before the UI sees it.
 */
export interface AppError {
  readonly _tag: string;
  readonly code: ErrorCode;
  readonly message: string;
  readonly reason?: string;
  readonly fields?: Record<string, string[]>;
  readonly retryable?: boolean;
  readonly cause?: unknown;
}

export class ValidationError extends Data.TaggedError("ValidationError")<{
  message: string;
  fields: Record<string, string[]>;
}> {
  readonly code = "VALIDATION_FAILED" as const;
  readonly retryable = false as const;
}

export class UnauthenticatedError extends Data.TaggedError(
  "UnauthenticatedError",
)<{
  message: string;
  cause?: unknown;
}> {
  readonly code = "UNAUTHENTICATED" as const;
  readonly retryable = false as const;
}

export class ForbiddenError extends Data.TaggedError("ForbiddenError")<{
  message: string;
  reason?: string;
}> {
  readonly code = "FORBIDDEN" as const;
  readonly retryable = false as const;
}

export class NotFoundError extends Data.TaggedError("NotFoundError")<{
  resource: string;
  id?: string;
}> {
  readonly code = "NOT_FOUND" as const;
  readonly retryable = false as const;
  readonly message: string;

  constructor(args: { resource: string; id?: string }) {
    super(args);
    this.message = args.id
      ? `${args.resource} ${args.id} not found`
      : `${args.resource} not found`;
  }
}

export class ConflictError extends Data.TaggedError("ConflictError")<{
  message: string;
  reason: string;
}> {
  readonly code = "CONFLICT" as const;
  readonly retryable = false as const;
}

export class RateLimitedError extends Data.TaggedError("RateLimitedError")<{
  message: string;
  retryAfterSeconds?: number;
}> {
  readonly code = "RATE_LIMITED" as const;
  readonly retryable = true as const;
}

export class UpstreamError extends Data.TaggedError("UpstreamError")<{
  message: string;
  service: string;
  retryable: boolean;
  cause?: unknown;
}> {
  readonly code = "UPSTREAM_UNAVAILABLE" as const;
}

export class DatabaseError extends Data.TaggedError("DatabaseError")<{
  cause: unknown;
}> {
  readonly code = "UPSTREAM_UNAVAILABLE" as const;
  readonly retryable = true as const;
  readonly message = "Database unavailable";
}

export class InternalError extends Data.TaggedError("InternalError")<{
  message: string;
  cause?: unknown;
}> {
  readonly code = "INTERNAL" as const;
  readonly retryable = false as const;
}

export class DocumentExtractionError extends Data.TaggedError(
  "DocumentExtractionError",
)<{
  message: string;
  reason: "ENCRYPTED" | "BROKEN" | "UNSUPPORTED" | "READ_FAILED";
  cause?: unknown;
}> {
  readonly code = "INTERNAL" as const;
  readonly retryable = false as const;
}

export class LlmConfigurationError extends Data.TaggedError(
  "LlmConfigurationError",
)<{
  message: string;
  modelId?: string;
  cause?: unknown;
}> {
  readonly code = "INTERNAL" as const;
  readonly retryable = false as const;
}

export class LlmTransientError extends Data.TaggedError("LlmTransientError")<{
  message: string;
  modelId?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsdMicros?: number | null;
  latencyMs?: number;
  cause?: unknown;
}> {
  readonly code = "UPSTREAM_UNAVAILABLE" as const;
  readonly retryable = true as const;
}

export class LlmInvalidOutputError extends Data.TaggedError(
  "LlmInvalidOutputError",
)<{
  message: string;
  modelId?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsdMicros?: number | null;
  latencyMs?: number;
  rawText?: string;
  cause?: unknown;
}> {
  readonly code = "INTERNAL" as const;
  readonly retryable = false as const;
}

export type LlmCallError =
  | LlmConfigurationError
  | LlmTransientError
  | LlmInvalidOutputError;

export function isLlmCallError(value: unknown): value is LlmCallError {
  return (
    value instanceof LlmConfigurationError ||
    value instanceof LlmTransientError ||
    value instanceof LlmInvalidOutputError
  );
}

export class ClaimFactsExtractionError extends Data.TaggedError(
  "ClaimFactsExtractionError",
)<{
  message: string;
  reason: "NO_DOCUMENTS" | "CONFIGURATION" | "MODEL_FAILED" | "INVALID_OUTPUT";
}> {
  readonly code = "INTERNAL" as const;
  readonly retryable = false as const;
}

export class PolicyClausesExtractionError extends Data.TaggedError(
  "PolicyClausesExtractionError",
)<{
  message: string;
  reason: "CONFIGURATION" | "MODEL_FAILED" | "INVALID_OUTPUT";
}> {
  readonly code = "INTERNAL" as const;
  readonly retryable = false as const;
}

export class CoverageAssessmentError extends Data.TaggedError(
  "CoverageAssessmentError",
)<{
  message: string;
  reason: "CONFIGURATION" | "MODEL_FAILED" | "INVALID_OUTPUT";
}> {
  readonly code = "INTERNAL" as const;
  readonly retryable = false as const;
}

export class ClaimFormFillError extends Data.TaggedError("ClaimFormFillError")<{
  message: string;
  reason: "TEMPLATE_MISSING" | "TEMPLATE_MISMATCH" | "PDF_FAILED";
  cause?: unknown;
}> {
  readonly code = "INTERNAL" as const;
  readonly retryable = false as const;
}

export function isAppError(value: unknown): value is AppError {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Partial<AppError>;

  return (
    typeof candidate._tag === "string" &&
    typeof candidate.code === "string" &&
    errorCodes.has(candidate.code) &&
    typeof candidate.message === "string"
  );
}
