import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import { caseEvents, claims, clients, documents, policies } from "@/db/schema";
import { Db } from "@/effect/services/db";
import type { ClaimDetail, ClaimSummary } from "../../application/dto";
import {
  ClaimsRepository,
  type ClaimsRepositoryShape,
} from "../../application/ports/claims-repository";
import { claimStateLabel, type ClaimState } from "../../domain/claim";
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
                createdAt: documents.createdAt,
              })
              .from(documents)
              .where(eq(documents.claimId, id))
              .orderBy(asc(documents.createdAt), asc(documents.id));

            return {
              id: row.id,
              state: row.state,
              stateLabel: claimStateLabel(row.state),
              summary: row.summary,
              client,
              policy,
              documents: documentRows,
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
    } satisfies ClaimsRepositoryShape;
  }),
);
