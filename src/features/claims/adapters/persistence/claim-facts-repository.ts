import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  agentRuns,
  agentSteps,
  claims,
  clients,
  documentPages,
  documents,
  escalations,
  extractions,
  jobs,
  llmCalls,
  policies,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import { ConflictError, DatabaseError, NotFoundError } from "@/lib/errors";

import {
  ClaimFactsRepository,
  type ClaimFactsRepositoryShape,
} from "../../application/ports/claim-facts-repository";
import type { ClaimState } from "../../domain/claim";
import { canTransitionClaimState } from "../../domain/transitions";
import { appendCaseEvents } from "./case-event-log";

export const ClaimFactsRepositoryLive = Layer.effect(
  ClaimFactsRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      loadForExtraction: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [claimRow] = await db
              .select({
                id: claims.id,
                state: claims.state,
                claimType: claims.claimType,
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

            const documentRows = await db
              .select({
                id: documents.id,
                filename: documents.filename,
                kind: documents.kind,
              })
              .from(documents)
              .where(
                and(
                  eq(documents.claimId, claimId),
                  eq(documents.mime, "application/pdf"),
                  eq(documents.extractionStatus, "READY"),
                  ne(documents.kind, "CLAIM_FORM"),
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
                  eq(agentRuns.kind, "CLAIM_FACTS"),
                  inArray(agentRuns.status, ["COMPLETED", "ESCALATED"]),
                ),
              )
              .orderBy(desc(agentRuns.startedAt), desc(agentRuns.id))
              .limit(1);

            const [countRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(extractions)
              .where(eq(extractions.claimId, claimId));

            return {
              claim: {
                id: claimRow.id,
                state: claimRow.state,
                claimType: claimRow.claimType,
              },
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
              existingFactCount: countRow?.value ?? 0,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      saveExtraction: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: () =>
              db.transaction(async (tx) => {
                const [claimRow] = await tx
                  .select({ state: claims.state, version: claims.version })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (!claimRow) {
                  return { kind: "not_found" as const };
                }

                if (
                  claimRow.state !== input.targetState &&
                  !canTransitionClaimState(claimRow.state, input.targetState)
                ) {
                  return {
                    kind: "conflict" as const,
                    current: claimRow.state,
                  };
                }

                let state: ClaimState = claimRow.state;
                let version = claimRow.version;

                if (claimRow.state !== input.targetState) {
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

                if (input.facts.length > 0) {
                  await tx
                    .delete(extractions)
                    .where(eq(extractions.claimId, input.claimId));

                  await tx.insert(extractions).values(
                    input.facts.map((fact) => ({
                      id: randomUUID(),
                      claimId: input.claimId,
                      documentId: fact.documentId,
                      pageNumber: fact.pageNumber,
                      field: fact.field,
                      value: fact.value,
                      confidence: fact.confidence,
                      quote: fact.quote,
                      createdAt: input.now,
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

                if (input.targetState === "NEEDS_HUMAN") {
                  const lowConfidence = Array.isArray(
                    input.event.payload.lowConfidenceFields,
                  )
                    ? (input.event.payload.lowConfidenceFields as string[])
                    : [];
                  const missing = Array.isArray(
                    input.event.payload.missingRequiredFields,
                  )
                    ? (input.event.payload.missingRequiredFields as string[])
                    : [];
                  const reason =
                    input.event.type === "CLAIM_FACTS_FAILED"
                      ? "CLAIM_FACTS_FAILED"
                      : "CLAIM_FACTS_LOW_CONFIDENCE";
                  const detail =
                    input.event.type === "CLAIM_FACTS_FAILED"
                      ? "Fact extraction did not produce usable facts."
                      : missing.length > 0
                        ? `Missing required fields: ${missing.join(", ")}.`
                        : `Low confidence on: ${lowConfidence.join(", ")}.`;

                  await tx
                    .insert(escalations)
                    .values({
                      id: randomUUID(),
                      claimId: input.claimId,
                      runId: input.run.id,
                      reason,
                      detail,
                      status: "OPEN",
                      assignedTo: null,
                      createdAt: input.now,
                      updatedAt: input.now,
                    })
                    .onConflictDoNothing();
                }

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

                return { kind: "ok" as const, state, version };
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({ resource: "Claim", id: input.claimId }),
            );
          }

          if (result.kind === "conflict") {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} cannot move from ${result.current} to ${input.targetState}`,
                reason: "INVALID_STATE_TRANSITION",
              }),
            );
          }

          return { state: result.state, version: result.version };
        }),
    } satisfies ClaimFactsRepositoryShape;
  }),
);
