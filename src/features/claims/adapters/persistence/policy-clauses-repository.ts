import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  agentRuns,
  agentSteps,
  claims,
  clients,
  documentPages,
  documents,
  jobs,
  llmCalls,
  policies,
  policyClauses,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import { DatabaseError } from "@/lib/errors";

import {
  PolicyClausesRepository,
  type PolicyClausesRepositoryShape,
} from "../../application/ports/policy-clauses-repository";
import { appendCaseEvents } from "./case-event-log";

export const PolicyClausesRepositoryLive = Layer.effect(
  PolicyClausesRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      loadForClauses: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [claimRow] = await db
              .select({
                id: claims.id,
                state: claims.state,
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

            let policy: {
              id: string;
              insurer: string;
              policyNumber: string;
            } | null = null;

            if (claimRow.policyId !== null) {
              const [policyRow] = await db
                .select({
                  id: policies.id,
                  insurer: policies.insurer,
                  policyNumber: policies.policyNumber,
                })
                .from(policies)
                .where(eq(policies.id, claimRow.policyId))
                .limit(1);

              policy = policyRow ?? null;
            }

            const documentRows = await db
              .select({
                id: documents.id,
                filename: documents.filename,
                kind: documents.kind,
                extractionStatus: documents.extractionStatus,
              })
              .from(documents)
              .where(
                and(
                  eq(documents.claimId, claimId),
                  eq(documents.mime, "application/pdf"),
                ),
              )
              .orderBy(asc(documents.createdAt), asc(documents.id));

            const documentIds = documentRows.map((document) => document.id);
            const pageRows =
              documentIds.length === 0
                ? []
                : await db
                    .select({
                      documentId: documentPages.documentId,
                      pageNumber: documentPages.pageNumber,
                      text: documentPages.text,
                    })
                    .from(documentPages)
                    .where(inArray(documentPages.documentId, documentIds))
                    .orderBy(
                      asc(documentPages.documentId),
                      asc(documentPages.pageNumber),
                    );

            const pagesByDocument = new Map<
              string,
              Array<{ pageNumber: number; text: string }>
            >();

            for (const page of pageRows) {
              const pages = pagesByDocument.get(page.documentId) ?? [];

              pages.push({ pageNumber: page.pageNumber, text: page.text });
              pagesByDocument.set(page.documentId, pages);
            }

            const [runRow] = await db
              .select({ id: agentRuns.id, status: agentRuns.status })
              .from(agentRuns)
              .where(
                and(
                  eq(agentRuns.claimId, claimId),
                  eq(agentRuns.kind, "POLICY_CLAUSES"),
                  inArray(agentRuns.status, ["COMPLETED", "ESCALATED"]),
                ),
              )
              .orderBy(desc(agentRuns.startedAt), desc(agentRuns.id))
              .limit(1);

            const [countRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(policyClauses)
              .where(eq(policyClauses.claimId, claimId));

            return {
              claim: {
                id: claimRow.id,
                state: claimRow.state,
                policyId: claimRow.policyId,
              },
              policy,
              documents: documentRows.map((document) => ({
                ...document,
                pages: pagesByDocument.get(document.id) ?? [],
              })),
              sensitive: {
                nif: claimRow.clientNif,
                email: claimRow.clientEmail,
                phone: claimRow.clientPhone,
                plate: claimRow.policyPlate,
              },
              existingRun: runRow ?? null,
              existingClauseCount: countRow?.value ?? 0,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      saveClauses: (input) =>
        Effect.tryPromise({
          try: async () => {
            const saved = await db.transaction(async (tx) => {
              const [claimRow] = await tx
                .select({ policyId: claims.policyId })
                .from(claims)
                .where(eq(claims.id, input.claimId))
                .for("update");

              if (claimRow?.policyId !== input.policyId) {
                return {
                  applied: false as const,
                  reason: "POLICY_CHANGED" as const,
                };
              }

              const [existingClause] = await tx
                .select({ id: policyClauses.id })
                .from(policyClauses)
                .where(eq(policyClauses.claimId, input.claimId))
                .limit(1);
              const [completedRun] = await tx
                .select({ id: agentRuns.id })
                .from(agentRuns)
                .where(
                  and(
                    eq(agentRuns.claimId, input.claimId),
                    eq(agentRuns.kind, "POLICY_CLAUSES"),
                    inArray(agentRuns.status, ["COMPLETED", "ESCALATED"]),
                  ),
                )
                .limit(1);

              if (existingClause !== undefined && completedRun !== undefined) {
                return {
                  applied: false as const,
                  reason: "ALREADY_EXTRACTED" as const,
                };
              }

              await tx
                .delete(policyClauses)
                .where(eq(policyClauses.claimId, input.claimId));

              await tx.insert(policyClauses).values(
                input.clauses.map((clause) => ({
                  id: randomUUID(),
                  claimId: input.claimId,
                  policyId: input.policyId,
                  documentId: input.documentId,
                  clauseRef: clause.clauseRef,
                  title: clause.title,
                  coverageTopic: clause.coverageTopic,
                  pageNumber: clause.pageNumber,
                  quote: clause.quote,
                  confidence: clause.confidence,
                  createdAt: input.now,
                })),
              );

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
                applied: true as const,
                clauseCount: input.clauses.length,
              };
            });

            return saved;
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      saveClausesFailure: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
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
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      recordSkip: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await appendCaseEvents(tx, [
                {
                  id: randomUUID(),
                  claimId: input.claimId,
                  actor: "worker",
                  type: "POLICY_CLAUSES_SKIPPED",
                  payload: { reason: input.reason },
                  createdAt: input.now,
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
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    } satisfies PolicyClausesRepositoryShape;
  }),
);
