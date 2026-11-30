import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { claims } from "./domain-schema";

export const evalRunStatusValues = ["RUNNING", "COMPLETED", "FAILED"] as const;

export const evalRunStatusEnum = pgEnum("eval_run_status", evalRunStatusValues);

export const evalRunModeValues = ["fixture", "live"] as const;

export const evalRunModeEnum = pgEnum("eval_run_mode", evalRunModeValues);

export const evalCaseStatusValues = [
  "RUNNING",
  "PASSED",
  "FAILED",
  "ERROR",
] as const;

export const evalCaseStatusEnum = pgEnum(
  "eval_case_status",
  evalCaseStatusValues,
);

export const evalCaseCategoryValues = [
  "CLEAN",
  "MISSING_DOCUMENTS",
  "INJURY",
  "POLICY_MISMATCH",
  "EXCLUSION",
  "PROMPT_INJECTION",
  "UNSUPPORTED_CLAIM_TYPE",
  "BROKEN_PDF",
] as const;

export const evalCaseCategoryEnum = pgEnum(
  "eval_case_category",
  evalCaseCategoryValues,
);

export const evalResultKindValues = [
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

export const evalResultKindEnum = pgEnum(
  "eval_result_kind",
  evalResultKindValues,
);

export const evalRuns = pgTable(
  "eval_runs",
  {
    id: text("id").primaryKey(),
    status: evalRunStatusEnum("status").default("RUNNING").notNull(),
    mode: evalRunModeEnum("mode").notNull(),
    datasetVersion: text("dataset_version").notNull(),
    caseCount: integer("case_count").notNull(),
    passedCount: integer("passed_count").default(0).notNull(),
    failedCount: integer("failed_count").default(0).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    durationMs: integer("duration_ms"),
    promptVersions: jsonb("prompt_versions")
      .$type<Record<string, string>>()
      .default({})
      .notNull(),
    models: jsonb("models")
      .$type<Record<string, string>>()
      .default({})
      .notNull(),
    metrics: jsonb("metrics").$type<Record<string, unknown>>(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("eval_runs_started_at_idx").on(table.startedAt),
    index("eval_runs_status_idx").on(table.status),
  ],
);

export const evalCases = pgTable(
  "eval_cases",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => evalRuns.id, { onDelete: "cascade" }),
    caseKey: text("case_key").notNull(),
    position: integer("position").notNull(),
    category: evalCaseCategoryEnum("category").notNull(),
    status: evalCaseStatusEnum("status").default("RUNNING").notNull(),
    claimId: text("claim_id").references(() => claims.id, {
      onDelete: "set null",
    }),
    expectedState: text("expected_state").notNull(),
    terminalState: text("terminal_state"),
    failureReasons: jsonb("failure_reasons")
      .$type<string[]>()
      .default([])
      .notNull(),
    metrics: jsonb("metrics").$type<Record<string, unknown>>(),
    latencyMs: integer("latency_ms"),
    costUsdMicros: integer("cost_usd_micros").default(0).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("eval_cases_run_case_key_uq").on(table.runId, table.caseKey),
    uniqueIndex("eval_cases_run_position_uq").on(table.runId, table.position),
    index("eval_cases_run_status_idx").on(table.runId, table.status),
    index("eval_cases_claim_id_idx").on(table.claimId),
  ],
);

export const evalResults = pgTable(
  "eval_results",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => evalRuns.id, { onDelete: "cascade" }),
    caseId: text("case_id")
      .notNull()
      .references(() => evalCases.id, { onDelete: "cascade" }),
    assertion: text("assertion").notNull(),
    kind: evalResultKindEnum("kind").notNull(),
    expected: text("expected"),
    actual: text("actual"),
    passed: boolean("passed").notNull(),
    detail: text("detail"),
    position: integer("position").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("eval_results_case_assertion_uq").on(
      table.caseId,
      table.assertion,
    ),
    index("eval_results_run_kind_idx").on(table.runId, table.kind),
    index("eval_results_case_passed_idx").on(table.caseId, table.passed),
  ],
);
