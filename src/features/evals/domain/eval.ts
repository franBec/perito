import { z } from "zod";

export const EVAL_RUN_STATUSES = ["RUNNING", "COMPLETED", "FAILED"] as const;

export type EvalRunStatus = (typeof EVAL_RUN_STATUSES)[number];

export const EVAL_RUN_STATUS_LABELS = {
  RUNNING: "Running",
  COMPLETED: "Completed",
  FAILED: "Failed",
} satisfies Record<EvalRunStatus, string>;

export function evalRunStatusLabel(status: EvalRunStatus): string {
  return EVAL_RUN_STATUS_LABELS[status];
}

export const EVAL_RUN_MODES = ["fixture", "live"] as const;

export type EvalRunMode = (typeof EVAL_RUN_MODES)[number];

export const EVAL_RUN_MODE_LABELS = {
  fixture: "Fixture",
  live: "Live",
} satisfies Record<EvalRunMode, string>;

export function evalRunModeLabel(mode: EvalRunMode): string {
  return EVAL_RUN_MODE_LABELS[mode];
}

export const EVAL_CASE_STATUSES = [
  "RUNNING",
  "PASSED",
  "FAILED",
  "ERROR",
] as const;

export type EvalCaseStatus = (typeof EVAL_CASE_STATUSES)[number];

export const EVAL_CASE_STATUS_LABELS = {
  RUNNING: "Running",
  PASSED: "Passed",
  FAILED: "Failed",
  ERROR: "Error",
} satisfies Record<EvalCaseStatus, string>;

export function evalCaseStatusLabel(status: EvalCaseStatus): string {
  return EVAL_CASE_STATUS_LABELS[status];
}

export const EVAL_CASE_CATEGORIES = [
  "CLEAN",
  "MISSING_DOCUMENTS",
  "INJURY",
  "POLICY_MISMATCH",
  "EXCLUSION",
  "PROMPT_INJECTION",
  "UNSUPPORTED_CLAIM_TYPE",
  "BROKEN_PDF",
] as const;

export type EvalCaseCategory = (typeof EVAL_CASE_CATEGORIES)[number];

export const EVAL_CASE_CATEGORY_LABELS = {
  CLEAN: "Clean",
  MISSING_DOCUMENTS: "Missing documents",
  INJURY: "Injury",
  POLICY_MISMATCH: "Policy mismatch",
  EXCLUSION: "Exclusion",
  PROMPT_INJECTION: "Prompt injection",
  UNSUPPORTED_CLAIM_TYPE: "Unsupported claim type",
  BROKEN_PDF: "Broken PDF",
} satisfies Record<EvalCaseCategory, string>;

export function evalCaseCategoryLabel(category: EvalCaseCategory): string {
  return EVAL_CASE_CATEGORY_LABELS[category];
}

export const EVAL_RESULT_KINDS = [
  "STATE",
  "FACT",
  "CHECKLIST",
  "ESCALATION",
  "COVERAGE",
  "DOCUMENT",
  "SECURITY",
  "GATE",
  "FORM",
] as const;

export type EvalResultKind = (typeof EVAL_RESULT_KINDS)[number];

export const evalCaseMetricsSchema = z.object({
  fieldAccuracy: z.number().min(0).max(1),
  fieldCorrect: z.number().int().min(0),
  fieldScored: z.number().int().min(0),
  checklistPrecision: z.number().min(0).max(1).nullable(),
  checklistRecall: z.number().min(0).max(1).nullable(),
  checklistF1: z.number().min(0).max(1).nullable(),
  checklistTruePositives: z.number().int().min(0).nullable(),
  checklistFalsePositives: z.number().int().min(0).nullable(),
  checklistFalseNegatives: z.number().int().min(0).nullable(),
  latencyMs: z.number().int().min(0),
  costUsdMicros: z.number().int().min(0),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
});

export type EvalCaseMetrics = z.infer<typeof evalCaseMetricsSchema>;

export const evalMetricsSchema = z.object({
  passRate: z.number().min(0).max(1),
  passedCount: z.number().int().min(0),
  failedCount: z.number().int().min(0),
  fieldAccuracy: z.number().min(0).max(1),
  fieldCorrect: z.number().int().min(0),
  fieldScored: z.number().int().min(0),
  checklistPrecision: z.number().min(0).max(1),
  checklistRecall: z.number().min(0).max(1),
  checklistF1: z.number().min(0).max(1),
  checklistEvaluatedCases: z.number().int().min(0),
  escalationPrecision: z.number().min(0).max(1),
  escalationRecall: z.number().min(0).max(1),
  escalationF1: z.number().min(0).max(1),
  escalationReasonAccuracy: z.number().min(0).max(1),
  avgLatencyMs: z.number().min(0),
  avgCostUsdMicros: z.number().min(0),
  avgInputTokens: z.number().min(0),
  avgOutputTokens: z.number().min(0),
});

export type EvalMetrics = z.infer<typeof evalMetricsSchema>;

export type EvalAssertion = {
  key: string;
  kind: EvalResultKind;
  expected: string | null;
  actual: string | null;
  passed: boolean;
  detail: string | null;
};

export type EvalCaseOutcome = {
  status: Extract<EvalCaseStatus, "PASSED" | "FAILED">;
  assertions: EvalAssertion[];
  failureReasons: string[];
  metrics: EvalCaseMetrics;
};
