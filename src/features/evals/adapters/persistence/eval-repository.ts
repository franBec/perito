import { randomUUID } from "node:crypto";

import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  agentRuns,
  approvals,
  caseEvents,
  checklistItems,
  claims,
  clients,
  coverageAssessmentClauses,
  coverageAssessments,
  documents,
  escalations,
  evalCases,
  evalResults,
  evalRuns,
  extractions,
  formFields,
  jobs,
  llmCalls,
  outbox,
  policies,
  submissions,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import { DatabaseError } from "@/lib/errors";

import {
  evalCaseMetricsSchema,
  evalMetricsSchema,
  type EvalCaseCategory,
  type EvalCaseStatus,
  type EvalResultKind,
  type EvalRunMode,
  type EvalRunStatus,
} from "../../domain/eval";
import type { EvalSnapshot } from "../../domain/scoring";
import {
  EvalRepository,
  type EvalCaseRecord,
  type EvalRepositoryShape,
  type EvalResultRecord,
  type EvalRunRecord,
} from "../../application/ports/eval-repository";

function toResultKind(value: string): EvalResultKind {
  return value as EvalResultKind;
}

function toRunStatus(value: string): EvalRunStatus {
  return value as EvalRunStatus;
}

function toRunMode(value: string): EvalRunMode {
  return value as EvalRunMode;
}

function toCaseStatus(value: string): EvalCaseStatus {
  return value as EvalCaseStatus;
}

function toCategory(value: string): EvalCaseCategory {
  return value as EvalCaseCategory;
}

function payloadReason(payload: Record<string, unknown>): string | null {
  return typeof payload.reason === "string" ? payload.reason : null;
}

export const EvalRepositoryLive = Layer.effect(
  EvalRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      markInterruptedRunsFailed: ({ now, olderThanMs }) =>
        Effect.tryPromise({
          try: async () => {
            const threshold = new Date(now.getTime() - olderThanMs);
            const staleRuns = await db
              .select({ id: evalRuns.id })
              .from(evalRuns)
              .where(
                and(
                  eq(evalRuns.status, "RUNNING"),
                  lt(evalRuns.startedAt, threshold),
                ),
              );

            if (staleRuns.length === 0) {
              return;
            }

            const ids = staleRuns.map((run) => run.id);

            await db.transaction(async (tx) => {
              await tx
                .update(evalRuns)
                .set({
                  status: "FAILED",
                  error: "Interrupted before completion",
                  finishedAt: now,
                  updatedAt: now,
                })
                .where(inArray(evalRuns.id, ids));

              await tx
                .update(evalCases)
                .set({
                  status: "ERROR",
                  failureReasons: ["Interrupted before completion"],
                  finishedAt: now,
                })
                .where(
                  and(
                    inArray(evalCases.runId, ids),
                    eq(evalCases.status, "RUNNING"),
                  ),
                );
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      cleanupClaimsBefore: ({ before }) =>
        Effect.tryPromise({
          try: async () => {
            const rows = await db
              .select({ id: claims.id })
              .from(claims)
              .where(
                and(eq(claims.isEval, true), lt(claims.createdAt, before)),
              );

            if (rows.length === 0) {
              return [];
            }

            const ids = rows.map((row) => row.id);

            await db.delete(claims).where(inArray(claims.id, ids));

            return ids;
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      pruneRuns: ({ keep }) =>
        Effect.tryPromise({
          try: async () => {
            const rows = await db
              .select({ id: evalRuns.id })
              .from(evalRuns)
              .orderBy(desc(evalRuns.startedAt), desc(evalRuns.id))
              .offset(keep);

            if (rows.length === 0) {
              return;
            }

            await db.delete(evalRuns).where(
              inArray(
                evalRuns.id,
                rows.map((row) => row.id),
              ),
            );
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      ensureDataset: ({ clients: clientRows, policies: policyRows }) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              for (const client of clientRows) {
                await tx
                  .insert(clients)
                  .values(client)
                  .onConflictDoUpdate({
                    target: clients.id,
                    set: {
                      name: client.name,
                      email: client.email,
                      phone: client.phone,
                      nif: client.nif,
                    },
                  });
              }

              for (const policy of policyRows) {
                await tx
                  .insert(policies)
                  .values(policy)
                  .onConflictDoUpdate({
                    target: policies.id,
                    set: {
                      clientId: policy.clientId,
                      insurer: policy.insurer,
                      policyNumber: policy.policyNumber,
                      plate: policy.plate,
                      franquiaCents: policy.franquiaCents,
                      startsOn: policy.startsOn,
                      endsOn: policy.endsOn,
                    },
                  });
              }
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      startRun: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.insert(evalRuns).values({
              id: input.id,
              status: "RUNNING",
              mode: input.mode,
              datasetVersion: input.datasetVersion,
              caseCount: input.caseCount,
              startedAt: input.startedAt,
              promptVersions: input.promptVersions,
              models: input.models,
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      startCase: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.insert(evalCases).values({
              id: input.id,
              runId: input.runId,
              caseKey: input.caseKey,
              position: input.position,
              category: input.category,
              status: "RUNNING",
              expectedState: input.expectedState,
              startedAt: input.startedAt,
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      attachClaim: ({ caseId, claimId }) =>
        Effect.tryPromise({
          try: async () => {
            await db
              .update(evalCases)
              .set({ claimId })
              .where(eq(evalCases.id, caseId));
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      finishCase: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await tx
                .update(evalCases)
                .set({
                  status: input.status,
                  terminalState: input.terminalState,
                  failureReasons: input.failureReasons,
                  metrics: input.metrics as unknown as Record<string, unknown>,
                  latencyMs: input.latencyMs,
                  costUsdMicros: input.costUsdMicros,
                  finishedAt: input.finishedAt,
                })
                .where(eq(evalCases.id, input.caseId));

              await tx
                .delete(evalResults)
                .where(eq(evalResults.caseId, input.caseId));

              if (input.assertions.length > 0) {
                await tx.insert(evalResults).values(
                  input.assertions.map((assertion, position) => ({
                    id: randomUUID(),
                    runId: input.runId,
                    caseId: input.caseId,
                    assertion: assertion.key,
                    kind: assertion.kind,
                    expected: assertion.expected,
                    actual: assertion.actual,
                    passed: assertion.passed,
                    detail: assertion.detail,
                    position,
                    createdAt: input.finishedAt,
                  })),
                );
              }
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      finishRun: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db
              .update(evalRuns)
              .set({
                status: input.status,
                passedCount: input.passedCount,
                failedCount: input.failedCount,
                metrics: input.metrics as unknown as Record<string, unknown>,
                durationMs: input.durationMs,
                finishedAt: input.finishedAt,
                error: input.error,
                updatedAt: input.finishedAt,
              })
              .where(eq(evalRuns.id, input.runId));
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      findJobState: (claimId) =>
        Effect.tryPromise({
          try: async () => {
            const rows = await db
              .select({
                status: jobs.status,
                runAfter: jobs.runAfter,
              })
              .from(jobs)
              .where(eq(jobs.claimId, claimId));

            const pendingRows = rows.filter((row) => row.status === "PENDING");
            const nextRunAfter =
              pendingRows.length === 0
                ? null
                : pendingRows.reduce<Date | null>((earliest, row) => {
                    if (earliest === null) {
                      return row.runAfter;
                    }

                    return row.runAfter.getTime() < earliest.getTime()
                      ? row.runAfter
                      : earliest;
                  }, null);

            return {
              pending: pendingRows.length,
              running: rows.filter((row) => row.status === "RUNNING").length,
              dead: rows.filter((row) => row.status === "DEAD").length,
              nextRunAfter,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      loadSnapshot: (claimId) =>
        Effect.tryPromise({
          try: async (): Promise<EvalSnapshot | null> => {
            const [claimRow] = await db
              .select({ state: claims.state })
              .from(claims)
              .where(eq(claims.id, claimId))
              .limit(1);

            if (claimRow === undefined) {
              return null;
            }

            const factRows = await db
              .select({ field: extractions.field, value: extractions.value })
              .from(extractions)
              .where(eq(extractions.claimId, claimId));

            const checklistRows = await db
              .select({
                key: checklistItems.itemKey,
                required: checklistItems.required,
                status: checklistItems.status,
              })
              .from(checklistItems)
              .where(eq(checklistItems.claimId, claimId));

            const [escalationRow] = await db
              .select({
                reason: escalations.reason,
                detail: escalations.detail,
              })
              .from(escalations)
              .where(
                and(
                  eq(escalations.claimId, claimId),
                  eq(escalations.status, "OPEN"),
                ),
              )
              .orderBy(desc(escalations.createdAt), desc(escalations.id))
              .limit(1);

            const [unmatchedRow] = await db
              .select({ payload: caseEvents.payload })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, claimId),
                  eq(caseEvents.type, "POLICY_UNMATCHED"),
                ),
              )
              .orderBy(desc(caseEvents.seq))
              .limit(1);

            const [coverageRow] = await db
              .select({
                id: coverageAssessments.id,
                verdict: coverageAssessments.verdict,
              })
              .from(coverageAssessments)
              .where(eq(coverageAssessments.claimId, claimId))
              .limit(1);

            const [citationCountRow] =
              coverageRow === undefined
                ? []
                : await db
                    .select({ value: sql<number>`count(*)::int` })
                    .from(coverageAssessmentClauses)
                    .where(
                      eq(
                        coverageAssessmentClauses.assessmentId,
                        coverageRow.id,
                      ),
                    );

            const [coverageRunRow] = await db
              .select({ status: agentRuns.status })
              .from(agentRuns)
              .where(
                and(
                  eq(agentRuns.claimId, claimId),
                  eq(agentRuns.kind, "COVERAGE"),
                ),
              )
              .orderBy(desc(agentRuns.startedAt), desc(agentRuns.id))
              .limit(1);

            const [coverageCallRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(llmCalls)
              .innerJoin(agentRuns, eq(llmCalls.runId, agentRuns.id))
              .where(
                and(
                  eq(agentRuns.claimId, claimId),
                  eq(agentRuns.kind, "COVERAGE"),
                ),
              );

            const documentRows = await db
              .select({
                kind: documents.kind,
                mime: documents.mime,
                extractionStatus: documents.extractionStatus,
                extractionError: documents.extractionError,
              })
              .from(documents)
              .where(eq(documents.claimId, claimId));

            const jobRows = await db
              .select({
                step: jobs.step,
                status: jobs.status,
                attempts: jobs.attempts,
              })
              .from(jobs)
              .where(eq(jobs.claimId, claimId));

            const approvalRows = await db
              .select({ type: approvals.type, status: approvals.status })
              .from(approvals)
              .where(eq(approvals.claimId, claimId));

            const [outboxCountRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(outbox)
              .where(eq(outbox.claimId, claimId));

            const [submissionCountRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(submissions)
              .where(eq(submissions.claimId, claimId));

            const runRows = await db
              .select({
                kind: agentRuns.kind,
                status: agentRuns.status,
                inputTokens: agentRuns.inputTokens,
                outputTokens: agentRuns.outputTokens,
                costUsdMicros: agentRuns.costUsdMicros,
                latencyMs: agentRuns.latencyMs,
              })
              .from(agentRuns)
              .where(eq(agentRuns.claimId, claimId));

            const [formDocumentRow] = await db
              .select({ id: documents.id })
              .from(documents)
              .where(
                and(
                  eq(documents.claimId, claimId),
                  eq(documents.kind, "CLAIM_FORM"),
                ),
              )
              .limit(1);

            const formFieldRows = await db
              .select({
                fieldKey: formFields.fieldKey,
                required: formFields.required,
                value: formFields.value,
              })
              .from(formFields)
              .where(eq(formFields.claimId, claimId));

            return {
              state: claimRow.state,
              facts: Object.fromEntries(
                factRows.map((row) => [row.field, row.value]),
              ),
              checklist: checklistRows,
              escalation:
                escalationRow === undefined
                  ? null
                  : {
                      reason: escalationRow.reason,
                      detail: escalationRow.detail,
                    },
              policyUnmatchedReason:
                unmatchedRow === undefined
                  ? null
                  : payloadReason(unmatchedRow.payload),
              coverage:
                coverageRow === undefined
                  ? null
                  : {
                      verdict: coverageRow.verdict,
                      citedClauseCount: citationCountRow?.value ?? 0,
                    },
              coverageRunStatus: coverageRunRow?.status ?? null,
              coverageCallCount: coverageCallRow?.value ?? 0,
              documents: documentRows,
              jobs: jobRows,
              approvals: approvalRows,
              outboxCount: outboxCountRow?.value ?? 0,
              submissionCount: submissionCountRow?.value ?? 0,
              runs: runRows,
              form:
                formDocumentRow === undefined
                  ? null
                  : {
                      documentExists: true,
                      fields: formFieldRows,
                    },
              latencyMs: 0,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      findLatestRun: () =>
        Effect.tryPromise({
          try: async (): Promise<EvalRunRecord | null> => {
            const [runRow] = await db
              .select()
              .from(evalRuns)
              .orderBy(desc(evalRuns.startedAt), desc(evalRuns.id))
              .limit(1);

            if (runRow === undefined) {
              return null;
            }

            const caseRows = await db
              .select()
              .from(evalCases)
              .where(eq(evalCases.runId, runRow.id))
              .orderBy(evalCases.position);

            const resultRows = await db
              .select()
              .from(evalResults)
              .where(eq(evalResults.runId, runRow.id))
              .orderBy(evalResults.position);

            const resultsByCase = new Map<string, EvalResultRecord[]>();

            for (const result of resultRows) {
              const list = resultsByCase.get(result.caseId) ?? [];

              list.push({
                id: result.id,
                assertion: result.assertion,
                kind: toResultKind(result.kind),
                expected: result.expected,
                actual: result.actual,
                passed: result.passed,
                detail: result.detail,
                position: result.position,
              });
              resultsByCase.set(result.caseId, list);
            }

            const cases: EvalCaseRecord[] = caseRows.map((row) => ({
              id: row.id,
              caseKey: row.caseKey,
              position: row.position,
              category: toCategory(row.category),
              status: toCaseStatus(row.status),
              claimId: row.claimId,
              expectedState: row.expectedState,
              terminalState: row.terminalState,
              failureReasons: row.failureReasons,
              metrics:
                row.metrics === null
                  ? null
                  : evalCaseMetricsSchema.parse(row.metrics),
              latencyMs: row.latencyMs,
              costUsdMicros: row.costUsdMicros,
              startedAt: row.startedAt,
              finishedAt: row.finishedAt,
              results: resultsByCase.get(row.id) ?? [],
            }));

            return {
              id: runRow.id,
              status: toRunStatus(runRow.status),
              mode: toRunMode(runRow.mode),
              datasetVersion: runRow.datasetVersion,
              caseCount: runRow.caseCount,
              passedCount: runRow.passedCount,
              failedCount: runRow.failedCount,
              startedAt: runRow.startedAt,
              finishedAt: runRow.finishedAt,
              durationMs: runRow.durationMs,
              promptVersions: runRow.promptVersions,
              models: runRow.models,
              metrics:
                runRow.metrics === null
                  ? null
                  : evalMetricsSchema.parse(runRow.metrics),
              error: runRow.error,
              cases,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    } satisfies EvalRepositoryShape;
  }),
);
