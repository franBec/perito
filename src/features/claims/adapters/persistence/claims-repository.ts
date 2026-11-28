import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  caseEvents,
  claims,
  clients,
  documentPages,
  documents,
  jobs,
  policies,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import type {
  ClaimDetail,
  ClaimDocumentPage,
  ClaimSummary,
} from "../../application/dto";
import {
  ClaimsRepository,
  type ClaimsRepositoryShape,
} from "../../application/ports/claims-repository";
import { claimStateLabel, type ClaimState } from "../../domain/claim";
import { documentPagePreview } from "../../domain/extraction";
import { ConflictError, DatabaseError } from "@/lib/errors";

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

            const documentIds = documentRows.map((document) => document.id);
            const pageRows =
              documentIds.length === 0
                ? []
                : await db
                    .select({
                      documentId: documentPages.documentId,
                      pageNumber: documentPages.pageNumber,
                      charCount: documentPages.charCount,
                      text: documentPages.text,
                    })
                    .from(documentPages)
                    .where(inArray(documentPages.documentId, documentIds))
                    .orderBy(
                      asc(documentPages.documentId),
                      asc(documentPages.pageNumber),
                    );

            const pagesByDocument = new Map<string, ClaimDocumentPage[]>();

            for (const page of pageRows) {
              const pages = pagesByDocument.get(page.documentId) ?? [];

              pages.push({
                pageNumber: page.pageNumber,
                charCount: page.charCount,
                preview: documentPagePreview(page.text),
              });
              pagesByDocument.set(page.documentId, pages);
            }

            return {
              id: row.id,
              state: row.state,
              stateLabel: claimStateLabel(row.state),
              summary: row.summary,
              client,
              policy,
              documents: documentRows.map((document) => ({
                ...document,
                pages: pagesByDocument.get(document.id) ?? [],
              })),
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
    } satisfies ClaimsRepositoryShape;
  }),
);
