import { randomUUID } from "node:crypto";

import { Effect } from "effect";
import type { z } from "zod";

import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type AppError,
} from "@/lib/errors";

import { rejectReasonSchema } from "../../domain/approval";
import { CLAIM_SUBMIT_APPROVAL_TYPE } from "../../domain/claim-submission";
import { SubmissionRepository } from "../ports/submission-repository";

function fieldsFromIssues(
  issues: z.ZodError["issues"],
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};

  for (const issue of issues) {
    const key = issue.path[0];

    if (typeof key === "string") {
      fields[key] = [...(fields[key] ?? []), issue.message];
    }
  }

  return fields;
}

export type RejectSubmissionResult =
  | { status: "REJECTED" }
  | {
      status: "ALREADY_DECIDED";
      decision: "APPROVED" | "REJECTED";
    };

/**
 * Rejection stops the claim at NEEDS_HUMAN. No submission row and no job are
 * written. The resume edge belongs to Slice 14.
 */
export const rejectSubmission = Effect.fn("rejectSubmission")(
  function* (input: {
    claimId: string;
    approvalId: string;
    reason: string;
    actor: string;
    now: Date;
  }): Effect.fn.Return<
    RejectSubmissionResult,
    AppError,
    SubmissionRepository
  > {
    const repository = yield* SubmissionRepository;

    const parsed = rejectReasonSchema.safeParse(input.reason);

    if (!parsed.success) {
      return yield* Effect.fail(
        new ValidationError({
          message: "Enter a reason for the rejection.",
          fields: fieldsFromIssues(parsed.error.issues),
        }),
      );
    }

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

    const result = yield* repository.rejectSubmission({
      claimId: input.claimId,
      approvalId: input.approvalId,
      reason: parsed.data,
      decidedBy: input.actor,
      now: input.now,
      event: {
        id: randomUUID(),
        type: "CLAIM_SUBMIT_REJECTED",
        payload: {
          approvalId: input.approvalId,
          reason: parsed.data,
        },
        createdAt: input.now,
      },
    });

    if (!result.applied) {
      return {
        status: "ALREADY_DECIDED",
        decision: result.decision,
      } as const;
    }

    return { status: "REJECTED" } as const;
  },
);
