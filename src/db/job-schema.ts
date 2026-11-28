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

export const jobStatusValues = [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "DEAD",
] as const;

export const jobStatusEnum = pgEnum("job_status", jobStatusValues);

export const jobs = pgTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id").references(() => claims.id, {
      onDelete: "cascade",
    }),
    step: text("step").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    status: jobStatusEnum("status").default("PENDING").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    maxAttempts: integer("max_attempts").default(5).notNull(),
    runAfter: timestamp("run_after", { withTimezone: true })
      .defaultNow()
      .notNull(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    lockedBy: text("locked_by"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    lastError: text("last_error"),
    result: jsonb("result").$type<unknown>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("jobs_status_run_after_idx").on(table.status, table.runAfter),
    index("jobs_lease_until_idx").on(table.leaseUntil),
    index("jobs_claim_id_idx").on(table.claimId),
  ],
);
