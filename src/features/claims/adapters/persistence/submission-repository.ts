import { randomUUID } from "node:crypto";

import { and, desc, eq, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  approvals,
  claims,
  documents,
  escalations,
  formFields,
  jobs,
  policies,
  submissions,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import {
  ConflictError,
  DatabaseError,
  NotFoundError,
  type AppError,
} from "@/lib/errors";

import {
  SubmissionRepository,
  type SubmissionRepositoryShape,
} from "../../application/ports/submission-repository";
import type { ApprovalStatus } from "../../domain/approval";
import {
  CLAIM_SUBMIT_APPROVAL_TYPE,
  submissionFailureReasonLabel,
} from "../../domain/claim-submission";
import { appendCaseEvents } from "./case-event-log";

function toDecision(status: ApprovalStatus): "APPROVED" | "REJECTED" | null {
  return status === "PENDING" ? null : status;
}

function isDomainError(cause: unknown): cause is AppError {
  return cause instanceof NotFoundError || cause instanceof ConflictError;
}

export const SubmissionRepositoryLive = Layer.effect(
  SubmissionRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      loadForRequest: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [claimRow] = await db
              .select({
                id: claims.id,
                state: claims.state,
                version: claims.version,
              })
              .from(claims)
              .where(eq(claims.id, claimId))
              .limit(1);

            if (claimRow === undefined) {
              return null;
            }

            const [formDocumentRow] = await db
              .select({
                id: documents.id,
                filename: documents.filename,
                mime: documents.mime,
                sizeBytes: documents.sizeBytes,
                storageKey: documents.storageKey,
              })
              .from(documents)
              .where(
                and(
                  eq(documents.claimId, claimId),
                  eq(documents.kind, "CLAIM_FORM"),
                ),
              )
              .limit(1);

            const fieldRows = await db
              .select({
                fieldKey: formFields.fieldKey,
                required: formFields.required,
                value: formFields.value,
              })
              .from(formFields)
              .where(eq(formFields.claimId, claimId));

            const missingRequiredFieldKeys = fieldRows
              .filter((row) => row.required && row.value === null)
              .map((row) => row.fieldKey);

            const [approvalRow] = await db
              .select({ id: approvals.id, status: approvals.status })
              .from(approvals)
              .where(
                and(
                  eq(approvals.claimId, claimId),
                  eq(approvals.type, CLAIM_SUBMIT_APPROVAL_TYPE),
                ),
              )
              .orderBy(desc(approvals.createdAt), desc(approvals.id))
              .limit(1);

            const [approvalCountRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(approvals)
              .where(
                and(
                  eq(approvals.claimId, claimId),
                  eq(approvals.type, CLAIM_SUBMIT_APPROVAL_TYPE),
                ),
              );

            return {
              claim: claimRow,
              formDocument: formDocumentRow ?? null,
              fieldCount: fieldRows.length,
              missingRequiredFieldKeys,
              existingApproval: approvalRow ?? null,
              approvalCount: approvalCountRow?.value ?? 0,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      createSubmissionApproval: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async () => {
              return await db.transaction(async (tx) => {
                const [claimRow] = await tx
                  .select({ state: claims.state, version: claims.version })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (claimRow === undefined) {
                  return { kind: "not_ready" } as const;
                }

                if (claimRow.state !== "FORM_FILLED") {
                  return { kind: "not_ready" } as const;
                }

                const inserted = await tx
                  .insert(approvals)
                  .values({
                    id: input.approvalId,
                    claimId: input.claimId,
                    type: CLAIM_SUBMIT_APPROVAL_TYPE,
                    status: "PENDING",
                    payload: input.payload,
                    idempotencyKey: input.idempotencyKey,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })
                  .onConflictDoNothing()
                  .returning({ id: approvals.id });

                if (inserted.length === 0) {
                  return { kind: "already" } as const;
                }

                const [updated] = await tx
                  .update(claims)
                  .set({
                    state: "AWAITING_APPROVAL",
                    version: sql`${claims.version} + 1`,
                    updatedAt: input.now,
                  })
                  .where(
                    and(
                      eq(claims.id, input.claimId),
                      eq(claims.state, "FORM_FILLED"),
                    ),
                  )
                  .returning({ version: claims.version });

                if (updated === undefined) {
                  throw new ConflictError({
                    message: `Claim ${input.claimId} left FORM_FILLED before the submission approval committed`,
                    reason: "INVALID_STATE_TRANSITION",
                  });
                }

                await appendCaseEvents(tx, [
                  {
                    id: randomUUID(),
                    claimId: input.claimId,
                    actor: input.actor,
                    type: "CLAIM_STATE_CHANGED",
                    payload: {
                      from: "FORM_FILLED",
                      to: "AWAITING_APPROVAL",
                      version: updated.version,
                    },
                    createdAt: input.now,
                  },
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: input.actor,
                    type: input.event.type,
                    payload: input.event.payload,
                    createdAt: input.event.createdAt,
                  },
                ]);

                return { kind: "created" } as const;
              });
            },
            catch: (cause) =>
              isDomainError(cause) ? cause : new DatabaseError({ cause }),
          });

          if (result.kind === "not_ready") {
            return {
              created: false as const,
              reason: "NOT_READY" as const,
            };
          }

          if (result.kind === "already") {
            return {
              created: false as const,
              reason: "ALREADY_REQUESTED" as const,
            };
          }

          return {
            created: true as const,
            approvalId: input.approvalId,
          };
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

            if (approvalRow === undefined) {
              return null;
            }

            const [claimRow] = await db
              .select({ id: claims.id, state: claims.state })
              .from(claims)
              .where(eq(claims.id, input.claimId))
              .limit(1);

            if (claimRow === undefined) {
              return null;
            }

            const [formDocumentRow] = await db
              .select({
                id: documents.id,
                filename: documents.filename,
                mime: documents.mime,
                sizeBytes: documents.sizeBytes,
                storageKey: documents.storageKey,
              })
              .from(documents)
              .where(
                and(
                  eq(documents.claimId, input.claimId),
                  eq(documents.kind, "CLAIM_FORM"),
                ),
              )
              .limit(1);

            const [submissionRow] = await db
              .select({
                id: submissions.id,
                status: submissions.status,
              })
              .from(submissions)
              .where(eq(submissions.claimId, input.claimId))
              .limit(1);

            return {
              claim: claimRow,
              approval: approvalRow,
              formDocument: formDocumentRow ?? null,
              submission: submissionRow ?? null,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      approveSubmission: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async () => {
              return await db.transaction(async (tx) => {
                const [approvalRow] = await tx
                  .select({ id: approvals.id, status: approvals.status })
                  .from(approvals)
                  .where(
                    and(
                      eq(approvals.id, input.approvalId),
                      eq(approvals.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (approvalRow === undefined) {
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

                if (claimRow === undefined) {
                  return { kind: "not_found" } as const;
                }

                if (claimRow.state !== "AWAITING_APPROVAL") {
                  throw new ConflictError({
                    message: `Claim ${input.claimId} is not waiting for submission approval (${claimRow.state})`,
                    reason: "CLAIM_NOT_AWAITING_APPROVAL",
                  });
                }

                const insertedSubmission = await tx
                  .insert(submissions)
                  .values({
                    id: input.submissionId,
                    claimId: input.claimId,
                    approvalId: input.approvalId,
                    gateway: input.gateway,
                    status: "PENDING",
                    idempotencyKey: input.idempotencyKey,
                    formDocumentId: input.formDocumentId,
                    formSha256: input.formSha256,
                    simulateOutage: input.simulateOutage,
                    attempts: 0,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })
                  .onConflictDoNothing()
                  .returning({ id: submissions.id });

                let submissionId = input.submissionId;

                if (insertedSubmission.length === 0) {
                  const [existing] = await tx
                    .select({ id: submissions.id, status: submissions.status })
                    .from(submissions)
                    .where(eq(submissions.claimId, input.claimId))
                    .for("update");

                  if (existing === undefined || existing.status !== "FAILED") {
                    return { kind: "already_queued" } as const;
                  }

                  // Resubmission after a terminal failure reuses the single
                  // claim row. The approval, the pinned hash and the keys all
                  // move forward; the attempt count stays cumulative.
                  await tx
                    .update(submissions)
                    .set({
                      approvalId: input.approvalId,
                      gateway: input.gateway,
                      status: "PENDING",
                      idempotencyKey: input.idempotencyKey,
                      formDocumentId: input.formDocumentId,
                      formSha256: input.formSha256,
                      simulateOutage: input.simulateOutage,
                      reference: null,
                      lastError: null,
                      submittedAt: null,
                      updatedAt: input.now,
                    })
                    .where(eq(submissions.id, existing.id));

                  submissionId = existing.id;
                }

                await tx
                  .update(approvals)
                  .set({
                    status: "APPROVED",
                    decidedBy: input.decidedBy,
                    decidedAt: input.now,
                    updatedAt: input.now,
                  })
                  .where(eq(approvals.id, input.approvalId));

                const insertedJob = await tx
                  .insert(jobs)
                  .values({
                    id: input.job.id,
                    claimId: input.claimId,
                    step: input.job.step,
                    payload: input.job.payload,
                    status: "PENDING",
                    attempts: 0,
                    maxAttempts: input.job.maxAttempts,
                    runAfter: input.now,
                    idempotencyKey: input.job.idempotencyKey,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })
                  .onConflictDoNothing({ target: jobs.idempotencyKey })
                  .returning({ id: jobs.id });

                if (insertedJob.length === 0) {
                  throw new ConflictError({
                    message: `A submission job already exists for claim ${input.claimId}`,
                    reason: "SUBMISSION_JOB_EXISTS",
                  });
                }

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: input.decidedBy,
                    type: input.event.type,
                    payload: {
                      ...input.event.payload,
                      submissionId,
                    },
                    createdAt: input.event.createdAt,
                  },
                ]);

                return { kind: "ok", submissionId } as const;
              });
            },
            catch: (cause) =>
              isDomainError(cause) ? cause : new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Approval",
                id: input.approvalId,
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

          if (result.kind === "already_queued") {
            return {
              applied: false as const,
              reason: "ALREADY_QUEUED" as const,
            };
          }

          return {
            applied: true as const,
            submissionId: result.submissionId,
            jobId: input.job.id,
          };
        }),

      rejectSubmission: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async () => {
              return await db.transaction(async (tx) => {
                const [approvalRow] = await tx
                  .select({ id: approvals.id, status: approvals.status })
                  .from(approvals)
                  .where(
                    and(
                      eq(approvals.id, input.approvalId),
                      eq(approvals.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (approvalRow === undefined) {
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

                if (claimRow === undefined) {
                  return { kind: "not_found" } as const;
                }

                if (claimRow.state !== "AWAITING_APPROVAL") {
                  throw new ConflictError({
                    message: `Claim ${input.claimId} is not waiting for submission approval (${claimRow.state})`,
                    reason: "CLAIM_NOT_AWAITING_APPROVAL",
                  });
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
                      eq(claims.state, "AWAITING_APPROVAL"),
                    ),
                  )
                  .returning({ version: claims.version });

                if (updated === undefined) {
                  throw new ConflictError({
                    message: `Claim ${input.claimId} left AWAITING_APPROVAL before the rejection committed`,
                    reason: "INVALID_STATE_TRANSITION",
                  });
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
                  {
                    id: randomUUID(),
                    claimId: input.claimId,
                    actor: input.decidedBy,
                    type: "CLAIM_STATE_CHANGED",
                    payload: {
                      from: "AWAITING_APPROVAL",
                      to: "NEEDS_HUMAN",
                      version: updated.version,
                    },
                    createdAt: input.now,
                  },
                ]);

                await tx
                  .insert(escalations)
                  .values({
                    id: randomUUID(),
                    claimId: input.claimId,
                    runId: null,
                    reason: "SUBMISSION_REJECTED",
                    detail: `The advisor rejected the submission: ${input.reason}`,
                    status: "OPEN",
                    assignedTo: null,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })
                  .onConflictDoNothing();

                return { kind: "ok" } as const;
              });
            },
            catch: (cause) =>
              isDomainError(cause) ? cause : new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Approval",
                id: input.approvalId,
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

      loadForSubmit: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [row] = await db
              .select({
                id: claims.id,
                state: claims.state,
                policyNumber: policies.policyNumber,
              })
              .from(claims)
              .leftJoin(policies, eq(claims.policyId, policies.id))
              .where(eq(claims.id, claimId))
              .limit(1);

            if (row === undefined) {
              return null;
            }

            const [submissionRow] = await db
              .select({
                id: submissions.id,
                status: submissions.status,
                idempotencyKey: submissions.idempotencyKey,
                formDocumentId: submissions.formDocumentId,
                formSha256: submissions.formSha256,
                simulateOutage: submissions.simulateOutage,
                attempts: submissions.attempts,
              })
              .from(submissions)
              .where(eq(submissions.claimId, claimId))
              .limit(1);

            const [formDocumentRow] =
              submissionRow === undefined
                ? []
                : await db
                    .select({
                      id: documents.id,
                      filename: documents.filename,
                      mime: documents.mime,
                      sizeBytes: documents.sizeBytes,
                      storageKey: documents.storageKey,
                    })
                    .from(documents)
                    .where(
                      and(
                        eq(documents.claimId, claimId),
                        eq(documents.id, submissionRow.formDocumentId),
                        eq(documents.kind, "CLAIM_FORM"),
                      ),
                    )
                    .limit(1);

            return {
              claim: {
                id: row.id,
                state: row.state,
                policyNumber: row.policyNumber ?? null,
              },
              submission: submissionRow ?? null,
              formDocument: formDocumentRow ?? null,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      recordAttempt: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async () => {
              return await db.transaction(async (tx) => {
                const [row] = await tx
                  .select({
                    status: submissions.status,
                    attempts: submissions.attempts,
                  })
                  .from(submissions)
                  .where(
                    and(
                      eq(submissions.id, input.submissionId),
                      eq(submissions.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (row === undefined) {
                  return { kind: "not_found" } as const;
                }

                if (row.status === "SUBMITTED") {
                  return { kind: "already_submitted" } as const;
                }

                if (row.status === "FAILED") {
                  return { kind: "already_failed" } as const;
                }

                const [updated] = await tx
                  .update(submissions)
                  .set({
                    attempts: sql`${submissions.attempts} + 1`,
                    updatedAt: input.now,
                  })
                  .where(eq(submissions.id, input.submissionId))
                  .returning({ attempts: submissions.attempts });

                if (updated === undefined) {
                  throw new ConflictError({
                    message: `Submission ${input.submissionId} disappeared during the attempt`,
                    reason: "SUBMISSION_MISSING",
                  });
                }

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: "worker",
                    type: input.event.type,
                    payload: {
                      ...input.event.payload,
                      attempt: updated.attempts,
                    },
                    createdAt: input.event.createdAt,
                  },
                ]);

                return { kind: "ok", attempt: updated.attempts } as const;
              });
            },
            catch: (cause) =>
              isDomainError(cause) ? cause : new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Submission",
                id: input.submissionId,
              }),
            );
          }

          if (result.kind === "already_submitted") {
            return {
              recorded: false as const,
              reason: "ALREADY_SUBMITTED" as const,
            };
          }

          if (result.kind === "already_failed") {
            return {
              recorded: false as const,
              reason: "ALREADY_FAILED" as const,
            };
          }

          return { recorded: true as const, attempt: result.attempt };
        }),

      recordSuccess: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async () => {
              return await db.transaction(async (tx) => {
                const [submissionRow] = await tx
                  .select({ status: submissions.status })
                  .from(submissions)
                  .where(
                    and(
                      eq(submissions.id, input.submissionId),
                      eq(submissions.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (submissionRow === undefined) {
                  return { kind: "not_found" } as const;
                }

                if (submissionRow.status === "SUBMITTED") {
                  return { kind: "already" } as const;
                }

                const [claimRow] = await tx
                  .select({ state: claims.state })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (claimRow === undefined) {
                  return { kind: "not_found" } as const;
                }

                await tx
                  .update(submissions)
                  .set({
                    status: "SUBMITTED",
                    reference: input.reference,
                    gateway: input.gateway,
                    submittedAt: input.submittedAt,
                    lastError: null,
                    updatedAt: input.now,
                  })
                  .where(eq(submissions.id, input.submissionId));

                let stateChanged = false;

                if (claimRow.state === "AWAITING_APPROVAL") {
                  const [updated] = await tx
                    .update(claims)
                    .set({
                      state: "SUBMITTED",
                      version: sql`${claims.version} + 1`,
                      updatedAt: input.now,
                    })
                    .where(
                      and(
                        eq(claims.id, input.claimId),
                        eq(claims.state, "AWAITING_APPROVAL"),
                      ),
                    )
                    .returning({ version: claims.version });

                  if (updated === undefined) {
                    throw new ConflictError({
                      message: `Claim ${input.claimId} left AWAITING_APPROVAL before the receipt committed`,
                      reason: "INVALID_STATE_TRANSITION",
                    });
                  }

                  stateChanged = true;

                  await appendCaseEvents(tx, [
                    {
                      id: randomUUID(),
                      claimId: input.claimId,
                      actor: "worker",
                      type: "CLAIM_STATE_CHANGED",
                      payload: {
                        from: "AWAITING_APPROVAL",
                        to: "SUBMITTED",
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
                    payload: {
                      ...input.event.payload,
                      stateChanged,
                    },
                    createdAt: input.event.createdAt,
                  },
                ]);

                return { kind: "ok", stateChanged } as const;
              });
            },
            catch: (cause) =>
              isDomainError(cause) ? cause : new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Submission",
                id: input.submissionId,
              }),
            );
          }

          if (result.kind === "already") {
            return {
              applied: false as const,
              reason: "ALREADY_SUBMITTED" as const,
            };
          }

          return {
            applied: true as const,
            stateChanged: result.stateChanged,
          };
        }),

      recordFailure: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async () => {
              return await db.transaction(async (tx) => {
                const [submissionRow] = await tx
                  .select({ status: submissions.status })
                  .from(submissions)
                  .where(
                    and(
                      eq(submissions.id, input.submissionId),
                      eq(submissions.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (submissionRow === undefined) {
                  return { kind: "not_found" } as const;
                }

                if (submissionRow.status === "SUBMITTED") {
                  return { kind: "already_submitted" } as const;
                }

                if (submissionRow.status === "FAILED") {
                  return { kind: "already_failed" } as const;
                }

                const [claimRow] = await tx
                  .select({ state: claims.state })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (claimRow === undefined) {
                  return { kind: "not_found" } as const;
                }

                const status = input.terminal ? "FAILED" : "RETRYING";

                await tx
                  .update(submissions)
                  .set({
                    status,
                    lastError: input.message,
                    updatedAt: input.now,
                  })
                  .where(eq(submissions.id, input.submissionId));

                let stateChanged = false;

                if (input.terminal && claimRow.state === "AWAITING_APPROVAL") {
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
                        eq(claims.state, "AWAITING_APPROVAL"),
                      ),
                    )
                    .returning({ version: claims.version });

                  if (updated === undefined) {
                    throw new ConflictError({
                      message: `Claim ${input.claimId} left AWAITING_APPROVAL before the failure committed`,
                      reason: "INVALID_STATE_TRANSITION",
                    });
                  }

                  stateChanged = true;

                  await appendCaseEvents(tx, [
                    {
                      id: randomUUID(),
                      claimId: input.claimId,
                      actor: "worker",
                      type: "CLAIM_STATE_CHANGED",
                      payload: {
                        from: "AWAITING_APPROVAL",
                        to: "NEEDS_HUMAN",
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
                    payload: {
                      ...input.event.payload,
                      attempt: input.attempt,
                      reason: input.reason,
                      message: input.message,
                      terminal: input.terminal,
                      stateChanged,
                    },
                    createdAt: input.event.createdAt,
                  },
                ]);

                if (input.terminal && stateChanged) {
                  await tx
                    .insert(escalations)
                    .values({
                      id: randomUUID(),
                      claimId: input.claimId,
                      runId: null,
                      reason: "SUBMISSION_FAILED",
                      detail: submissionFailureReasonLabel(input.reason),
                      status: "OPEN",
                      assignedTo: null,
                      createdAt: input.now,
                      updatedAt: input.now,
                    })
                    .onConflictDoNothing();
                }

                return { kind: "ok", status, stateChanged } as const;
              });
            },
            catch: (cause) =>
              isDomainError(cause) ? cause : new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Submission",
                id: input.submissionId,
              }),
            );
          }

          if (result.kind === "already_submitted") {
            return {
              applied: false as const,
              reason: "ALREADY_SUBMITTED" as const,
            };
          }

          if (result.kind === "already_failed") {
            return {
              applied: false as const,
              reason: "ALREADY_FAILED" as const,
            };
          }

          return {
            applied: true as const,
            status: result.status,
            stateChanged: result.stateChanged,
          };
        }),
    } satisfies SubmissionRepositoryShape;
  }),
);
