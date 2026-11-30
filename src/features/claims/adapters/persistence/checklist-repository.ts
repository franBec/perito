import { randomUUID } from "node:crypto";

import { and, asc, eq, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  checklistItems,
  claims,
  documents,
  jobs,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import {
  ConflictError,
  DatabaseError,
  NotFoundError,
} from "@/lib/errors";

import {
  ChecklistRepository,
  type ChecklistRepositoryShape,
} from "../../application/ports/checklist-repository";
import type { ClaimState } from "../../domain/claim";
import { checklistFingerprint } from "../../domain/checklist";
import { canTransitionClaimState } from "../../domain/transitions";
import { appendCaseEvents } from "./case-event-log";

const CHECKABLE_STATES: readonly ClaimState[] = [
  "MATCHED",
  "DOCS_CHECKED",
  "DOCS_PENDING",
];

type TransactionResult =
  | { kind: "not_found" }
  | { kind: "conflict"; current: ClaimState; target: ClaimState }
  | {
      kind: "skip";
      reason: "NOT_MATCHED" | "ALREADY_CHECKED" | "ALREADY_PAST_CHECKLIST";
    }
  | { kind: "ok"; state: "DOCS_PENDING" | "READY"; version: number };

function toSkipReason(
  state: ClaimState,
): "NOT_MATCHED" | "ALREADY_PAST_CHECKLIST" {
  return state === "NEEDS_HUMAN" ? "NOT_MATCHED" : "ALREADY_PAST_CHECKLIST";
}

export const ChecklistRepositoryLive = Layer.effect(
  ChecklistRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      loadForChecklist: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [claimRow] = await db
              .select({ id: claims.id, state: claims.state })
              .from(claims)
              .where(eq(claims.id, claimId))
              .limit(1);

            if (!claimRow) {
              return null;
            }

            const documentRows = await db
              .select({
                id: documents.id,
                kind: documents.kind,
                filename: documents.filename,
                mime: documents.mime,
                extractionStatus: documents.extractionStatus,
              })
              .from(documents)
              .where(eq(documents.claimId, claimId))
              .orderBy(asc(documents.createdAt), asc(documents.id));

            return {
              claim: {
                id: claimRow.id,
                state: claimRow.state,
              },
              documents: documentRows,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      saveChecklist: (input) =>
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

                if (!CHECKABLE_STATES.includes(claimRow.state)) {
                  return {
                    kind: "skip" as const,
                    reason: toSkipReason(claimRow.state),
                  };
                }

                const existingRows = await tx
                  .select({
                    itemKey: checklistItems.itemKey,
                    required: checklistItems.required,
                    status: checklistItems.status,
                    evidenceDocumentId:
                      checklistItems.evidenceDocumentId,
                    position: checklistItems.position,
                  })
                  .from(checklistItems)
                  .where(eq(checklistItems.claimId, input.claimId))
                  .orderBy(asc(checklistItems.position));

                const existingFingerprint = checklistFingerprint(
                  existingRows.map((row) => ({
                    key: row.itemKey,
                    required: row.required,
                    status: row.status,
                    evidenceDocumentId: row.evidenceDocumentId,
                    position: row.position,
                  })),
                );
                const nextFingerprint = checklistFingerprint(input.items);

                if (
                  (claimRow.state === "DOCS_CHECKED" ||
                    claimRow.state === "DOCS_PENDING") &&
                  existingFingerprint === nextFingerprint
                ) {
                  return {
                    kind: "skip" as const,
                    reason: "ALREADY_CHECKED" as const,
                  };
                }

                let plannedState: ClaimState = claimRow.state;

                if (plannedState === "MATCHED") {
                  if (
                    !canTransitionClaimState("MATCHED", "DOCS_CHECKED")
                  ) {
                    return {
                      kind: "conflict" as const,
                      current: plannedState,
                      target: "DOCS_CHECKED" as const,
                    };
                  }

                  plannedState = "DOCS_CHECKED";
                }

                if (plannedState !== input.targetState) {
                  if (
                    !canTransitionClaimState(
                      plannedState,
                      input.targetState,
                    )
                  ) {
                    return {
                      kind: "conflict" as const,
                      current: plannedState,
                      target: input.targetState,
                    };
                  }
                }

                await tx
                  .delete(checklistItems)
                  .where(eq(checklistItems.claimId, input.claimId));

                await tx.insert(checklistItems).values(
                  input.items.map((item) => ({
                    id: randomUUID(),
                    claimId: input.claimId,
                    itemKey: item.key,
                    label: item.label,
                    required: item.required,
                    status: item.status,
                    evidenceDocumentId: item.evidenceDocumentId,
                    detail: item.detail,
                    position: item.position,
                    checkedAt: input.now,
                  })),
                );

                let state: ClaimState = claimRow.state;
                let version = claimRow.version;

                if (state === "MATCHED") {
                  if (!canTransitionClaimState("MATCHED", "DOCS_CHECKED")) {
                    return {
                      kind: "conflict" as const,
                      current: state,
                      target: "DOCS_CHECKED" as const,
                    };
                  }

                  const [updated] = await tx
                    .update(claims)
                    .set({
                      state: "DOCS_CHECKED",
                      version: sql`${claims.version} + 1`,
                      updatedAt: input.now,
                    })
                    .where(
                      and(
                        eq(claims.id, input.claimId),
                        eq(claims.state, "MATCHED"),
                      ),
                    )
                    .returning({
                      state: claims.state,
                      version: claims.version,
                    });

                  if (!updated) {
                    return {
                      kind: "conflict" as const,
                      current: state,
                      target: "DOCS_CHECKED" as const,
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
                        from: "MATCHED",
                        to: "DOCS_CHECKED",
                        version: updated.version,
                      },
                      createdAt: input.now,
                    },
                  ]);
                }

                if (state !== input.targetState) {
                  if (!canTransitionClaimState(state, input.targetState)) {
                    return {
                      kind: "conflict" as const,
                      current: state,
                      target: input.targetState,
                    };
                  }

                  const fromState = state;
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
                        eq(claims.state, state),
                      ),
                    )
                    .returning({
                      state: claims.state,
                      version: claims.version,
                    });

                  if (!updated) {
                    return {
                      kind: "conflict" as const,
                      current: state,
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
                        from: fromState,
                        to: input.targetState,
                        version: updated.version,
                      },
                      createdAt: input.now,
                    },
                  ]);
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
                  state: input.targetState,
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
            return {
              applied: false as const,
              reason: result.reason,
            };
          }

          return {
            applied: true as const,
            state: result.state,
            version: result.version,
          };
        }),
    } satisfies ChecklistRepositoryShape;
  }),
);
