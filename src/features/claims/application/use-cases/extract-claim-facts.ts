import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import { Llm } from "@/features/llm";
import {
  ClaimFactsExtractionError,
  NotFoundError,
  type AppError,
} from "@/lib/errors";

import {
  buildCitationPageIndex,
  claimFactExtractionRows,
  claimFactsNeedsHuman,
  claimFactsSchema,
} from "../../domain/claim-facts";
import { generateClaimFactsWithLlm } from "../claim-facts-generation";
import {
  buildClaimFactsPrompt,
  CLAIM_FACTS_PROMPT_VERSION,
} from "../claim-facts-prompt";
import type { ClaimFactsCallRecord } from "../claim-facts-trace";
import { ClaimFactsRepository } from "../ports/claim-facts-repository";

const STEP_NAME = "extract-claim-facts";
const SCHEMA_NAME = "claim_facts";
const SCHEMA_DESCRIPTION =
  "Claim facts extracted from document pages, with a citation for each value.";

export type ClaimFactsResult =
  | { status: "COMPLETED"; runId: string; state: "TRIAGED" }
  | {
      status: "ESCALATED";
      runId: string;
      state: "NEEDS_HUMAN";
      reasons: string[];
    }
  | { status: "SKIPPED"; reason: "ALREADY_EXTRACTED" };

function aggregateCalls(calls: ClaimFactsCallRecord[]): {
  inputTokens: number;
  outputTokens: number;
  costUsdMicros: number | null;
  latencyMs: number;
} {
  const knownCosts = calls
    .map((call) => call.costUsdMicros)
    .filter((cost): cost is number => cost !== null);

  return {
    inputTokens: calls.reduce((total, call) => total + call.inputTokens, 0),
    outputTokens: calls.reduce((total, call) => total + call.outputTokens, 0),
    costUsdMicros:
      knownCosts.length === 0
        ? null
        : knownCosts.reduce((total, cost) => total + cost, 0),
    latencyMs: calls.reduce((total, call) => total + call.latencyMs, 0),
  };
}

export function extractClaimFacts(input: {
  claimId: string;
  now: () => Date;
}): Effect.Effect<
  ClaimFactsResult,
  AppError,
  ClaimFactsRepository | Llm
> {
  return Effect.gen(function* () {
    const repository = yield* ClaimFactsRepository;
    const llm = yield* Llm;

    const loaded = yield* repository.loadForExtraction(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (
      loaded.existingRun !== null &&
      (loaded.existingRun.status === "COMPLETED" ||
        loaded.existingRun.status === "ESCALATED") &&
      loaded.existingFactCount > 0
    ) {
      return { status: "SKIPPED", reason: "ALREADY_EXTRACTED" } as const;
    }

    const startedAt = input.now();
    const runId = randomUUID();
    const stepId = randomUUID();
    const promptVersion = CLAIM_FACTS_PROMPT_VERSION;
    const documentIds = loaded.documents.map((document) => document.id);
    const pageCount = loaded.documents.reduce(
      (total, document) => total + document.pages.length,
      0,
    );

    const saveFailure = (args: {
      reason: ClaimFactsExtractionError["reason"];
      message: string;
      calls: ClaimFactsCallRecord[];
    }): Effect.Effect<never, AppError, never> =>
      Effect.gen(function* () {
        const finishedAt = input.now();
        const totals = aggregateCalls(args.calls);
        const model = args.calls.at(-1)?.model ?? "none";

        yield* repository.saveExtraction({
          claimId: input.claimId,
          targetState: "NEEDS_HUMAN",
          now: finishedAt,
          run: {
            id: runId,
            status: "FAILED",
            model,
            promptVersion,
            startedAt,
            finishedAt,
            inputTokens: totals.inputTokens,
            outputTokens: totals.outputTokens,
            costUsdMicros: totals.costUsdMicros,
            latencyMs: totals.latencyMs,
            error: args.message,
          },
          step: {
            id: stepId,
            name: STEP_NAME,
            status: "FAILED",
            input: {
              claimId: input.claimId,
              documentIds,
              pageCount,
              promptVersion,
            },
            output: null,
            error: args.message,
            latencyMs: totals.latencyMs,
            createdAt: finishedAt,
          },
          calls: args.calls,
          facts: [],
          event: {
            id: randomUUID(),
            type: "CLAIM_FACTS_FAILED",
            payload: {
              runId,
              model,
              promptVersion,
              reason: args.reason,
              attempts: args.calls.length,
            },
            createdAt: finishedAt,
          },
        });

        return yield* Effect.fail(
          new ClaimFactsExtractionError({
            message: args.message,
            reason: args.reason,
          }),
        );
      });

    if (loaded.documents.length === 0) {
      return yield* saveFailure({
        reason: "NO_DOCUMENTS",
        message: "No ready PDF pages were found for the claim.",
        calls: [],
      });
    }

    const built = buildClaimFactsPrompt({
      claimType: loaded.claim.claimType,
      documents: loaded.documents,
      sensitive: loaded.sensitive,
    });

    const attempt = yield* generateClaimFactsWithLlm({
      system: built.system,
      prompt: built.prompt,
      schemaName: SCHEMA_NAME,
      redactor: built.redactor,
      pages: buildCitationPageIndex(loaded.documents),
      now: input.now,
      call: ({ model, prompt }) =>
        llm.generateObject({
          schema: claimFactsSchema,
          schemaName: SCHEMA_NAME,
          schemaDescription: SCHEMA_DESCRIPTION,
          system: built.system,
          prompt,
          model,
          metadata: built.metadata,
        }),
    });

    if (attempt.status === "FAILED") {
      return yield* saveFailure({
        reason: attempt.reason,
        message: attempt.message,
        calls: attempt.calls,
      });
    }

    const finishedAt = input.now();
    const totals = aggregateCalls(attempt.calls);
    const model = attempt.generation.modelId;
    const needs = claimFactsNeedsHuman(attempt.facts);
    const targetState = needs.needsHuman ? "NEEDS_HUMAN" : "TRIAGED";
    const runStatus = needs.needsHuman ? "ESCALATED" : "COMPLETED";
    const rows = claimFactExtractionRows(attempt.facts);
    const filledFieldNames = rows
      .filter((row) => row.value !== null)
      .map((row) => row.field);

    yield* repository.saveExtraction({
      claimId: input.claimId,
      targetState,
      now: finishedAt,
      run: {
        id: runId,
        status: runStatus,
        model,
        promptVersion,
        startedAt,
        finishedAt,
        inputTokens: totals.inputTokens,
        outputTokens: totals.outputTokens,
        costUsdMicros: totals.costUsdMicros,
        latencyMs: totals.latencyMs,
        error: null,
      },
      step: {
        id: stepId,
        name: STEP_NAME,
        status: "COMPLETED",
        input: {
          claimId: input.claimId,
          documentIds,
          pageCount,
          promptVersion,
        },
        output: {
          fieldCount: rows.length,
          filledFields: filledFieldNames,
          missingRequiredFields: needs.missingRequiredFields,
          lowConfidenceFields: needs.lowConfidenceFields,
          needsHuman: needs.needsHuman,
          attempts: attempt.calls.length,
          winningModel: attempt.generation.modelId,
        },
        error: null,
        latencyMs: totals.latencyMs,
        createdAt: finishedAt,
      },
      calls: attempt.calls,
      facts: rows,
      event: {
        id: randomUUID(),
        type: "CLAIM_FACTS_EXTRACTED",
        payload: {
          runId,
          model,
          promptVersion,
          fieldCount: rows.length,
          filledFields: filledFieldNames,
          missingRequiredFields: needs.missingRequiredFields,
          lowConfidenceFields: needs.lowConfidenceFields,
          needsHuman: needs.needsHuman,
        },
        createdAt: finishedAt,
      },
    });

    if (needs.needsHuman) {
      return {
        status: "ESCALATED",
        runId,
        state: "NEEDS_HUMAN",
        reasons: needs.reasons,
      } as const;
    }

    return {
      status: "COMPLETED",
      runId,
      state: "TRIAGED",
    } as const;
  });
}
