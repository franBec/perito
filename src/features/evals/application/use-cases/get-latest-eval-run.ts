import { Effect } from "effect";

import {
  CLAIM_FACTS_PROMPT_VERSION,
  COVERAGE_PROMPT_VERSION,
  POLICY_CLAUSES_PROMPT_VERSION,
} from "@/features/claims";
import type { AppError } from "@/lib/errors";

import { EVAL_DATASET_VERSION } from "../../domain/dataset";
import {
  evalCaseCategoryLabel,
  evalCaseStatusLabel,
  evalRunModeLabel,
  evalRunStatusLabel,
} from "../../domain/eval";
import type { EvalRunView } from "../dto";
import { EvalRepository } from "../ports/eval-repository";

export const CURRENT_PROMPT_VERSIONS: Record<string, string> = {
  claimFacts: CLAIM_FACTS_PROMPT_VERSION,
  policyClauses: POLICY_CLAUSES_PROMPT_VERSION,
  coverage: COVERAGE_PROMPT_VERSION,
};

export const getLatestEvalRun = Effect.fn("getLatestEvalRun")(
  function* (): Effect.fn.Return<EvalRunView | null, AppError, EvalRepository> {
    const repository = yield* EvalRepository;
    const run = yield* repository.findLatestRun();

    if (run === null) {
      return null;
    }

    const stalePrompts = Object.entries(CURRENT_PROMPT_VERSIONS)
      .filter(([key, version]) => run.promptVersions[key] !== version)
      .map(([key]) => key);

    return {
      id: run.id,
      status: run.status,
      statusLabel: evalRunStatusLabel(run.status),
      mode: run.mode,
      modeLabel: evalRunModeLabel(run.mode),
      datasetVersion: run.datasetVersion,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      durationMs: run.durationMs,
      caseCount: run.caseCount,
      passedCount: run.passedCount,
      failedCount: run.failedCount,
      metrics: run.metrics,
      promptVersions: run.promptVersions,
      models: run.models,
      error: run.error,
      stale: {
        dataset: run.datasetVersion !== EVAL_DATASET_VERSION,
        prompts: stalePrompts,
      },
      cases: run.cases.map((evalCase) => ({
        id: evalCase.id,
        caseKey: evalCase.caseKey,
        position: evalCase.position,
        category: evalCase.category,
        categoryLabel: evalCaseCategoryLabel(evalCase.category),
        status: evalCase.status,
        statusLabel: evalCaseStatusLabel(evalCase.status),
        claimId: evalCase.claimId,
        expectedState: evalCase.expectedState,
        terminalState: evalCase.terminalState,
        failureReasons: evalCase.failureReasons,
        metrics: evalCase.metrics,
        latencyMs: evalCase.latencyMs,
        costUsdMicros: evalCase.costUsdMicros,
        startedAt: evalCase.startedAt,
        finishedAt: evalCase.finishedAt,
        assertions: evalCase.results.map((result) => ({
          key: result.assertion,
          kind: result.kind,
          expected: result.expected,
          actual: result.actual,
          passed: result.passed,
          detail: result.detail,
        })),
      })),
    };
  },
);
