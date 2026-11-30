import type {
  EvalCaseCategory,
  EvalCaseMetrics,
  EvalCaseStatus,
  EvalMetrics,
  EvalResultKind,
  EvalRunMode,
  EvalRunStatus,
} from "../domain/eval";

export type EvalAssertionView = {
  key: string;
  kind: EvalResultKind;
  expected: string | null;
  actual: string | null;
  passed: boolean;
  detail: string | null;
};

export type EvalCaseView = {
  id: string;
  caseKey: string;
  position: number;
  category: EvalCaseCategory;
  categoryLabel: string;
  status: EvalCaseStatus;
  statusLabel: string;
  claimId: string | null;
  expectedState: string;
  terminalState: string | null;
  failureReasons: string[];
  metrics: EvalCaseMetrics | null;
  latencyMs: number | null;
  costUsdMicros: number;
  startedAt: Date;
  finishedAt: Date | null;
  assertions: EvalAssertionView[];
};

export type EvalRunStale = {
  dataset: boolean;
  prompts: string[];
};

export type EvalRunView = {
  id: string;
  status: EvalRunStatus;
  statusLabel: string;
  mode: EvalRunMode;
  modeLabel: string;
  datasetVersion: string;
  startedAt: Date;
  finishedAt: Date | null;
  durationMs: number | null;
  caseCount: number;
  passedCount: number;
  failedCount: number;
  metrics: EvalMetrics | null;
  promptVersions: Record<string, string>;
  models: Record<string, string>;
  error: string | null;
  stale: EvalRunStale;
  cases: EvalCaseView[];
};
