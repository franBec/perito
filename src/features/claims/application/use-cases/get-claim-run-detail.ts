import { Effect } from "effect";

import { createSensitiveRedactor } from "@/features/llm";
import type { AppError } from "@/lib/errors";

import type { ClaimRunDetailView } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";
import { redactTraceValue } from "../trace-export";

export const getClaimRunDetail = Effect.fn("getClaimRunDetail")(
  function* (input: {
    claimId: string;
    runId: string;
  }): Effect.fn.Return<ClaimRunDetailView | null, AppError, ClaimsRepository> {
    const repository = yield* ClaimsRepository;
    const record = yield* repository.findRunDetail(input);

    if (record === null) {
      return null;
    }

    const redactor = createSensitiveRedactor(record.sensitive);
    const redact = (text: string) => redactor.redact(text);
    const redactRecord = (value: Record<string, unknown>) =>
      redactTraceValue(value, redact) as Record<string, unknown>;

    return {
      claim: record.claim,
      run: {
        id: record.run.id,
        kind: record.run.kind,
        status: record.run.status,
        model: record.run.model,
        promptVersion: record.run.promptVersion,
        startedAt: record.run.startedAt,
        finishedAt: record.run.finishedAt,
        inputTokens: record.run.inputTokens,
        outputTokens: record.run.outputTokens,
        costUsdMicros: record.run.costUsdMicros,
        latencyMs: record.run.latencyMs,
        error:
          record.run.error === null
            ? null
            : (redactTraceValue(record.run.error, redact) as string),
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
        })),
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
        input: redactRecord(step.input),
        output: step.output === null ? null : redactRecord(step.output),
      })),
    };
  },
);
