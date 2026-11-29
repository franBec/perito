import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import type {
  LlmGeneration,
  LlmModelChoice,
  SensitiveRedactor,
} from "@/features/llm";
import {
  LlmConfigurationError,
  LlmInvalidOutputError,
  LlmTransientError,
  type LlmCallError,
} from "@/lib/errors";

import type { AgentLlmCallRecord } from "./agent-trace-records";

export type CitedFailureReason =
  | "CONFIGURATION"
  | "INVALID_OUTPUT"
  | "MODEL_FAILED";

export type CitedCallInput = {
  model: LlmModelChoice;
  attempt: number;
  prompt: string;
};

export type CitedCall<T> = (
  input: CitedCallInput,
) => Effect.Effect<LlmGeneration<T>, LlmCallError>;

export type CitedValidation<T> =
  | { ok: true; value: T }
  | { ok: false; issues: string[]; previousText: string };

export type CitedAttemptResult<T> =
  | {
      status: "SUCCESS";
      value: T;
      generation: LlmGeneration<T>;
      calls: AgentLlmCallRecord[];
    }
  | {
      status: "FAILED";
      calls: AgentLlmCallRecord[];
      reason: CitedFailureReason;
      message: string;
    };

type AttemptOutcome<T> =
  | {
      ok: true;
      generation: LlmGeneration<T>;
      record: AgentLlmCallRecord;
    }
  | { ok: false; error: LlmCallError; record: AgentLlmCallRecord };

function safeTraceObject(value: unknown, redactor: SensitiveRedactor): unknown {
  const serialized = JSON.stringify(value);

  if (serialized === undefined) {
    return null;
  }

  try {
    return JSON.parse(redactor.redact(serialized));
  } catch {
    return null;
  }
}

function buildRepairPrompt(
  originalPrompt: string,
  previousText: string,
  issues: string[],
): string {
  const clipped = previousText.slice(0, 6_000);

  return [
    originalPrompt,
    "",
    "---",
    "The previous response was rejected.",
    "Reasons:",
    ...issues.map((issue) => `- ${issue}`),
    ...(clipped.length > 0
      ? ["", "Previous response:", clipped]
      : []),
    "",
    "Return a corrected object. Use only the pages above. Copy each citation quote exactly from the page text.",
  ].join("\n");
}

function numberField(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function costField(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function recordSuccess<T>(input: {
  generation: LlmGeneration<T>;
  attempt: number;
  modelChoice: LlmModelChoice;
  prompt: string;
  system: string;
  schemaName: string;
  redactor: SensitiveRedactor;
  now: () => Date;
}): AgentLlmCallRecord {
  return {
    id: randomUUID(),
    attempt: input.attempt,
    model: input.generation.modelId,
    modelChoice: input.modelChoice,
    status: "COMPLETED",
    inputTokens: input.generation.inputTokens,
    outputTokens: input.generation.outputTokens,
    costUsdMicros: input.generation.costUsdMicros,
    latencyMs: input.generation.latencyMs,
    request: {
      system: input.system,
      prompt: input.prompt,
      schemaName: input.schemaName,
      model: input.modelChoice,
    },
    response: {
      text: input.redactor.redact(input.generation.rawText),
      object: safeTraceObject(input.generation.object, input.redactor),
    },
    error: null,
    createdAt: input.now(),
  };
}

function recordFailure(input: {
  error: LlmCallError;
  attempt: number;
  modelChoice: LlmModelChoice;
  prompt: string;
  system: string;
  schemaName: string;
  redactor: SensitiveRedactor;
  now: () => Date;
}): AgentLlmCallRecord {
  const rawText =
    input.error instanceof LlmInvalidOutputError &&
    typeof input.error.rawText === "string"
      ? input.redactor.redact(input.error.rawText)
      : null;
  const details = input.error as {
    inputTokens?: unknown;
    outputTokens?: unknown;
    costUsdMicros?: unknown;
    latencyMs?: unknown;
  };

  return {
    id: randomUUID(),
    attempt: input.attempt,
    model: input.error.modelId ?? `unknown-${input.modelChoice}`,
    modelChoice: input.modelChoice,
    status: "FAILED",
    inputTokens: numberField(details.inputTokens),
    outputTokens: numberField(details.outputTokens),
    costUsdMicros: costField(details.costUsdMicros),
    latencyMs: numberField(details.latencyMs),
    request: {
      system: input.system,
      prompt: input.prompt,
      schemaName: input.schemaName,
      model: input.modelChoice,
    },
    response: rawText === null ? null : { text: rawText },
    error: input.error.message,
    createdAt: input.now(),
  };
}

function failedResult<T>(
  calls: AgentLlmCallRecord[],
  reason: CitedFailureReason,
): CitedAttemptResult<T> {
  return {
    status: "FAILED",
    calls,
    reason,
    message:
      reason === "CONFIGURATION"
        ? "The LLM is not configured."
        : reason === "INVALID_OUTPUT"
          ? "The model returned invalid or uncited output."
          : "The model request failed.",
  };
}

export const generateCitedObjectWithLlm = Effect.fn("generateCitedObjectWithLlm")(
  function* <T>(input: {
    system: string;
    prompt: string;
    schemaName: string;
    redactor: SensitiveRedactor;
    now: () => Date;
    call: CitedCall<T>;
    validate: (generation: LlmGeneration<T>) => CitedValidation<T>;
  }): Effect.fn.Return<CitedAttemptResult<T>, never, never> {
    const calls: AgentLlmCallRecord[] = [];
    let attempt = 0;
    let lastIssues: string[] = [];
    let lastPreviousText = "";

    const runAttempt = (
      modelChoice: LlmModelChoice,
      prompt: string,
    ): Effect.Effect<AttemptOutcome<T>, never, never> =>
      Effect.gen(function* () {
        attempt += 1;

        const outcome = yield* input.call({
          model: modelChoice,
          attempt,
          prompt,
        }).pipe(
          Effect.match({
            onSuccess: (generation) => ({ ok: true as const, generation }),
            onFailure: (error) => ({ ok: false as const, error }),
          }),
        );

        if (outcome.ok) {
          const record = recordSuccess({
            generation: outcome.generation,
            attempt,
            modelChoice,
            prompt,
            system: input.system,
            schemaName: input.schemaName,
            redactor: input.redactor,
            now: input.now,
          });

          calls.push(record);

          return {
            ok: true as const,
            generation: outcome.generation,
            record,
          };
        }

        const record = recordFailure({
          error: outcome.error,
          attempt,
          modelChoice,
          prompt,
          system: input.system,
          schemaName: input.schemaName,
          redactor: input.redactor,
          now: input.now,
        });

        calls.push(record);

        return { ok: false as const, error: outcome.error, record };
      });

    const fallbackPrompt = (): string =>
      lastIssues.length > 0 || lastPreviousText.length > 0
        ? buildRepairPrompt(
            input.prompt,
            lastPreviousText,
            lastIssues.length > 0
              ? lastIssues
              : ["The previous response was rejected."],
          )
        : input.prompt;

    const primary = yield* runAttempt("primary", input.prompt);

    if (!primary.ok) {
      if (primary.error instanceof LlmConfigurationError) {
        return failedResult(calls, "CONFIGURATION");
      }

      const retry = yield* runAttempt("primary", input.prompt);

      if (!retry.ok) {
        if (retry.error instanceof LlmConfigurationError) {
          return failedResult(calls, "CONFIGURATION");
        }
      } else {
        const validation = input.validate(retry.generation);

        if (validation.ok) {
          return {
            status: "SUCCESS",
            value: validation.value,
            generation: retry.generation,
            calls,
          } as const;
        }

        lastIssues = validation.issues;
        lastPreviousText = validation.previousText;
      }
    } else {
      const validation = input.validate(primary.generation);

      if (validation.ok) {
        return {
          status: "SUCCESS",
          value: validation.value,
          generation: primary.generation,
          calls,
        } as const;
      }

      lastIssues = validation.issues;
      lastPreviousText = validation.previousText;

      const repair = yield* runAttempt(
        "primary",
        buildRepairPrompt(input.prompt, lastPreviousText, lastIssues),
      );

      if (!repair.ok) {
        if (repair.error instanceof LlmConfigurationError) {
          return failedResult(calls, "CONFIGURATION");
        }
      } else {
        const repairValidation = input.validate(repair.generation);

        if (repairValidation.ok) {
          return {
            status: "SUCCESS",
            value: repairValidation.value,
            generation: repair.generation,
            calls,
          } as const;
        }

        lastIssues = repairValidation.issues;
        lastPreviousText = repairValidation.previousText;
      }
    }

    const fallback = yield* runAttempt("fallback", fallbackPrompt());

    if (!fallback.ok) {
      if (fallback.error instanceof LlmConfigurationError) {
        return failedResult(calls, "CONFIGURATION");
      }

      if (fallback.error instanceof LlmTransientError) {
        return failedResult(calls, "MODEL_FAILED");
      }

      return failedResult(calls, "INVALID_OUTPUT");
    }

    const fallbackValidation = input.validate(fallback.generation);

    if (fallbackValidation.ok) {
      return {
        status: "SUCCESS",
        value: fallbackValidation.value,
        generation: fallback.generation,
        calls,
      } as const;
    }

    return failedResult(calls, "INVALID_OUTPUT");
  },
);
