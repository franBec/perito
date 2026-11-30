import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { agentRuns } from "./agent-schema";
import { claims, policies, policyClauses } from "./domain-schema";

export const escalationReasonValues = [
  "INJURY",
  "UNMATCHED_POLICY",
  "UNSUPPORTED_CLAIM_TYPE",
  "PROMPT_INJECTION",
  "COVERAGE_EXCLUSION",
  "COVERAGE_NOT_COVERED",
  "COVERAGE_NEEDS_REVIEW",
  "LOW_CONFIDENCE",
  "COVERAGE_NO_CLAUSES",
  "COVERAGE_MODEL_FAILED",
  "CLAIM_FACTS_LOW_CONFIDENCE",
  "CLAIM_FACTS_FAILED",
  "CLIENT_EMAIL_REJECTED",
  "SUBMISSION_REJECTED",
  "SUBMISSION_FAILED",
] as const;

export const escalationReasonEnum = pgEnum(
  "escalation_reason",
  escalationReasonValues,
);

export const escalationStatusValues = ["OPEN", "RESOLVED"] as const;

export const escalationStatusEnum = pgEnum(
  "escalation_status",
  escalationStatusValues,
);

export const escalationResolutionValues = [
  "RERUN_FACTS",
  "ASSIGN_POLICY",
  "RERUN_COVERAGE",
  "OVERRIDE_COVERAGE",
  "REDRAFT_EMAIL",
  "REVISE_SUBMISSION",
  "CLOSE",
] as const;

export const escalationResolutionEnum = pgEnum(
  "escalation_resolution",
  escalationResolutionValues,
);

export const coverageVerdictValues = [
  "COVERED",
  "NOT_COVERED",
  "NEEDS_REVIEW",
] as const;

export const coverageVerdictEnum = pgEnum(
  "coverage_verdict",
  coverageVerdictValues,
);

export const coverageClauseRoleValues = [
  "CITED",
  "EXCLUSION",
  "FRANCHISE",
  "DEADLINE",
] as const;

export const coverageClauseRoleEnum = pgEnum(
  "coverage_clause_role",
  coverageClauseRoleValues,
);

export const coverageAssessments = pgTable(
  "coverage_assessments",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    policyId: text("policy_id")
      .notNull()
      .references(() => policies.id, { onDelete: "cascade" }),
    verdict: coverageVerdictEnum("verdict").notNull(),
    summary: text("summary").notNull(),
    confidence: integer("confidence").notNull(),
    notificationDeadline: text("notification_deadline"),
    runId: text("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("coverage_assessments_claim_id_uq").on(table.claimId),
    uniqueIndex("coverage_assessments_id_claim_id_uq").on(
      table.id,
      table.claimId,
    ),
  ],
);

export const coverageAssessmentClauses = pgTable(
  "coverage_assessment_clauses",
  {
    id: text("id").primaryKey(),
    assessmentId: text("assessment_id").notNull(),
    claimId: text("claim_id").notNull(),
    clauseRef: text("clause_ref").notNull(),
    role: coverageClauseRoleEnum("role").notNull(),
  },
  (table) => [
    index("coverage_assessment_clauses_claim_clause_idx").on(
      table.claimId,
      table.clauseRef,
    ),
    uniqueIndex("coverage_assessment_clauses_assessment_clause_uq").on(
      table.assessmentId,
      table.clauseRef,
    ),
    foreignKey({
      columns: [table.assessmentId, table.claimId],
      foreignColumns: [coverageAssessments.id, coverageAssessments.claimId],
      name: "coverage_assessment_clauses_parent_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.claimId, table.clauseRef],
      foreignColumns: [policyClauses.claimId, policyClauses.clauseRef],
      name: "coverage_assessment_clauses_clause_fk",
    }).onDelete("cascade"),
  ],
);

export const escalations = pgTable(
  "escalations",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    runId: text("run_id").references(() => agentRuns.id, {
      onDelete: "set null",
    }),
    reason: escalationReasonEnum("reason").notNull(),
    detail: text("detail"),
    status: escalationStatusEnum("status").default("OPEN").notNull(),
    assignedTo: text("assigned_to"),
    resolution: escalationResolutionEnum("resolution"),
    resolvedBy: text("resolved_by"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolutionNote: text("resolution_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("escalations_claim_created_idx").on(table.claimId, table.createdAt),
    index("escalations_status_created_idx").on(table.status, table.createdAt),
    uniqueIndex("escalations_open_claim_uq")
      .on(table.claimId)
      .where(sql`status = 'OPEN'`),
  ],
);
