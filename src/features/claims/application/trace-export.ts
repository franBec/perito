import { createSensitiveRedactor } from "@/features/llm";

import type { ClaimRunDetailRecord } from "./ports/claims-repository";
import type { ClaimTraceExport } from "./dto";

const SECRET_KEY =
  /^(api[_-]?key|authorization|bearer|secret|password|access[_-]?token|refresh[_-]?token|client[_-]?secret)$/i;

const SECRET_STRING =
  /\bsk-[A-Za-z0-9_-]{16,}\b|\bBearer\s+[A-Za-z0-9._-]+\b/g;

function redactString(value: string): string {
  return value.replace(SECRET_STRING, "[REDACTED]");
}

export function redactTraceValue(
  value: unknown,
  redact: (text: string) => string,
): unknown {
  if (typeof value === "string") {
    return redactString(redact(value));
  }

  if (Array.isArray(value)) {
    return value.map((entry) => redactTraceValue(entry, redact));
  }

  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};

    for (const key of Object.keys(record)) {
      result[key] = SECRET_KEY.test(key)
        ? "[REDACTED]"
        : redactTraceValue(record[key], redact);
    }

    return result;
  }

  return value;
}

function redactRecord(
  value: Record<string, unknown>,
  redact: (text: string) => string,
): Record<string, unknown> {
  return redactTraceValue(value, redact) as Record<string, unknown>;
}

export function buildClaimTraceExport(
  record: ClaimRunDetailRecord,
): ClaimTraceExport {
  const redactor = createSensitiveRedactor(record.sensitive);
  const redact = (text: string) => redactor.redact(text);

  return {
    schemaVersion: "perito.trace/v1",
    claimId: record.claim.id,
    run: {
      id: record.run.id,
      kind: record.run.kind,
      status: record.run.status,
      model: record.run.model,
      promptVersion: record.run.promptVersion,
      startedAt: record.run.startedAt.toISOString(),
      finishedAt: record.run.finishedAt?.toISOString() ?? null,
      inputTokens: record.run.inputTokens,
      outputTokens: record.run.outputTokens,
      costUsdMicros: record.run.costUsdMicros,
      latencyMs: record.run.latencyMs,
      error:
        record.run.error === null
          ? null
          : (redactTraceValue(record.run.error, redact) as string),
    },
    steps: record.steps.map((step) => ({
      id: step.id,
      name: step.name,
      status: step.status,
      latencyMs: step.latencyMs,
      error:
        step.error === null
          ? null
          : (redactTraceValue(step.error, redact) as string),
      createdAt: step.createdAt.toISOString(),
      input: redactRecord(step.input, redact),
      output:
        step.output === null ? null : redactRecord(step.output, redact),
    })),
    calls: record.calls.map((call) => ({
      id: call.id,
      attempt: call.attempt,
      model: call.model,
      status: call.status,
      inputTokens: call.inputTokens,
      outputTokens: call.outputTokens,
      costUsdMicros: call.costUsdMicros,
      latencyMs: call.latencyMs,
      error:
        call.error === null
          ? null
          : (redactTraceValue(call.error, redact) as string),
      createdAt: call.createdAt.toISOString(),
    })),
  };
}
