import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import { Llm } from "@/features/llm";
import {
  NotFoundError,
  PolicyClausesExtractionError,
  type AppError,
} from "@/lib/errors";

import { buildCitationPageIndex } from "../../domain/citation";
import {
  policyClausesSchema,
  selectPolicyDocument,
} from "../../domain/policy-clauses";
import { generatePolicyClausesWithLlm } from "../policy-clause-generation";
import {
  POLICY_CLAUSES_PROMPT_VERSION,
  buildPolicyClausesPrompt,
} from "../policy-clauses-prompt";
import { aggregateCallTotals } from "../agent-trace-records";
import { PolicyClausesRepository } from "../ports/policy-clauses-repository";

const STEP_NAME = "extract-policy-clauses";
const SCHEMA_NAME = "policy_clauses";
const SCHEMA_DESCRIPTION =
  "Coverage-relevant policy clauses, each with an exact quote and a page citation.";

export type ExtractPolicyClausesResult =
  | { status: "COMPLETED"; clauseCount: number }
  | {
      status: "SKIPPED";
      reason:
        | "NOT_MATCHED"
        | "ALREADY_EXTRACTED"
        | "NO_POLICY_DOCUMENT"
        | "NO_POLICY_TEXT";
    }
  | { status: "FAILED"; reason: string; message: string };

export const extractPolicyClauses = Effect.fn("extractPolicyClauses")(
  function* (input: {
    claimId: string;
    now: () => Date;
    keySuffix?: string;
  }): Effect.fn.Return<
    ExtractPolicyClausesResult,
    AppError,
    PolicyClausesRepository | Llm
  > {
    const repository = yield* PolicyClausesRepository;
    const llm = yield* Llm;

    const loaded = yield* repository.loadForClauses(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (loaded.claim.policyId === null || loaded.policy === null) {
      return { status: "SKIPPED", reason: "NOT_MATCHED" } as const;
    }

    if (
      loaded.existingRun !== null &&
      (loaded.existingRun.status === "COMPLETED" ||
        loaded.existingRun.status === "ESCALATED") &&
      loaded.existingClauseCount > 0
    ) {
      return { status: "SKIPPED", reason: "ALREADY_EXTRACTED" } as const;
    }

    const followUpJobs = [
      {
        id: randomUUID(),
        step: "assess-coverage" as const,
        payload: { claimId: input.claimId },
        idempotencyKey: `assess-coverage:${input.claimId}:clauses${input.keySuffix ?? ""}`,
      },
    ];

    const policyDocument = selectPolicyDocument(
      loaded.documents,
      loaded.policy.policyNumber,
    );

    if (policyDocument === null) {
      yield* repository.recordSkip({
        claimId: input.claimId,
        reason: "NO_POLICY_DOCUMENT",
        now: input.now(),
        followUpJobs,
      });

      return { status: "SKIPPED", reason: "NO_POLICY_DOCUMENT" } as const;
    }

    if (policyDocument.pages.length === 0) {
      yield* repository.recordSkip({
        claimId: input.claimId,
        reason: "NO_POLICY_TEXT",
        now: input.now(),
        followUpJobs,
      });

      return { status: "SKIPPED", reason: "NO_POLICY_TEXT" } as const;
    }

    const startedAt = input.now();
    const runId = randomUUID();
    const stepId = randomUUID();
    const promptVersion = POLICY_CLAUSES_PROMPT_VERSION;
    const policyDocumentId = policyDocument.id;

    const built = buildPolicyClausesPrompt({
      insurer: loaded.policy.insurer,
      policyNumber: loaded.policy.policyNumber,
      document: policyDocument,
      sensitive: loaded.sensitive,
    });

    const attempt = yield* generatePolicyClausesWithLlm({
      system: built.system,
      prompt: built.prompt,
      schemaName: SCHEMA_NAME,
      redactor: built.redactor,
      pages: buildCitationPageIndex([policyDocument]),
      policyDocumentId,
      now: input.now,
      call: ({ model, prompt }) =>
        llm.generateObject({
          schema: policyClausesSchema,
          schemaName: SCHEMA_NAME,
          schemaDescription: SCHEMA_DESCRIPTION,
          system: built.system,
          prompt,
          model,
          metadata: built.metadata,
        }),
    });

    if (attempt.status === "FAILED") {
      const finishedAt = input.now();
      const totals = aggregateCallTotals(attempt.calls);
      const model = attempt.calls.at(-1)?.model ?? "none";

      yield* repository.saveClausesFailure({
        claimId: input.claimId,
        now: finishedAt,
        run: {
          id: runId,
          kind: "POLICY_CLAUSES",
          status: "FAILED",
          model,
          promptVersion,
          startedAt,
          finishedAt,
          inputTokens: totals.inputTokens,
          outputTokens: totals.outputTokens,
          costUsdMicros: totals.costUsdMicros,
          latencyMs: totals.latencyMs,
          error: attempt.message,
        },
        step: {
          id: stepId,
          name: STEP_NAME,
          status: "FAILED",
          input: {
            claimId: input.claimId,
            documentId: policyDocumentId,
            pageCount: policyDocument.pages.length,
            promptVersion,
          },
          output: null,
          error: attempt.message,
          latencyMs: totals.latencyMs,
          createdAt: finishedAt,
        },
        calls: attempt.calls,
        followUpJobs,
        event: {
          id: randomUUID(),
          type: "POLICY_CLAUSES_FAILED",
          payload: {
            runId,
            model,
            promptVersion,
            reason: attempt.reason,
            attempts: attempt.calls.length,
          },
          createdAt: finishedAt,
        },
      });

      return yield* Effect.fail(
        new PolicyClausesExtractionError({
          message: attempt.message,
          reason: attempt.reason,
        }),
      );
    }

    const finishedAt = input.now();
    const totals = aggregateCallTotals(attempt.calls);
    const model = attempt.generation.modelId;
    const clauseRefs = attempt.clauses.map((clause) => clause.clauseRef);

    const saved = yield* repository.saveClauses({
      claimId: input.claimId,
      policyId: loaded.policy.id,
      documentId: policyDocumentId,
      now: finishedAt,
      clauses: attempt.clauses.map((clause) => ({
        clauseRef: clause.clauseRef,
        title: clause.title,
        coverageTopic: clause.coverageTopic,
        pageNumber: clause.pageNumber,
        quote: clause.quote,
        confidence: clause.confidence,
      })),
      run: {
        id: runId,
        kind: "POLICY_CLAUSES",
        status: "COMPLETED",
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
          documentId: policyDocumentId,
          pageCount: policyDocument.pages.length,
          promptVersion,
        },
        output: {
          clauseCount: attempt.clauses.length,
          clauseRefs,
          attempts: attempt.calls.length,
          winningModel: model,
        },
        error: null,
        latencyMs: totals.latencyMs,
        createdAt: finishedAt,
      },
      calls: attempt.calls,
      followUpJobs,
      event: {
        id: randomUUID(),
        type: "POLICY_CLAUSES_EXTRACTED",
        payload: {
          runId,
          model,
          promptVersion,
          documentId: policyDocumentId,
          clauseCount: attempt.clauses.length,
          clauseRefs,
        },
        createdAt: finishedAt,
      },
    });

    if (!saved.applied) {
      return {
        status: "SKIPPED",
        reason:
          saved.reason === "POLICY_CHANGED"
            ? "NOT_MATCHED"
            : "ALREADY_EXTRACTED",
      } as const;
    }

    return {
      status: "COMPLETED",
      clauseCount: saved.clauseCount,
    } as const;
  },
);
