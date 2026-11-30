import { createHash, randomUUID } from "node:crypto";

import { Effect } from "effect";

import { InsurerGateway } from "@/features/insurer";
import {
  ConflictError,
  InternalError,
  NotFoundError,
  type AppError,
} from "@/lib/errors";

import {
  CLAIM_SUBMIT_APPROVAL_TYPE,
  SUBMISSION_IDEMPOTENCY_PREFIX,
  SUBMISSION_JOB_KEY_PREFIX,
  SUBMISSION_MAX_ATTEMPTS,
  claimSubmitPayloadSchema,
} from "../../domain/claim-submission";
import { DocumentStorage } from "../ports/document-storage";
import { SubmissionRepository } from "../ports/submission-repository";

export type ApproveSubmissionResult =
  | { status: "APPROVED"; submissionId: string; jobId: string }
  | {
      status: "ALREADY_DECIDED";
      decision: "APPROVED" | "REJECTED";
    }
  | { status: "ALREADY_QUEUED" };

/**
 * The human gate. Approving writes the submission row and the `submit-claim`
 * job in one transaction. The gateway is called by the worker, never here.
 */
export const approveSubmission = Effect.fn("approveSubmission")(
  function* (input: {
    claimId: string;
    approvalId: string;
    simulateOutage: boolean;
    actor: string;
    now: Date;
  }): Effect.fn.Return<
    ApproveSubmissionResult,
    AppError,
    SubmissionRepository | DocumentStorage | InsurerGateway
  > {
    const repository = yield* SubmissionRepository;
    const storage = yield* DocumentStorage;
    const gateway = yield* InsurerGateway;

    const loaded = yield* repository.loadForDecision({
      claimId: input.claimId,
      approvalId: input.approvalId,
    });

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({
          resource: "Approval",
          id: input.approvalId,
        }),
      );
    }

    if (loaded.approval.type !== CLAIM_SUBMIT_APPROVAL_TYPE) {
      return yield* Effect.fail(
        new ConflictError({
          message: `Approval ${input.approvalId} is not a submission approval`,
          reason: "APPROVAL_TYPE_MISMATCH",
        }),
      );
    }

    if (loaded.approval.status !== "PENDING") {
      return {
        status: "ALREADY_DECIDED",
        decision: loaded.approval.status,
      } as const;
    }

    if (loaded.claim.state !== "AWAITING_APPROVAL") {
      return yield* Effect.fail(
        new ConflictError({
          message: `Claim ${input.claimId} is not waiting for submission approval (${loaded.claim.state})`,
          reason: "CLAIM_NOT_AWAITING_APPROVAL",
        }),
      );
    }

    const payload = claimSubmitPayloadSchema.safeParse(loaded.approval.payload);

    if (!payload.success) {
      return yield* Effect.fail(
        new InternalError({
          message: "The stored submission approval is invalid",
        }),
      );
    }

    if (loaded.formDocument === null) {
      return yield* Effect.fail(
        new ConflictError({
          message: `Claim ${input.claimId} has no generated claim form`,
          reason: "FORM_MISSING",
        }),
      );
    }

    const bytes = yield* storage.read(loaded.formDocument.storageKey);
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    if (sha256 !== payload.data.sha256) {
      return yield* Effect.fail(
        new ConflictError({
          message:
            "The claim form changed after the approval was requested. Reject the approval and regenerate the form.",
          reason: "FORM_CHANGED_SINCE_APPROVAL",
        }),
      );
    }

    const submissionId = randomUUID();
    const jobId = randomUUID();
    const resubmission = loaded.submission?.status === "FAILED";
    const attemptSuffix = resubmission ? `:${input.approvalId}` : "";
    const idempotencyKey = `${SUBMISSION_IDEMPOTENCY_PREFIX}:${input.claimId}${attemptSuffix}`;
    const jobKey = `${SUBMISSION_JOB_KEY_PREFIX}:${input.claimId}${attemptSuffix}`;

    const result = yield* repository.approveSubmission({
      claimId: input.claimId,
      approvalId: input.approvalId,
      submissionId,
      gateway: gateway.name,
      idempotencyKey,
      formDocumentId: loaded.formDocument.id,
      formSha256: sha256,
      simulateOutage: input.simulateOutage,
      decidedBy: input.actor,
      now: input.now,
      job: {
        id: jobId,
        step: "submit-claim",
        payload: { claimId: input.claimId },
        idempotencyKey: jobKey,
        maxAttempts: SUBMISSION_MAX_ATTEMPTS,
      },
      event: {
        id: randomUUID(),
        type: "CLAIM_SUBMIT_APPROVED",
        payload: {
          approvalId: input.approvalId,
          submissionId,
          jobId,
          idempotencyKey,
          simulateOutage: input.simulateOutage,
          documentId: loaded.formDocument.id,
          sha256,
        },
        createdAt: input.now,
      },
    });

    if (!result.applied) {
      if (result.reason === "ALREADY_QUEUED") {
        return { status: "ALREADY_QUEUED" } as const;
      }

      return {
        status: "ALREADY_DECIDED",
        decision: result.decision,
      } as const;
    }

    return {
      status: "APPROVED",
      submissionId: result.submissionId,
      jobId: result.jobId,
    } as const;
  },
);
