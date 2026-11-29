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

import {
  claimFactsCitationIssues,
  claimFactsNeedsHuman,
  claimFactsShapeIssues,
  type ClaimFactCitation,
  type ClaimFactField,
  type ClaimFacts,
  type CitationPageIndex,
} from "../domain/claim-facts";
import type { ClaimFactsCallRecord } from "./claim-facts-trace";

export type ClaimFactsFailureReason =
  | "CONFIGURATION"
  | "INVALID_OUTPUT"
  | "MODEL_FAILED";

export type ClaimFactsCallInput = {
  model: LlmModelChoice;
  attempt: number;
  prompt: string;
};

export type ClaimFactsCall = (
  input: ClaimFactsCallInput,
) => Effect.Effect<LlmGeneration<ClaimFacts>, LlmCallError>;

export type ClaimFactsAttemptResult =
  | {
      status: "SUCCESS";
      facts: ClaimFacts;
      generation: LlmGeneration<ClaimFacts>;
      calls: ClaimFactsCallRecord[];
      needsHuman: boolean;
      missingRequiredFields: ClaimFactField[];
      lowConfidenceFields: ClaimFactField[];
      reasons: string[];
    }
  | {
      status: "FAILED";
      calls: ClaimFactsCallRecord[];
      reason: ClaimFactsFailureReason;
      message: string;
    };

type CitedValue<T> = {
  value: T | null;
  confidence: number;
  citation: ClaimFactCitation | null;
};

type ValidationResult =
  | { ok: true; facts: ClaimFacts }
  | { ok: false; issues: string[]; previousText: string };

type AttemptOutcome =
  | {
      ok: true;
      generation: LlmGeneration<ClaimFacts>;
      record: ClaimFactsCallRecord;
    }
  | { ok: false; error: LlmCallError; record: ClaimFactsCallRecord };

function restoreFact<T>(
  fact: CitedValue<T>,
  redactor: SensitiveRedactor,
): CitedValue<T> {
  return {
    value:
      typeof fact.value === "string"
        ? (redactor.restore(fact.value) as T)
        : fact.value,
    confidence: fact.confidence,
    citation:
      fact.citation === null
        ? null
        : {
            ...fact.citation,
            quote: redactor.restore(fact.citation.quote),
          },
  };
}

export function restoreClaimFacts(
  facts: ClaimFacts,
  redactor: SensitiveRedactor,
): ClaimFacts {
  return {
    policyNumber: restoreFact(facts.policyNumber, redactor),
    insuredName: restoreFact(facts.insuredName, redactor),
    nif: restoreFact(facts.nif, redactor),
    plate: restoreFact(facts.plate, redactor),
    eventDate: restoreFact(facts.eventDate, redactor),
    eventPlace: restoreFact(facts.eventPlace, redactor),
    description: restoreFact(facts.description, redactor),
    counterparty: restoreFact(facts.counterparty, redactor),
    injury: restoreFact(facts.injury, redactor),
  };
}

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

function validateGeneration(
  generation: LlmGeneration<ClaimFacts>,
  redactor: SensitiveRedactor,
  pages: CitationPageIndex,
): ValidationResult {
  const facts = restoreClaimFacts(generation.object, redactor);
  const issues = [
    ...claimFactsShapeIssues(facts),
    ...claimFactsCitationIssues(facts, pages),
  ];

  if (issues.length === 0) {
    return { ok: true, facts };
  }

  return {
    ok: false,
    issues: issues.map((issue) => issue.message),
    previousText: redactor.redact(JSON.stringify(generation.object)),
  };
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

function recordSuccess(input: {
  generation: LlmGeneration<ClaimFacts>;
  attempt: number;
  modelChoice: LlmModelChoice;
  prompt: string;
  system: string;
  schemaName: string;
  redactor: SensitiveRedactor;
  now: () => Date;
}): ClaimFactsCallRecord {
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
}): ClaimFactsCallRecord {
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

function successResult(input: {
  generation: LlmGeneration<ClaimFacts>;
  facts: ClaimFacts;
  calls: ClaimFactsCallRecord[];
}): ClaimFactsAttemptResult {
  const needs = claimFactsNeedsHuman(input.facts);

  return {
    status: "SUCCESS",
    facts: input.facts,
    generation: input.generation,
    calls: input.calls,
    needsHuman: needs.needsHuman,
    missingRequiredFields: needs.missingRequiredFields,
    lowConfidenceFields: needs.lowConfidenceFields,
    reasons: needs.reasons,
  };
}

function failedResult(
  calls: ClaimFactsCallRecord[],
  reason: ClaimFactsFailureReason,
): ClaimFactsAttemptResult {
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

export function generateClaimFactsWithLlm(input: {
  system: string;
  prompt: string;
  schemaName: string;
  redactor: SensitiveRedactor;
  pages: CitationPageIndex;
  now: () => Date;
  call: ClaimFactsCall;
}): Effect.Effect<ClaimFactsAttemptResult, never, never> {
  return Effect.gen(function* () {
    const calls: ClaimFactsCallRecord[] = [];
    let attempt = 0;
    let lastIssues: string[] = [];
    let lastPreviousText = "";

    const runAttempt = (
      modelChoice: LlmModelChoice,
      prompt: string,
    ): Effect.Effect<AttemptOutcome, never, never> =>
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
        const validation = validateGeneration(
          retry.generation,
          input.redactor,
          input.pages,
        );

        if (validation.ok) {
          return successResult({
            generation: retry.generation,
            facts: validation.facts,
            calls,
          });
        }

        lastIssues = validation.issues;
        lastPreviousText = validation.previousText;
      }
    } else {
      const validation = validateGeneration(
        primary.generation,
        input.redactor,
        input.pages,
      );

      if (validation.ok) {
        return successResult({
          generation: primary.generation,
          facts: validation.facts,
          calls,
        });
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
        const repairValidation = validateGeneration(
          repair.generation,
          input.redactor,
          input.pages,
        );

        if (repairValidation.ok) {
          return successResult({
            generation: repair.generation,
            facts: repairValidation.facts,
            calls,
          });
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

    const fallbackValidation = validateGeneration(
      fallback.generation,
      input.redactor,
      input.pages,
    );

    if (fallbackValidation.ok) {
      return successResult({
        generation: fallback.generation,
        facts: fallbackValidation.facts,
        calls,
      });
    }

    return failedResult(calls, "INVALID_OUTPUT");
  });
}
