import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  agentRuns,
  agentSteps,
  caseEvents,
  claims,
  clients,
  coverageAssessmentClauses,
  coverageAssessments,
  documents,
  escalations,
  extractions,
  jobs,
  llmCalls,
  policies,
  policyClauses,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import {
  ConflictError,
  DatabaseError,
  NotFoundError,
} from "@/lib/errors";

import {
  CoverageRepository,
  type CoverageRepositoryShape,
} from "../../application/ports/coverage-repository";
import type { ClaimState } from "../../domain/claim";
import {
  COVERAGE_TOPICS,
  type CoverageTopic,
} from "../../domain/policy-clauses";
import { canTransitionClaimState } from "../../domain/transitions";
import { appendCaseEvents } from "./case-event-log";

const PAST_COVERAGE_STATES: readonly ClaimState[] = [
  "COVERAGE_CHECKED",
  "FORM_FILLED",
  "AWAITING_APPROVAL",
  "SUBMITTED",
  "CLOSED",
];

function toCoverageTopic(value: string): CoverageTopic {
  return (COVERAGE_TOPICS as readonly string[]).includes(value)
    ? (value as CoverageTopic)
    : "OTHER";
}

type TransactionResult =
  | { kind: "not_found" }
  | {
      kind: "skip";
      reason: "NOT_READY" | "ALREADY_ASSESSED" | "ALREADY_PAST_COVERAGE";
    }
  | { kind: "conflict"; current: ClaimState; target: ClaimState }
  | { kind: "ok"; state: "COVERAGE_CHECKED" | "NEEDS_HUMAN"; version: number };

export const CoverageRepositoryLive = Layer.effect(
  CoverageRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      loadForCoverage: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [claimRow] = await db
              .select({
                id: claims.id,
                state: claims.state,
                claimType: claims.claimType,
                summary: claims.summary,
                clientId: claims.clientId,
                policyId: claims.policyId,
                clientNif: clients.nif,
                clientEmail: clients.email,
                clientPhone: clients.phone,
                policyPlate: policies.plate,
              })
              .from(claims)
              .leftJoin(clients, eq(claims.clientId, clients.id))
              .leftJoin(policies, eq(claims.policyId, policies.id))
              .where(eq(claims.id, claimId))
              .limit(1);

            if (!claimRow) {
              return null;
            }

            const policy =
              claimRow.policyId === null
                ? null
                : ((
                    await db
                      .select({
                        id: policies.id,
                        insurer: policies.insurer,
                        policyNumber: policies.policyNumber,
                        franquiaCents: policies.franquiaCents,
                      })
                      .from(policies)
                      .where(eq(policies.id, claimRow.policyId))
                      .limit(1)
                  )[0] ?? null);

            const factRows = await db
              .select({
                field: extractions.field,
                value: extractions.value,
              })
              .from(extractions)
              .where(eq(extractions.claimId, claimId));

            const clauseRows = await db
              .select({
                clauseRef: policyClauses.clauseRef,
                title: policyClauses.title,
                coverageTopic: policyClauses.coverageTopic,
                pageNumber: policyClauses.pageNumber,
                quote: policyClauses.quote,
                documentId: policyClauses.documentId,
                documentFilename: documents.filename,
              })
              .from(policyClauses)
              .innerJoin(
                documents,
                eq(policyClauses.documentId, documents.id),
              )
              .where(eq(policyClauses.claimId, claimId))
              .orderBy(
                asc(policyClauses.pageNumber),
                asc(policyClauses.clauseRef),
              );

            const [clauseRun] = await db
              .select({ id: agentRuns.id, status: agentRuns.status })
              .from(agentRuns)
              .where(
                and(
                  eq(agentRuns.claimId, claimId),
                  eq(agentRuns.kind, "POLICY_CLAUSES"),
                ),
              )
              .orderBy(desc(agentRuns.startedAt), desc(agentRuns.id))
              .limit(1);

            const [clauseSkip] = await db
              .select({ id: caseEvents.id })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, claimId),
                  eq(caseEvents.type, "POLICY_CLAUSES_SKIPPED"),
                ),
              )
              .limit(1);

            const historyRows =
              claimRow.clientId === null
                ? []
                : await db
                    .select({
                      id: claims.id,
                      state: claims.state,
                      claimType: claims.claimType,
                      summary: claims.summary,
                    })
                    .from(claims)
                    .where(
                      and(
                        eq(claims.clientId, claimRow.clientId),
                        ne(claims.id, claimId),
                      ),
                    )
                    .orderBy(desc(claims.createdAt), desc(claims.id))
                    .limit(5);

            const [assessmentRow] = await db
              .select({
                id: coverageAssessments.id,
                verdict: coverageAssessments.verdict,
              })
              .from(coverageAssessments)
              .where(eq(coverageAssessments.claimId, claimId))
              .limit(1);

            const [coverageRun] = await db
              .select({ id: agentRuns.id, status: agentRuns.status })
              .from(agentRuns)
              .where(
                and(
                  eq(agentRuns.claimId, claimId),
                  eq(agentRuns.kind, "COVERAGE"),
                ),
              )
              .orderBy(desc(agentRuns.startedAt), desc(agentRuns.id))
              .limit(1);

            const clauseStatus:
              | "READY"
              | "PENDING"
              | "FAILED" =
              clauseRows.length > 0
                ? "READY"
                : clauseRun?.status === "FAILED" || clauseSkip !== undefined
                  ? "FAILED"
                  : "PENDING";

            return {
              claim: {
                id: claimRow.id,
                state: claimRow.state,
                claimType: claimRow.claimType,
                summary: claimRow.summary,
                clientId: claimRow.clientId,
                policyId: claimRow.policyId,
              },
              policy,
              facts: factRows,
              clauses: clauseRows.map((clause) => ({
                ...clause,
                coverageTopic: toCoverageTopic(clause.coverageTopic),
              })),
              clauseStatus,
              history: historyRows,
              sensitive: {
                nif: claimRow.clientNif,
                email: claimRow.clientEmail,
                phone: claimRow.clientPhone,
                plate: claimRow.policyPlate,
              },
              existingAssessment: assessmentRow ?? null,
              existingRun: coverageRun ?? null,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      saveCoverageOutcome: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: (): Promise<TransactionResult> =>
              db.transaction(async (tx) => {
                const [claimRow] = await tx
                  .select({ state: claims.state, version: claims.version })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (!claimRow) {
                  return { kind: "not_found" } as const;
                }

                if (PAST_COVERAGE_STATES.includes(claimRow.state)) {
                  return {
                    kind: "skip" as const,
                    reason: "ALREADY_PAST_COVERAGE" as const,
                  };
                }

                if (claimRow.state !== "READY") {
                  return {
                    kind: "skip" as const,
                    reason: "NOT_READY" as const,
                  };
                }

                const [existingAssessment] = await tx
                  .select({ id: coverageAssessments.id })
                  .from(coverageAssessments)
                  .where(eq(coverageAssessments.claimId, input.claimId))
                  .limit(1);

                if (existingAssessment !== undefined) {
                  return {
                    kind: "skip" as const,
                    reason: "ALREADY_ASSESSED" as const,
                  };
                }

                if (
                  !canTransitionClaimState(claimRow.state, input.targetState)
                ) {
                  return {
                    kind: "conflict" as const,
                    current: claimRow.state,
                    target: input.targetState,
                  };
                }

                let state: ClaimState = claimRow.state;
                let version = claimRow.version;

                {
                  const [updated] = await tx
                    .update(claims)
                    .set({
                      state: input.targetState,
                      version: sql`${claims.version} + 1`,
                      updatedAt: input.now,
                    })
                    .where(
                      and(
                        eq(claims.id, input.claimId),
                        eq(claims.state, claimRow.state),
                      ),
                    )
                    .returning({
                      state: claims.state,
                      version: claims.version,
                    });

                  if (!updated) {
                    return {
                      kind: "conflict" as const,
                      current: claimRow.state,
                      target: input.targetState,
                    };
                  }

                  state = updated.state;
                  version = updated.version;

                  await appendCaseEvents(tx, [
                    {
                      id: randomUUID(),
                      claimId: input.claimId,
                      actor: "worker",
                      type: "CLAIM_STATE_CHANGED",
                      payload: {
                        from: claimRow.state,
                        to: input.targetState,
                        version: updated.version,
                      },
                      createdAt: input.now,
                    },
                  ]);
                }

                await tx.insert(agentRuns).values({
                  id: input.run.id,
                  claimId: input.claimId,
                  kind: input.run.kind,
                  status: input.run.status,
                  model: input.run.model,
                  promptVersion: input.run.promptVersion,
                  startedAt: input.run.startedAt,
                  finishedAt: input.run.finishedAt,
                  inputTokens: input.run.inputTokens,
                  outputTokens: input.run.outputTokens,
                  costUsdMicros: input.run.costUsdMicros,
                  latencyMs: input.run.latencyMs,
                  error: input.run.error,
                });

                await tx.insert(agentSteps).values({
                  id: input.step.id,
                  runId: input.run.id,
                  name: input.step.name,
                  status: input.step.status,
                  input: input.step.input,
                  output: input.step.output,
                  error: input.step.error,
                  latencyMs: input.step.latencyMs,
                  createdAt: input.step.createdAt,
                });

                if (input.calls.length > 0) {
                  await tx.insert(llmCalls).values(
                    input.calls.map((call) => ({
                      id: call.id,
                      runId: input.run.id,
                      step: input.step.name,
                      attempt: call.attempt,
                      model: call.model,
                      promptVersion: input.run.promptVersion,
                      status: call.status,
                      inputTokens: call.inputTokens,
                      outputTokens: call.outputTokens,
                      costUsdMicros: call.costUsdMicros,
                      latencyMs: call.latencyMs,
                      request: call.request,
                      response: call.response,
                      error: call.error,
                      createdAt: call.createdAt,
                    })),
                  );
                }

                if (input.assessment !== null) {
                  await tx
                    .delete(coverageAssessments)
                    .where(eq(coverageAssessments.claimId, input.claimId));

                  await tx.insert(coverageAssessments).values({
                    id: input.assessment.id,
                    claimId: input.claimId,
                    policyId: input.assessment.policyId,
                    verdict: input.assessment.verdict,
                    summary: input.assessment.summary,
                    confidence: input.assessment.confidence,
                    notificationDeadline:
                      input.assessment.notificationDeadline,
                    runId: input.run.id,
                    createdAt: input.now,
                  });

                  if (input.assessment.rows.length > 0) {
                    await tx.insert(coverageAssessmentClauses).values(
                      input.assessment.rows.map((row) => ({
                        id: randomUUID(),
                        assessmentId: input.assessment!.id,
                        claimId: input.claimId,
                        clauseRef: row.clauseRef,
                        role: row.role,
                      })),
                    );
                  }
                }

                if (input.escalation !== null) {
                  await tx
                    .insert(escalations)
                    .values({
                      id: input.escalation.id,
                      claimId: input.claimId,
                      runId: input.run.id,
                      reason: input.escalation.reason,
                      detail: input.escalation.detail,
                      status: input.escalation.status,
                      assignedTo: input.escalation.assignedTo,
                      createdAt: input.escalation.createdAt,
                      updatedAt: input.escalation.createdAt,
                    })
                    .onConflictDoNothing();
                }

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: "worker",
                    type: input.event.type,
                    payload: input.event.payload,
                    createdAt: input.event.createdAt,
                  },
                ]);

                if (input.followUpJobs.length > 0) {
                  await tx
                    .insert(jobs)
                    .values(
                      input.followUpJobs.map((job) => ({
                        id: job.id,
                        claimId: input.claimId,
                        step: job.step,
                        payload: job.payload,
                        status: "PENDING" as const,
                        attempts: 0,
                        maxAttempts: 3,
                        runAfter: input.now,
                        idempotencyKey: job.idempotencyKey,
                        createdAt: input.now,
                        updatedAt: input.now,
                      })),
                    )
                    .onConflictDoNothing({ target: jobs.idempotencyKey });
                }

                return {
                  kind: "ok" as const,
                  state: state as "COVERAGE_CHECKED" | "NEEDS_HUMAN",
                  version,
                };
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Claim",
                id: input.claimId,
              }),
            );
          }

          if (result.kind === "conflict") {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} cannot move from ${result.current} to ${result.target}`,
                reason: "INVALID_STATE_TRANSITION",
              }),
            );
          }

          if (result.kind === "skip") {
            return { applied: false as const, reason: result.reason };
          }

          return {
            applied: true as const,
            state: result.state,
            version: result.version,
          };
        }),
    } satisfies CoverageRepositoryShape;
  }),
);
