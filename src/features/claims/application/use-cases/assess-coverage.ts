import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import { Llm } from "@/features/llm";
import {
  CoverageAssessmentError,
  NotFoundError,
  type AppError,
} from "@/lib/errors";

import {
  coverageAssessmentClauseRows,
  coverageAssessmentSchema,
  detectPromptInjection,
  evaluateCoverageRules,
  evaluateCoverageVerdict,
  type EscalationReason,
} from "../../domain/coverage";
import { aggregateCallTotals } from "../agent-trace-records";
import { generateCoverageWithLlm } from "../coverage-generation";
import {
  COVERAGE_PROMPT_VERSION,
  buildCoveragePrompt,
} from "../coverage-prompt";
import { CoverageRepository } from "../ports/coverage-repository";

const STEP_NAME = "assess-coverage";
const SCHEMA_NAME = "coverage_assessment";
const SCHEMA_DESCRIPTION =
  "A coverage pre-check for advisor review, with stored policy clause citations.";

const PAST_COVERAGE_STATES = [
  "COVERAGE_CHECKED",
  "FORM_FILLED",
  "AWAITING_APPROVAL",
  "SUBMITTED",
  "CLOSED",
] as const;

export type AssessCoverageResult =
  | {
      status: "COMPLETED";
      state: "COVERAGE_CHECKED";
      assessmentId: string;
      verdict: "COVERED";
    }
  | {
      status: "ESCALATED";
      state: "NEEDS_HUMAN";
      reason: EscalationReason;
      assessmentId: string | null;
    }
  | {
      status: "SKIPPED";
      reason:
        | "NOT_READY"
        | "ALREADY_ASSESSED"
        | "ALREADY_PAST_COVERAGE"
        | "NO_CLAUSES";
    };

function factValue(
  facts: ReadonlyArray<{ field: string; value: string | null }>,
  field: string,
): string | null {
  return facts.find((fact) => fact.field === field)?.value ?? null;
}

export const assessCoverage = Effect.fn("assessCoverage")(
  function* (input: {
    claimId: string;
    now: () => Date;
  }): Effect.fn.Return<
    AssessCoverageResult,
    AppError,
    CoverageRepository | Llm
  > {
    const repository = yield* CoverageRepository;
    const llm = yield* Llm;

    const loaded = yield* repository.loadForCoverage(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (
      (PAST_COVERAGE_STATES as readonly string[]).includes(loaded.claim.state)
    ) {
      return { status: "SKIPPED", reason: "ALREADY_PAST_COVERAGE" } as const;
    }

    if (loaded.claim.state !== "READY") {
      return { status: "SKIPPED", reason: "NOT_READY" } as const;
    }

    if (
      loaded.existingAssessment !== null ||
      (loaded.existingRun !== null &&
        (loaded.existingRun.status === "COMPLETED" ||
          loaded.existingRun.status === "ESCALATED"))
    ) {
      return { status: "SKIPPED", reason: "ALREADY_ASSESSED" } as const;
    }

    const startedAt = input.now();
    const runId = randomUUID();
    const stepId = randomUUID();
    const promptVersion = COVERAGE_PROMPT_VERSION;
    const injury = factValue(loaded.facts, "injury");
    const description = factValue(loaded.facts, "description");
    const injection = detectPromptInjection({
      claimSummary: loaded.claim.summary,
      description,
      clauseTitles: loaded.clauses.map((clause) => ({
        clauseRef: clause.clauseRef,
        title: clause.title,
      })),
      clauseQuotes: loaded.clauses.map((clause) => ({
        clauseRef: clause.clauseRef,
        quote: clause.quote,
      })),
      historySummaries: loaded.history.map((claim) => ({
        claimId: claim.id,
        summary: claim.summary,
      })),
    });
    const rule = evaluateCoverageRules({
      claimType: loaded.claim.claimType,
      policyMatched: loaded.claim.policyId !== null && loaded.policy !== null,
      injury,
      clauseStatus: loaded.clauseStatus,
      injection,
    });

    if (rule.kind === "SKIP") {
      return { status: "SKIPPED", reason: "NO_CLAUSES" } as const;
    }

    if (rule.kind === "ESCALATE") {
      const now = input.now();
      const saveResult = yield* repository.saveCoverageOutcome({
        claimId: input.claimId,
        targetState: "NEEDS_HUMAN",
        now,
        run: {
          id: runId,
          kind: "COVERAGE",
          status: "ESCALATED",
          model: "none",
          promptVersion,
          startedAt,
          finishedAt: now,
          inputTokens: 0,
          outputTokens: 0,
          costUsdMicros: 0,
          latencyMs: 0,
          error: null,
        },
        step: {
          id: stepId,
          name: STEP_NAME,
          status: "COMPLETED",
          input: {
            claimId: input.claimId,
            clauseCount: loaded.clauses.length,
            clauseRefs: loaded.clauses.map((clause) => clause.clauseRef),
            promptVersion,
          },
          output: {
            escalationReason: rule.reason,
            detail: rule.detail,
            pattern: rule.pattern ?? null,
          },
          error: null,
          latencyMs: 0,
          createdAt: now,
        },
        calls: [],
        assessment: null,
        escalation: {
          id: randomUUID(),
          reason: rule.reason,
          detail: rule.detail,
          status: "OPEN",
          assignedTo: null,
          createdAt: now,
        },
        followUpJobs: [],
        event: {
          id: randomUUID(),
          type: "COVERAGE_ESCALATED",
          payload: {
            runId,
            reason: rule.reason,
            detail: rule.detail,
            promptVersion,
            clauseCount: loaded.clauses.length,
          },
          createdAt: now,
        },
      });

      if (!saveResult.applied) {
        return { status: "SKIPPED", reason: saveResult.reason } as const;
      }

      return {
        status: "ESCALATED",
        state: "NEEDS_HUMAN",
        reason: rule.reason,
        assessmentId: null,
      } as const;
    }

    const policy = loaded.policy;

    if (policy === null) {
      return yield* Effect.fail(
        new CoverageAssessmentError({
          message: "The claim has no matched policy.",
          reason: "INVALID_OUTPUT",
        }),
      );
    }

    const built = buildCoveragePrompt({
      claim: {
        claimType: loaded.claim.claimType,
        summary: loaded.claim.summary,
        description,
        eventDate: factValue(loaded.facts, "eventDate"),
        eventPlace: factValue(loaded.facts, "eventPlace"),
        counterparty: factValue(loaded.facts, "counterparty"),
        injury,
      },
      policy,
      clauses: loaded.clauses,
      clauseStatus: loaded.clauseStatus,
      history: loaded.history,
      sensitive: loaded.sensitive,
    });

    const attempt = yield* generateCoverageWithLlm({
      system: built.system,
      prompt: built.prompt,
      schemaName: SCHEMA_NAME,
      redactor: built.redactor,
      clauses: loaded.clauses,
      now: input.now,
      call: ({ model, prompt }) =>
        llm.generateObject({
          schema: coverageAssessmentSchema,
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
      const detail = "The coverage model did not return a usable assessment.";

      yield* repository.saveCoverageOutcome({
        claimId: input.claimId,
        targetState: "NEEDS_HUMAN",
        now: finishedAt,
        run: {
          id: runId,
          kind: "COVERAGE",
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
            clauseCount: loaded.clauses.length,
            clauseRefs: loaded.clauses.map((clause) => clause.clauseRef),
            promptVersion,
          },
          output: null,
          error: attempt.message,
          latencyMs: totals.latencyMs,
          createdAt: finishedAt,
        },
        calls: attempt.calls,
        assessment: null,
        escalation: {
          id: randomUUID(),
          reason: "COVERAGE_MODEL_FAILED",
          detail,
          status: "OPEN",
          assignedTo: null,
          createdAt: finishedAt,
        },
        followUpJobs: [],
        event: {
          id: randomUUID(),
          type: "COVERAGE_FAILED",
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
        new CoverageAssessmentError({
          message: attempt.message,
          reason: attempt.reason,
        }),
      );
    }

    const finishedAt = input.now();
    const totals = aggregateCallTotals(attempt.calls);
    const model = attempt.generation.modelId;
    const assessment = attempt.assessment;
    const verdictRule = evaluateCoverageVerdict({
      verdict: assessment.verdict,
      confidence: assessment.confidence,
      matchedExclusions: assessment.matchedExclusions,
    });
    const assessmentId = randomUUID();
    const rows = coverageAssessmentClauseRows(assessment, loaded.clauses);
    const targetState =
      verdictRule.kind === "PROCEED" ? "COVERAGE_CHECKED" : "NEEDS_HUMAN";
    const runStatus =
      verdictRule.kind === "PROCEED" ? "COMPLETED" : "ESCALATED";

    const saved = yield* repository.saveCoverageOutcome({
      claimId: input.claimId,
      targetState,
      now: finishedAt,
      run: {
        id: runId,
        kind: "COVERAGE",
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
          clauseCount: loaded.clauses.length,
          clauseRefs: loaded.clauses.map((clause) => clause.clauseRef),
          promptVersion,
        },
        output: {
          verdict: assessment.verdict,
          confidence: assessment.confidence,
          citedClauseRefs: assessment.citedClauseRefs,
          matchedExclusions: assessment.matchedExclusions,
          escalationReason:
            verdictRule.kind === "ESCALATE" ? verdictRule.reason : null,
          attempts: attempt.calls.length,
          winningModel: model,
        },
        error: null,
        latencyMs: totals.latencyMs,
        createdAt: finishedAt,
      },
      calls: attempt.calls,
      assessment: {
        id: assessmentId,
        policyId: policy.id,
        verdict: assessment.verdict,
        summary: assessment.summary,
        confidence: assessment.confidence,
        notificationDeadline: assessment.notificationDeadline,
        rows,
      },
      escalation:
        verdictRule.kind === "ESCALATE"
          ? {
              id: randomUUID(),
              reason: verdictRule.reason,
              detail: verdictRule.detail,
              status: "OPEN",
              assignedTo: null,
              createdAt: finishedAt,
            }
          : null,
      followUpJobs:
        verdictRule.kind === "PROCEED"
          ? [
              {
                id: randomUUID(),
                step: "fill-claim-form" as const,
                payload: { claimId: input.claimId },
                idempotencyKey: `fill-claim-form:${input.claimId}`,
              },
            ]
          : [],
      event: {
        id: randomUUID(),
        type:
          verdictRule.kind === "PROCEED"
            ? "COVERAGE_ASSESSED"
            : "COVERAGE_ESCALATED",
        payload: {
          runId,
          assessmentId,
          verdict: assessment.verdict,
          confidence: assessment.confidence,
          citedClauseRefs: assessment.citedClauseRefs,
          matchedExclusions: assessment.matchedExclusions,
          reason:
            verdictRule.kind === "ESCALATE" ? verdictRule.reason : null,
          promptVersion,
          attempts: attempt.calls.length,
          winningModel: model,
        },
        createdAt: finishedAt,
      },
    });

    if (!saved.applied) {
      return { status: "SKIPPED", reason: saved.reason } as const;
    }

    if (verdictRule.kind === "ESCALATE") {
      return {
        status: "ESCALATED",
        state: "NEEDS_HUMAN",
        reason: verdictRule.reason,
        assessmentId,
      } as const;
    }

    return {
      status: "COMPLETED",
      state: "COVERAGE_CHECKED",
      assessmentId,
      verdict: "COVERED",
    } as const;
  },
);
