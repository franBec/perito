import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import { claims } from "./domain-schema";

export const agentRunStatusValues = [
  "RUNNING",
  "COMPLETED",
  "ESCALATED",
  "FAILED",
] as const;

export const agentRunStatusEnum = pgEnum(
  "agent_run_status",
  agentRunStatusValues,
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    kind: text("kind").default("CLAIM_FACTS").notNull(),
    status: agentRunStatusEnum("status").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    inputTokens: integer("input_tokens").default(0).notNull(),
    outputTokens: integer("output_tokens").default(0).notNull(),
    costUsdMicros: integer("cost_usd_micros"),
    latencyMs: integer("latency_ms").default(0).notNull(),
    error: text("error"),
  },
  (table) => [
    index("agent_runs_claim_id_started_at_idx").on(
      table.claimId,
      table.startedAt,
    ),
  ],
);

export const agentSteps = pgTable(
  "agent_steps",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    status: text("status").notNull(),
    input: jsonb("input")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    output: jsonb("output").$type<Record<string, unknown>>(),
    error: text("error"),
    latencyMs: integer("latency_ms").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("agent_steps_run_id_idx").on(table.runId)],
);

export const llmCalls = pgTable(
  "llm_calls",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    step: text("step").notNull(),
    attempt: integer("attempt").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    status: text("status").notNull(),
    inputTokens: integer("input_tokens").default(0).notNull(),
    outputTokens: integer("output_tokens").default(0).notNull(),
    costUsdMicros: integer("cost_usd_micros"),
    latencyMs: integer("latency_ms").default(0).notNull(),
    request: jsonb("request").$type<Record<string, unknown>>(),
    response: jsonb("response").$type<Record<string, unknown>>(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("llm_calls_run_id_idx").on(table.runId)],
);
