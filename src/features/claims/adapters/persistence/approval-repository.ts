import { randomUUID } from "node:crypto";

import { and, asc, eq, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  approvals,
  checklistItems,
  claims,
  clients,
  outbox,
  policies,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import {
  ConflictError,
  DatabaseError,
  NotFoundError,
} from "@/lib/errors";

import {
  ApprovalRepository,
  type ApprovalRepositoryShape,
} from "../../application/ports/approval-repository";
import type { ApprovalStatus } from "../../domain/approval";
import type { ClaimState } from "../../domain/claim";
import { canTransitionClaimState } from "../../domain/transitions";
import { appendCaseEvents } from "./case-event-log";

type DecisionTransactionResult =
  | { kind: "not_found" }
  | { kind: "already"; decision: "APPROVED" | "REJECTED" }
  | { kind: "claim_state"; state: ClaimState }
  | { kind: "conflict"; from: ClaimState; to: ClaimState }
  | { kind: "ok" };

function toDecision(
  status: ApprovalStatus,
): "APPROVED" | "REJECTED" | null {
  return status === "PENDING" ? null : status;
}

export const ApprovalRepositoryLive = Layer.effect(
  ApprovalRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      loadForDraft: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [claimRow] = await db
              .select({
                id: claims.id,
                state: claims.state,
                clientId: claims.clientId,
                policyId: claims.policyId,
              })
              .from(claims)
              .where(eq(claims.id, claimId))
              .limit(1);

            if (!claimRow) {
              return null;
            }

            const clientRow =
              claimRow.clientId === null
                ? null
                : ((
                    await db
                      .select({
                        id: clients.id,
                        name: clients.name,
                        email: clients.email,
                      })
                      .from(clients)
                      .where(eq(clients.id, claimRow.clientId))
                      .limit(1)
                  )[0] ?? null);

            const policyRow =
              claimRow.policyId === null
                ? null
                : ((
                    await db
                      .select({
                        policyNumber: policies.policyNumber,
                        plate: policies.plate,
                      })
                      .from(policies)
                      .where(eq(policies.id, claimRow.policyId))
                      .limit(1)
                  )[0] ?? null);

            const items = await db
              .select({
                key: checklistItems.itemKey,
                label: checklistItems.label,
                required: checklistItems.required,
                status: checklistItems.status,
                position: checklistItems.position,
              })
              .from(checklistItems)
              .where(eq(checklistItems.claimId, claimId))
              .orderBy(asc(checklistItems.position));

            const [existingApproval] = await db
              .select({ id: approvals.id })
              .from(approvals)
              .where(
                and(
                  eq(approvals.claimId, claimId),
                  eq(approvals.type, "EMAIL_SEND"),
                ),
              )
              .limit(1);

            return {
              claim: { id: claimRow.id, state: claimRow.state },
              client: clientRow,
              policyNumber: policyRow?.policyNumber ?? null,
              plate: policyRow?.plate ?? null,
              items,
              hasApproval: existingApproval !== undefined,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      createEmailDraft: (input) =>
        Effect.tryPromise({
          try: async () => {
            const created = await db.transaction(async (tx) => {
              const inserted = await tx
                .insert(approvals)
                .values({
                  id: input.approvalId,
                  claimId: input.claimId,
                  type: "EMAIL_SEND",
                  status: "PENDING",
                  payload: input.payload,
                  idempotencyKey: input.idempotencyKey,
                  createdAt: input.now,
                  updatedAt: input.now,
                })
                .onConflictDoNothing()
                .returning({ id: approvals.id });

              if (inserted.length === 0) {
                return false;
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

              return true;
            });

            return created
              ? { created: true as const }
              : { created: false as const, reason: "ALREADY_DRAFTED" as const };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      loadForDecision: (input) =>
        Effect.tryPromise({
          try: async () => {
            const [approvalRow] = await db
              .select({
                id: approvals.id,
                claimId: approvals.claimId,
                type: approvals.type,
                status: approvals.status,
                payload: approvals.payload,
              })
              .from(approvals)
              .where(
                and(
                  eq(approvals.id, input.approvalId),
                  eq(approvals.claimId, input.claimId),
                ),
              )
              .limit(1);

            if (!approvalRow) {
              return null;
            }

            const [claimRow] = await db
              .select({ id: claims.id, state: claims.state })
              .from(claims)
              .where(eq(claims.id, input.claimId))
              .limit(1);

            if (!claimRow) {
              return null;
            }

            return {
              claim: claimRow,
              approval: approvalRow,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      recordSkip: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await appendCaseEvents(tx, [
                {
                  id: input.event.id,
                  claimId: input.claimId,
                  actor: "worker",
                  type: input.event.type,
                  payload: {
                    ...input.event.payload,
                    reason: input.reason,
                  },
                  createdAt: input.event.createdAt,
                },
              ]);
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      approveEmail: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: (): Promise<DecisionTransactionResult> =>
              db.transaction(async (tx) => {
                const [approvalRow] = await tx
                  .select({
                    id: approvals.id,
                    status: approvals.status,
                    payload: approvals.payload,
                  })
                  .from(approvals)
                  .where(
                    and(
                      eq(approvals.id, input.approvalId),
                      eq(approvals.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (!approvalRow) {
                  return { kind: "not_found" } as const;
                }

                const decision = toDecision(approvalRow.status);

                if (decision !== null) {
                  return { kind: "already", decision } as const;
                }

                const [claimRow] = await tx
                  .select({ state: claims.state })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (!claimRow) {
                  return { kind: "not_found" } as const;
                }

                if (claimRow.state !== "DOCS_PENDING") {
                  return {
                    kind: "claim_state",
                    state: claimRow.state,
                  } as const;
                }

                await tx.insert(outbox).values({
                  id: input.outbox.id,
                  claimId: input.claimId,
                  approvalId: input.approvalId,
                  toEmail: input.toEmail,
                  subject: input.subject,
                  body: input.body,
                  status: "SENT",
                  providerMessageId: input.outbox.providerMessageId,
                  idempotencyKey: input.outbox.idempotencyKey,
                  sentAt: input.outbox.sentAt,
                  createdAt: input.now,
                  updatedAt: input.now,
                });

                await tx
                  .update(approvals)
                  .set({
                    status: "APPROVED",
                    payload: {
                      ...approvalRow.payload,
                      subject: input.subject,
                      body: input.body,
                    },
                    decidedBy: input.decidedBy,
                    decidedAt: input.now,
                    updatedAt: input.now,
                  })
                  .where(eq(approvals.id, input.approvalId));

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: input.decidedBy,
                    type: input.event.type,
                    payload: input.event.payload,
                    createdAt: input.event.createdAt,
                  },
                ]);

                return { kind: "ok" } as const;
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Approval",
                id: input.approvalId,
              }),
            );
          }

          if (result.kind === "claim_state") {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} is not waiting for a client email (${result.state})`,
                reason: "CLAIM_NOT_DOCS_PENDING",
              }),
            );
          }

          if (result.kind === "conflict") {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} cannot move from ${result.from} to ${result.to}`,
                reason: "INVALID_STATE_TRANSITION",
              }),
            );
          }

          if (result.kind === "already") {
            return {
              applied: false as const,
              reason: "ALREADY_DECIDED" as const,
              decision: result.decision,
            };
          }

          return { applied: true as const };
        }),

      rejectEmail: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: (): Promise<DecisionTransactionResult> =>
              db.transaction(async (tx) => {
                const [approvalRow] = await tx
                  .select({
                    id: approvals.id,
                    status: approvals.status,
                  })
                  .from(approvals)
                  .where(
                    and(
                      eq(approvals.id, input.approvalId),
                      eq(approvals.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (!approvalRow) {
                  return { kind: "not_found" } as const;
                }

                const decision = toDecision(approvalRow.status);

                if (decision !== null) {
                  return { kind: "already", decision } as const;
                }

                const [claimRow] = await tx
                  .select({ state: claims.state })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (!claimRow) {
                  return { kind: "not_found" } as const;
                }

                if (claimRow.state !== "DOCS_PENDING") {
                  return {
                    kind: "claim_state",
                    state: claimRow.state,
                  } as const;
                }

                if (
                  !canTransitionClaimState("DOCS_PENDING", "NEEDS_HUMAN")
                ) {
                  return {
                    kind: "conflict",
                    from: "DOCS_PENDING",
                    to: "NEEDS_HUMAN",
                  } as const;
                }

                await tx
                  .update(approvals)
                  .set({
                    status: "REJECTED",
                    reason: input.reason,
                    decidedBy: input.decidedBy,
                    decidedAt: input.now,
                    updatedAt: input.now,
                  })
                  .where(eq(approvals.id, input.approvalId));

                const [updated] = await tx
                  .update(claims)
                  .set({
                    state: "NEEDS_HUMAN",
                    version: sql`${claims.version} + 1`,
                    updatedAt: input.now,
                  })
                  .where(
                    and(
                      eq(claims.id, input.claimId),
                      eq(claims.state, "DOCS_PENDING"),
                    ),
                  )
                  .returning({ version: claims.version });

                if (!updated) {
                  return {
                    kind: "conflict",
                    from: "DOCS_PENDING",
                    to: "NEEDS_HUMAN",
                  } as const;
                }

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: input.decidedBy,
                    type: input.event.type,
                    payload: input.event.payload,
                    createdAt: input.event.createdAt,
                  },
                ]);

                await appendCaseEvents(tx, [
                  {
                    id: randomUUID(),
                    claimId: input.claimId,
                    actor: input.decidedBy,
                    type: "CLAIM_STATE_CHANGED",
                    payload: {
                      from: "DOCS_PENDING",
                      to: "NEEDS_HUMAN",
                      version: updated.version,
                    },
                    createdAt: input.now,
                  },
                ]);

                return { kind: "ok" } as const;
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Approval",
                id: input.approvalId,
              }),
            );
          }

          if (result.kind === "claim_state") {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} is not waiting for a client email (${result.state})`,
                reason: "CLAIM_NOT_DOCS_PENDING",
              }),
            );
          }

          if (result.kind === "conflict") {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} cannot move from ${result.from} to ${result.to}`,
                reason: "INVALID_STATE_TRANSITION",
              }),
            );
          }

          if (result.kind === "already") {
            return {
              applied: false as const,
              reason: "ALREADY_DECIDED" as const,
              decision: result.decision,
            };
          }

          return { applied: true as const };
        }),
    } satisfies ApprovalRepositoryShape;
  }),
);
