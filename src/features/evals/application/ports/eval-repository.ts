import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type {
  EvalAssertion,
  EvalCaseCategory,
  EvalCaseMetrics,
  EvalCaseStatus,
  EvalMetrics,
  EvalResultKind,
  EvalRunMode,
  EvalRunStatus,
} from "../../domain/eval";
import type { EvalSnapshot } from "../../domain/scoring";

export type EvalClientRecord = {
  id: string;
  name: string;
  email: string;
  phone: string;
  nif: string;
};

export type EvalPolicyRecord = {
  id: string;
  clientId: string;
  insurer: string;
  policyNumber: string;
  plate: string;
  franquiaCents: number;
  startsOn: string;
  endsOn: string;
};

export type EvalRunStartInput = {
  id: string;
  mode: EvalRunMode;
  datasetVersion: string;
  caseCount: number;
  startedAt: Date;
  promptVersions: Record<string, string>;
  models: Record<string, string>;
};

export type EvalCaseStartInput = {
  id: string;
  runId: string;
  caseKey: string;
  position: number;
  category: EvalCaseCategory;
  expectedState: string;
  startedAt: Date;
};

export type EvalCaseFinishInput = {
  caseId: string;
  runId: string;
  status: Extract<EvalCaseStatus, "PASSED" | "FAILED" | "ERROR">;
  terminalState: string | null;
  failureReasons: string[];
  metrics: EvalCaseMetrics | null;
  latencyMs: number;
  costUsdMicros: number;
  finishedAt: Date;
  assertions: EvalAssertion[];
};

export type EvalRunFinishInput = {
  runId: string;
  status: Extract<EvalRunStatus, "COMPLETED" | "FAILED">;
  passedCount: number;
  failedCount: number;
  metrics: EvalMetrics | null;
  durationMs: number;
  finishedAt: Date;
  error: string | null;
};

export type EvalJobState = {
  pending: number;
  running: number;
  dead: number;
  nextRunAfter: Date | null;
};

export type EvalResultRecord = {
  id: string;
  assertion: string;
  kind: EvalResultKind;
  expected: string | null;
  actual: string | null;
  passed: boolean;
  detail: string | null;
  position: number;
};

export type EvalCaseRecord = {
  id: string;
  caseKey: string;
  position: number;
  category: EvalCaseCategory;
  status: EvalCaseStatus;
  claimId: string | null;
  expectedState: string;
  terminalState: string | null;
  failureReasons: string[];
  metrics: EvalCaseMetrics | null;
  latencyMs: number | null;
  costUsdMicros: number;
  startedAt: Date;
  finishedAt: Date | null;
  results: EvalResultRecord[];
};

export type EvalRunRecord = {
  id: string;
  status: EvalRunStatus;
  mode: EvalRunMode;
  datasetVersion: string;
  caseCount: number;
  passedCount: number;
  failedCount: number;
  startedAt: Date;
  finishedAt: Date | null;
  durationMs: number | null;
  promptVersions: Record<string, string>;
  models: Record<string, string>;
  metrics: EvalMetrics | null;
  error: string | null;
  cases: EvalCaseRecord[];
};

export interface EvalRepositoryShape {
  markInterruptedRunsFailed(input: {
    now: Date;
    olderThanMs: number;
  }): Effect.Effect<void, AppError>;
  cleanupClaimsBefore(input: {
    before: Date;
  }): Effect.Effect<string[], AppError>;
  pruneRuns(input: { keep: number }): Effect.Effect<void, AppError>;
  ensureDataset(input: {
    clients: EvalClientRecord[];
    policies: EvalPolicyRecord[];
  }): Effect.Effect<void, AppError>;
  startRun(input: EvalRunStartInput): Effect.Effect<void, AppError>;
  startCase(input: EvalCaseStartInput): Effect.Effect<void, AppError>;
  attachClaim(input: {
    caseId: string;
    claimId: string;
  }): Effect.Effect<void, AppError>;
  finishCase(input: EvalCaseFinishInput): Effect.Effect<void, AppError>;
  finishRun(input: EvalRunFinishInput): Effect.Effect<void, AppError>;
  findJobState(claimId: string): Effect.Effect<EvalJobState, AppError>;
  loadSnapshot(claimId: string): Effect.Effect<EvalSnapshot | null, AppError>;
  findLatestRun(): Effect.Effect<EvalRunRecord | null, AppError>;
}

export class EvalRepository extends Context.Service<
  EvalRepository,
  EvalRepositoryShape
>()("EvalRepository") {}
