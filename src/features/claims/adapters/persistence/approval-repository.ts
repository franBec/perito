import { randomUUID } from "node:crypto";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  approvals,
  checklistItems,
  claims,
  clients,
  documents,
  escalations,
  outbox,
  policies,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import { ConflictError, DatabaseError, NotFoundError } from "@/lib/errors";

import {
  ApprovalRepository,
  type ApprovalRepositoryShape,
} from "../../application/ports/approval-repository";
import type { ApprovalQueueItemView } from "../../application/dto";
import {
  approvalQueueSlaHours,
  approvalQueueStale,
  approvalTypeLabel,
} from "../../domain/approval-queue";
import type { ApprovalStatus, ApprovalType } from "../../domain/approval";
import { claimStateLabel } from "../../domain/claim";
import { minutesSince, slaStateFor } from "../../domain/handover";
import {
  clientEmailPayloadSchema,
  type ClientEmailPayload,
} from "../../domain/client-email";
import { claimSubmitPayloadSchema } from "../../domain/claim-submission";
import type { ClaimState } from "../../domain/claim";
import { canTransitionClaimState } from "../../domain/transitions";
import { appendCaseEvents } from "./case-event-log";

type DecisionTransactionResult =
  | { kind: "not_found" }
  | { kind: "already"; decision: "APPROVED" | "REJECTED" }
  | { kind: "claim_state"; state: ClaimState }
  | { kind: "conflict"; from: ClaimState; to: ClaimState }
  | { kind: "ok" };

function toDecision(status: ApprovalStatus): "APPROVED" | "REJECTED" | null {
  return status === "PENDING" ? null : status;
}

function parseEmailPayload(payload: unknown): ClientEmailPayload | null {
  const parsed = clientEmailPayloadSchema.safeParse(payload);

  return parsed.success ? parsed.data : null;
}

function parseSubmissionPayload(payload: unknown): {
  documentId: string;
  sha256: string;
  fieldCount: number;
  templateVersion: string;
} | null {
  const parsed = claimSubmitPayloadSchema.safeParse(payload);

  return parsed.success ? parsed.data : null;
}

function shortHash(sha256: string): string {
  return `${sha256.slice(0, 12)}…`;
}

function approvalQueueItem(
  row: {
    approvalId: string;
    claimId: string;
    type: ApprovalType;
    payload: unknown;
    createdAt: Date;
    claimSummary: string | null;
    claimState: ClaimState;
    clientName: string | null;
    policyNumber: string | null;
  },
  documentsById: ReadonlyMap<string, string>,
): ApprovalQueueItemView | null {
  const slaHours = approvalQueueSlaHours(row.type);
  const ageMinutes = minutesSince(row.createdAt, new Date());
  const base = {
    approvalId: row.approvalId,
    claimId: row.claimId,
    claimSummary: row.claimSummary,
    clientName: row.clientName,
    policyNumber: row.policyNumber,
    claimState: row.claimState,
    claimStateLabel: claimStateLabel(row.claimState),
    type: row.type,
    typeLabel: approvalTypeLabel(row.type),
    createdAt: row.createdAt,
    ageMinutes,
    slaHours,
    slaState: slaStateFor(ageMinutes, slaHours),
    stale: approvalQueueStale({
      type: row.type,
      claimState: row.claimState,
    }),
  };

  if (row.type === "EMAIL_SEND") {
    const payload = parseEmailPayload(row.payload);

    if (payload === null) {
      return null;
    }

    return {
      ...base,
      email: {
        to: payload.to,
        subject: payload.subject,
        body: payload.body,
        missingItemKeys: payload.missingItemKeys,
      },
      submission: null,
    };
  }

  const payload = parseSubmissionPayload(row.payload);

  if (payload === null) {
    return null;
  }

  return {
    ...base,
    email: null,
    submission: {
      documentId: payload.documentId,
      filename: documentsById.get(payload.documentId) ?? null,
      sha256Short: shortHash(payload.sha256),
      fieldCount: payload.fieldCount,
      templateVersion: payload.templateVersion,
    },
  };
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

            const [approvalCountRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(approvals)
              .where(
                and(
                  eq(approvals.claimId, claimId),
                  eq(approvals.type, "EMAIL_SEND"),
                ),
              );

            return {
              claim: { id: claimRow.id, state: claimRow.state },
              client: clientRow,
              policyNumber: policyRow?.policyNumber ?? null,
              plate: policyRow?.plate ?? null,
              items,
              approvalCount: approvalCountRow?.value ?? 0,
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

                if (!canTransitionClaimState("DOCS_PENDING", "NEEDS_HUMAN")) {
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

                await tx
                  .insert(escalations)
                  .values({
                    id: randomUUID(),
                    claimId: input.claimId,
                    runId: null,
                    reason: "CLIENT_EMAIL_REJECTED",
                    detail: `The advisor rejected the client email: ${input.reason}`,
                    status: "OPEN",
                    assignedTo: null,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })
                  .onConflictDoNothing();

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

      listPending: () =>
        Effect.tryPromise({
          try: async (): Promise<ApprovalQueueItemView[]> => {
            const rows = await db
              .select({
                approvalId: approvals.id,
                claimId: approvals.claimId,
                type: approvals.type,
                payload: approvals.payload,
                createdAt: approvals.createdAt,
                claimSummary: claims.summary,
                claimState: claims.state,
                clientName: clients.name,
                policyNumber: policies.policyNumber,
              })
              .from(approvals)
              .innerJoin(claims, eq(approvals.claimId, claims.id))
              .leftJoin(clients, eq(claims.clientId, clients.id))
              .leftJoin(policies, eq(claims.policyId, policies.id))
              .where(
                and(eq(approvals.status, "PENDING"), eq(claims.isEval, false)),
              )
              .orderBy(asc(approvals.createdAt), asc(approvals.id));

            const formDocumentIds = rows.flatMap((row) => {
              if (row.type !== "CLAIM_SUBMIT") {
                return [];
              }

              const payload = parseSubmissionPayload(row.payload);

              return payload === null ? [] : [payload.documentId];
            });

            const documentRows =
              formDocumentIds.length === 0
                ? []
                : await db
                    .select({
                      id: documents.id,
                      filename: documents.filename,
                    })
                    .from(documents)
                    .where(inArray(documents.id, formDocumentIds));

            const documentsById = new Map(
              documentRows.map((document) => [document.id, document.filename]),
            );

            return rows.flatMap((row) => {
              const item = approvalQueueItem(row, documentsById);

              return item === null ? [] : [item];
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    } satisfies ApprovalRepositoryShape;
  }),
);
