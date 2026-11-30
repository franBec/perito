import { createHash, randomUUID } from "node:crypto";

import { Effect } from "effect";

import { InsurerGateway } from "@/features/insurer";
import {
  InternalError,
  NotFoundError,
  type AppError,
} from "@/lib/errors";

import type { SubmissionFailureReason } from "../../domain/claim-submission";
import { DocumentStorage } from "../ports/document-storage";
import {
  SubmissionRepository,
  type RecordFailureResult,
} from "../ports/submission-repository";

export type SubmitClaimResult =
  | {
      status: "SUBMITTED";
      reference: string;
      attempts: number;
      stateChanged: boolean;
    }
  | { status: "ALREADY_SUBMITTED" }
  | { status: "ALREADY_FAILED" }
  | { status: "NOT_AWAITING_SUBMISSION" };

/**
 * The worker step. It reads the pinned PDF, calls the mock gateway with the
 * durable idempotency key and records exactly one receipt. A duplicate delivery
 * is a no-op; a transient failure keeps the claim at AWAITING_APPROVAL and lets
 * the job retry.
 */
export const submitClaim = Effect.fn("submitClaim")(
  function* (input: {
    claimId: string;
    attempt: number;
    maxAttempts: number;
    now: Date;
  }): Effect.fn.Return<
    SubmitClaimResult,
    AppError,
    SubmissionRepository | DocumentStorage | InsurerGateway
  > {
    const repository = yield* SubmissionRepository;
    const storage = yield* DocumentStorage;
    const gateway = yield* InsurerGateway;

    const loaded = yield* repository.loadForSubmit(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (loaded.submission === null) {
      return yield* Effect.fail(
        new InternalError({
          message: "The submission record is missing.",
        }),
      );
    }

    const submission = loaded.submission;

    if (submission.status === "SUBMITTED") {
      return { status: "ALREADY_SUBMITTED" } as const;
    }

    if (submission.status === "FAILED") {
      return { status: "ALREADY_FAILED" } as const;
    }

    if (loaded.claim.state !== "AWAITING_APPROVAL") {
      return { status: "NOT_AWAITING_SUBMISSION" } as const;
    }

    const failTerminal = (
      reason: SubmissionFailureReason,
      message: string,
      attempt: number,
    ) =>
      repository
        .recordFailure({
          claimId: input.claimId,
          submissionId: submission.id,
          attempt,
          reason,
          message,
          terminal: true,
          now: input.now,
          event: {
            id: randomUUID(),
            type: "SUBMISSION_FAILED",
            payload: {
              submissionId: submission.id,
              reason,
              message,
            },
            createdAt: input.now,
          },
        })
        .pipe(
          Effect.andThen(
            Effect.fail(new InternalError({ message })),
          ),
        );

    if (loaded.formDocument === null) {
      return yield* failTerminal(
        "FORM_MISSING",
        "The claim form is missing.",
        submission.attempts,
      );
    }

    const formDocument = loaded.formDocument;
    const bytes = yield* storage
      .read(formDocument.storageKey)
      .pipe(
        Effect.catchEager((error: AppError) =>
          failTerminal(
            "FORM_READ_FAILED",
            error.message || "The claim form could not be read.",
            submission.attempts,
          ),
        ),
      );
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    if (sha256 !== submission.formSha256) {
      return yield* failTerminal(
        "FORM_CHANGED",
        "The claim form changed after approval.",
        submission.attempts,
      );
    }

    const recorded = yield* repository.recordAttempt({
      claimId: input.claimId,
      submissionId: submission.id,
      now: input.now,
      event: {
        id: randomUUID(),
        type: "SUBMISSION_ATTEMPT",
        payload: {
          submissionId: submission.id,
          gateway: gateway.name,
          idempotencyKey: submission.idempotencyKey,
          simulateOutage: submission.simulateOutage,
          documentId: formDocument.id,
        },
        createdAt: input.now,
      },
    });

    if (!recorded.recorded) {
      return {
        status:
          recorded.reason === "ALREADY_SUBMITTED"
            ? "ALREADY_SUBMITTED"
            : "ALREADY_FAILED",
      } as const;
    }

    const attempt = recorded.attempt;

    const outcome = yield* gateway
      .submit({
        claimId: input.claimId,
        policyNumber: loaded.claim.policyNumber,
        formPdf: {
          filename: formDocument.filename,
          bytes,
        },
        idempotencyKey: submission.idempotencyKey,
        attempt,
        simulateOutage: submission.simulateOutage,
      })
      .pipe(
        Effect.map((receipt) => ({ ok: true as const, receipt })),
        Effect.catchEager((error: AppError) =>
          Effect.succeed({ ok: false as const, error }),
        ),
      );

    if (!outcome.ok) {
      const error = outcome.error;
      const terminal =
        error.retryable !== true || attempt >= input.maxAttempts;
      const reason: SubmissionFailureReason =
        error.retryable === true && terminal
          ? "RETRY_EXHAUSTED"
          : "INSURER_REJECTED";

      const failure: RecordFailureResult = yield* repository.recordFailure({
        claimId: input.claimId,
        submissionId: submission.id,
        attempt,
        reason,
        message: error.message,
        terminal,
        now: input.now,
        event: {
          id: randomUUID(),
          type: terminal ? "SUBMISSION_FAILED" : "SUBMISSION_RETRY",
          payload: {
            submissionId: submission.id,
            reason,
            message: error.message,
            retryable: error.retryable === true,
          },
          createdAt: input.now,
        },
      });

      if (
        !failure.applied &&
        failure.reason === "ALREADY_SUBMITTED"
      ) {
        return { status: "ALREADY_SUBMITTED" } as const;
      }

      return yield* Effect.fail(error);
    }

    const success = yield* repository.recordSuccess({
      claimId: input.claimId,
      submissionId: submission.id,
      reference: outcome.receipt.reference,
      gateway: gateway.name,
      submittedAt: input.now,
      now: input.now,
      event: {
        id: randomUUID(),
        type: "SUBMISSION_SUCCEEDED",
        payload: {
          submissionId: submission.id,
          reference: outcome.receipt.reference,
          gateway: gateway.name,
          attempts: attempt,
          submittedAt: input.now,
        },
        createdAt: input.now,
      },
    });

    if (!success.applied) {
      return { status: "ALREADY_SUBMITTED" } as const;
    }

    return {
      status: "SUBMITTED",
      reference: outcome.receipt.reference,
      attempts: attempt,
      stateChanged: success.stateChanged,
    } as const;
  },
);
