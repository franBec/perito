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
import { ApprovalRepository } from "../ports/approval-repository";

const APPROVAL_TYPE = "EMAIL_SEND";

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

export type RejectClientEmailResult =
  | { status: "REJECTED" }
  | {
      status: "ALREADY_DECIDED";
      decision: "APPROVED" | "REJECTED";
    };

export const rejectClientEmail = Effect.fn("rejectClientEmail")(
  function* (input: {
    claimId: string;
    approvalId: string;
    reason: string;
    actor: string;
    now: Date;
  }): Effect.fn.Return<
    RejectClientEmailResult,
    AppError,
    ApprovalRepository
  > {
    const repository = yield* ApprovalRepository;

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

    if (loaded.approval.type !== APPROVAL_TYPE) {
      return yield* Effect.fail(
        new ConflictError({
          message: `Approval ${input.approvalId} is not a client email approval`,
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

    if (loaded.claim.state !== "DOCS_PENDING") {
      return yield* Effect.fail(
        new ConflictError({
          message: `Claim ${input.claimId} is not waiting for a client email (${loaded.claim.state})`,
          reason: "CLAIM_NOT_DOCS_PENDING",
        }),
      );
    }

    const result = yield* repository.rejectEmail({
      claimId: input.claimId,
      approvalId: input.approvalId,
      reason: parsed.data,
      decidedBy: input.actor,
      now: input.now,
      event: {
        id: randomUUID(),
        type: "CLIENT_EMAIL_REJECTED",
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
