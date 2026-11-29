import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  agentRuns,
  caseEvents,
  claims,
  clients,
  documentPages,
  documents,
  extractions,
  jobs,
  llmCalls,
  policies,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import type {
  ClaimDetail,
  ClaimFactView,
  ClaimRunView,
  ClaimSummary,
  DocumentPageView,
  DocumentTextView,
} from "../../application/dto";
import {
  ClaimsRepository,
  type ClaimsRepositoryShape,
} from "../../application/ports/claims-repository";
import { claimStateLabel, type ClaimState } from "../../domain/claim";
import {
  CLAIM_FACT_FIELDS,
  claimFactDisplayValue,
  claimFactFieldLabel,
  claimFactNeedsReview,
  isRequiredClaimFactField,
} from "../../domain/claim-facts";
import { ConflictError, DatabaseError } from "@/lib/errors";

function toLlmCallStatus(status: string): "COMPLETED" | "FAILED" {
  return status === "COMPLETED" ? "COMPLETED" : "FAILED";
}

export const ClaimsRepositoryLive = Layer.effect(
  ClaimsRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      findDetailById: (id: string) =>
        Effect.tryPromise({
          try: async (): Promise<ClaimDetail | null> => {
            const [row] = await db
              .select({
                id: claims.id,
                state: claims.state,
                summary: claims.summary,
                clientName: clients.name,
                clientEmail: clients.email,
                clientPhone: clients.phone,
                insurer: policies.insurer,
                policyNumber: policies.policyNumber,
                plate: policies.plate,
                franquiaCents: policies.franquiaCents,
              })
              .from(claims)
              .leftJoin(clients, eq(claims.clientId, clients.id))
              .leftJoin(policies, eq(claims.policyId, policies.id))
              .where(eq(claims.id, id))
              .limit(1);

            if (!row) {
              return null;
            }

            const client =
              row.clientName !== null &&
              row.clientEmail !== null &&
              row.clientPhone !== null
                ? {
                    name: row.clientName,
                    email: row.clientEmail,
                    phone: row.clientPhone,
                  }
                : null;

            const policy =
              row.insurer !== null &&
              row.policyNumber !== null &&
              row.plate !== null &&
              row.franquiaCents !== null
                ? {
                    insurer: row.insurer,
                    policyNumber: row.policyNumber,
                    plate: row.plate,
                    franquiaCents: row.franquiaCents,
                  }
                : null;

            const documentRows = await db
              .select({
                id: documents.id,
                kind: documents.kind,
                filename: documents.filename,
                mime: documents.mime,
                sizeBytes: documents.sizeBytes,
                pageCount: documents.pageCount,
                extractionStatus: documents.extractionStatus,
                extractionError: documents.extractionError,
                createdAt: documents.createdAt,
              })
              .from(documents)
              .where(eq(documents.claimId, id))
              .orderBy(asc(documents.createdAt), asc(documents.id));

            const factRows = await db
              .select({
                field: extractions.field,
                value: extractions.value,
                confidence: extractions.confidence,
                documentId: extractions.documentId,
                pageNumber: extractions.pageNumber,
                quote: extractions.quote,
                filename: documents.filename,
              })
              .from(extractions)
              .leftJoin(
                documents,
                eq(extractions.documentId, documents.id),
              )
              .where(eq(extractions.claimId, id));

            const factByField = new Map(
              factRows.map((row) => [row.field, row]),
            );

            const facts: ClaimFactView[] =
              factRows.length === 0
                ? []
                : CLAIM_FACT_FIELDS.map((field) => {
                    const row = factByField.get(field);
                    const value = row?.value ?? null;
                    const confidence = row?.confidence ?? 0;
                    const citation =
                      row !== undefined &&
                      row.documentId !== null &&
                      row.pageNumber !== null &&
                      row.quote !== null &&
                      row.filename !== null
                        ? {
                            documentId: row.documentId,
                            documentFilename: row.filename,
                            pageNumber: row.pageNumber,
                            quote: row.quote,
                          }
                        : null;

                    return {
                      field,
                      label: claimFactFieldLabel(field),
                      value: claimFactDisplayValue(field, value),
                      confidence,
                      required: isRequiredClaimFactField(field),
                      citation,
                      needsReview: claimFactNeedsReview(
                        field,
                        value,
                        confidence,
                        citation !== null,
                      ),
                    };
                  });

            const [runRow] = await db
              .select()
              .from(agentRuns)
              .where(eq(agentRuns.claimId, id))
              .orderBy(desc(agentRuns.startedAt), desc(agentRuns.id))
              .limit(1);

            let latestRun: ClaimRunView | null = null;

            if (runRow) {
              const callRows = await db
                .select({
                  id: llmCalls.id,
                  attempt: llmCalls.attempt,
                  model: llmCalls.model,
                  status: llmCalls.status,
                  inputTokens: llmCalls.inputTokens,
                  outputTokens: llmCalls.outputTokens,
                  costUsdMicros: llmCalls.costUsdMicros,
                  latencyMs: llmCalls.latencyMs,
                  error: llmCalls.error,
                })
                .from(llmCalls)
                .where(eq(llmCalls.runId, runRow.id))
                .orderBy(
                  asc(llmCalls.attempt),
                  asc(llmCalls.createdAt),
                  asc(llmCalls.id),
                );

              latestRun = {
                id: runRow.id,
                status: runRow.status,
                model: runRow.model,
                promptVersion: runRow.promptVersion,
                startedAt: runRow.startedAt,
                finishedAt: runRow.finishedAt,
                inputTokens: runRow.inputTokens,
                outputTokens: runRow.outputTokens,
                costUsdMicros: runRow.costUsdMicros,
                latencyMs: runRow.latencyMs,
                error: runRow.error,
                calls: callRows.map((call) => ({
                  id: call.id,
                  attempt: call.attempt,
                  model: call.model,
                  status: toLlmCallStatus(call.status),
                  inputTokens: call.inputTokens,
                  outputTokens: call.outputTokens,
                  costUsdMicros: call.costUsdMicros,
                  latencyMs: call.latencyMs,
                  error: call.error,
                })),
              };
            }

            return {
              id: row.id,
              state: row.state,
              stateLabel: claimStateLabel(row.state),
              summary: row.summary,
              client,
              policy,
              documents: documentRows,
              facts,
              latestRun,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      listSummaries: () =>
        Effect.tryPromise({
          try: async (): Promise<ClaimSummary[]> => {
            const rows = await db
              .select({
                id: claims.id,
                summary: claims.summary,
                state: claims.state,
                createdAt: claims.createdAt,
              })
              .from(claims)
              .orderBy(desc(claims.createdAt), desc(claims.id));

            return rows.map((row) => ({
              id: row.id,
              summary: row.summary,
              state: row.state,
              stateLabel: claimStateLabel(row.state),
              createdAt: row.createdAt,
            }));
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      createWithDocuments: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await tx.insert(claims).values({
                id: input.claim.id,
                claimType: input.claim.claimType,
                state: "RECEIVED",
                summary: input.claim.summary,
                version: 1,
                createdAt: input.claim.now,
                updatedAt: input.claim.now,
              });

              await tx.insert(documents).values(
                input.documents.map((document) => ({
                  id: document.id,
                  claimId: input.claim.id,
                  kind: document.kind,
                  filename: document.filename,
                  mime: document.mime,
                  sizeBytes: document.sizeBytes,
                  storageKey: document.storageKey,
                  createdAt: input.claim.now,
                })),
              );

              await tx.insert(caseEvents).values({
                id: input.event.id,
                claimId: input.claim.id,
                actor: input.event.actor,
                type: input.event.type,
                payload: input.event.payload,
                createdAt: input.event.now,
              });

              if (input.jobs.length > 0) {
                await tx.insert(jobs).values(
                  input.jobs.map((job) => ({
                    id: job.id,
                    claimId: input.claim.id,
                    step: job.step,
                    payload: job.payload,
                    status: "PENDING" as const,
                    attempts: 0,
                    maxAttempts: 3,
                    runAfter: input.claim.now,
                    idempotencyKey: job.idempotencyKey,
                    createdAt: input.claim.now,
                    updatedAt: input.claim.now,
                  })),
                );
              }
            });

            return { id: input.claim.id };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      getState: (id: string) =>
        Effect.tryPromise({
          try: async (): Promise<ClaimState | null> => {
            const [row] = await db
              .select({ state: claims.state })
              .from(claims)
              .where(eq(claims.id, id))
              .limit(1);

            return row?.state ?? null;
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      transitionState: (input) =>
        Effect.gen(function* () {
          const row = yield* Effect.tryPromise({
            try: () =>
              db.transaction(async (tx) => {
                const [updated] = await tx
                  .update(claims)
                  .set({
                    state: input.to,
                    version: sql`${claims.version} + 1`,
                    updatedAt: input.now,
                  })
                  .where(
                    and(
                      eq(claims.id, input.claimId),
                      eq(claims.state, input.from),
                    ),
                  )
                  .returning({
                    state: claims.state,
                    version: claims.version,
                  });

                if (!updated) {
                  return null;
                }

                await tx.insert(caseEvents).values({
                  id: randomUUID(),
                  claimId: input.claimId,
                  actor: input.actor,
                  type: "CLAIM_STATE_CHANGED",
                  payload: {
                    from: input.from,
                    to: input.to,
                    version: updated.version,
                  },
                  createdAt: input.now,
                });

                return updated;
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (!row) {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} is no longer in state ${input.from}`,
                reason: "INVALID_STATE_TRANSITION",
              }),
            );
          }

          return row;
        }),

      findDocumentForExtraction: (documentId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [row] = await db
              .select({
                id: documents.id,
                claimId: documents.claimId,
                filename: documents.filename,
                mime: documents.mime,
                storageKey: documents.storageKey,
                pageCount: documents.pageCount,
                extractionStatus: documents.extractionStatus,
              })
              .from(documents)
              .where(eq(documents.id, documentId))
              .limit(1);

            return row ?? null;
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      replaceDocumentPages: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await tx
                .select({ id: claims.id })
                .from(claims)
                .where(eq(claims.id, input.claimId))
                .for("update");

              await tx
                .delete(documentPages)
                .where(eq(documentPages.documentId, input.documentId));

              if (input.pages.length > 0) {
                await tx.insert(documentPages).values(
                  input.pages.map((page) => ({
                    id: randomUUID(),
                    documentId: input.documentId,
                    pageNumber: page.pageNumber,
                    text: page.text,
                    charCount: page.charCount,
                    createdAt: input.now,
                  })),
                );
              }

              await tx
                .update(documents)
                .set({
                  pageCount: input.pageCount,
                  extractionStatus: "READY",
                  extractionError: null,
                })
                .where(eq(documents.id, input.documentId));

              await tx.insert(caseEvents).values({
                id: randomUUID(),
                claimId: input.claimId,
                actor: "worker",
                type: "DOCUMENT_PAGES_EXTRACTED",
                payload: {
                  documentId: input.documentId,
                  filename: input.filename,
                  pageCount: input.pageCount,
                },
                createdAt: input.now,
              });

              const pdfRows = await tx
                .select({ extractionStatus: documents.extractionStatus })
                .from(documents)
                .where(
                  and(
                    eq(documents.claimId, input.claimId),
                    eq(documents.mime, "application/pdf"),
                  ),
                );

              if (
                pdfRows.length > 0 &&
                pdfRows.every((row) => row.extractionStatus === "READY")
              ) {
                await tx
                  .insert(jobs)
                  .values({
                    id: randomUUID(),
                    claimId: input.claimId,
                    step: "extract-claim-facts",
                    payload: { claimId: input.claimId },
                    status: "PENDING",
                    attempts: 0,
                    maxAttempts: 3,
                    runAfter: input.now,
                    idempotencyKey: `extract-claim-facts:${input.claimId}`,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })
                  .onConflictDoNothing({ target: jobs.idempotencyKey });
              }
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      markDocumentExtractionFailed: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await tx
                .delete(documentPages)
                .where(eq(documentPages.documentId, input.documentId));

              await tx
                .update(documents)
                .set({
                  extractionStatus: "FAILED",
                  extractionError: input.message,
                  pageCount: null,
                })
                .where(eq(documents.id, input.documentId));

              await tx.insert(caseEvents).values({
                id: randomUUID(),
                claimId: input.claimId,
                actor: "worker",
                type: "DOCUMENT_EXTRACTION_FAILED",
                payload: {
                  documentId: input.documentId,
                  filename: input.filename,
                  reason: input.reason,
                  message: input.message,
                },
                createdAt: input.now,
              });
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      findDocumentText: (input) =>
        Effect.tryPromise({
          try: async (): Promise<DocumentTextView | null> => {
            const [row] = await db
              .select({
                id: documents.id,
                claimId: documents.claimId,
                kind: documents.kind,
                filename: documents.filename,
                mime: documents.mime,
                sizeBytes: documents.sizeBytes,
                pageCount: documents.pageCount,
                extractionStatus: documents.extractionStatus,
                extractionError: documents.extractionError,
              })
              .from(documents)
              .where(
                and(
                  eq(documents.id, input.documentId),
                  eq(documents.claimId, input.claimId),
                ),
              )
              .limit(1);

            if (!row) {
              return null;
            }

            const pageRows = await db
              .select({
                pageNumber: documentPages.pageNumber,
                charCount: documentPages.charCount,
              })
              .from(documentPages)
              .where(eq(documentPages.documentId, row.id))
              .orderBy(asc(documentPages.pageNumber));

            const requestedPage =
              Number.isInteger(input.pageNumber) && input.pageNumber > 0
                ? input.pageNumber
                : 1;
            const selectedPageNumber =
              pageRows.length === 0
                ? null
                : Math.min(requestedPage, pageRows.length);
            let selectedPage: DocumentPageView | null = null;

            if (selectedPageNumber !== null) {
              const [page] = await db
                .select({
                  pageNumber: documentPages.pageNumber,
                  charCount: documentPages.charCount,
                  text: documentPages.text,
                })
                .from(documentPages)
                .where(
                  and(
                    eq(documentPages.documentId, row.id),
                    eq(documentPages.pageNumber, selectedPageNumber),
                  ),
                )
                .limit(1);

              selectedPage = page ?? null;
            }

            return {
              claimId: row.claimId,
              id: row.id,
              kind: row.kind,
              filename: row.filename,
              mime: row.mime,
              sizeBytes: row.sizeBytes,
              pageCount: row.pageCount ?? pageRows.length,
              extractionStatus: row.extractionStatus,
              extractionError: row.extractionError,
              pages: pageRows,
              selectedPage,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    } satisfies ClaimsRepositoryShape;
  }),
);
