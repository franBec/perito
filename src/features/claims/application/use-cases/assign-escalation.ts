import { Effect } from "effect";

import { ConflictError, NotFoundError, type AppError } from "@/lib/errors";

import { HandoverRepository } from "../ports/handover-repository";

export type AssignEscalationResult =
  { status: "ASSIGNED" } | { status: "ALREADY_RESOLVED" };

export const assignEscalation = Effect.fn("assignEscalation")(
  function* (input: {
    claimId: string;
    escalationId: string;
    assignee: string;
    actor: string;
    now: Date;
  }): Effect.fn.Return<AssignEscalationResult, AppError, HandoverRepository> {
    const repository = yield* HandoverRepository;

    const result = yield* repository.assign({
      claimId: input.claimId,
      escalationId: input.escalationId,
      assignee: input.assignee,
      actor: input.actor,
      now: input.now,
    });

    if (result.status === "NOT_FOUND") {
      return yield* Effect.fail(
        new NotFoundError({
          resource: "Escalation",
          id: input.escalationId,
        }),
      );
    }

    if (result.status === "ALREADY_RESOLVED") {
      return yield* Effect.fail(
        new ConflictError({
          message: "This handover is already resolved.",
          reason: "ESCALATION_ALREADY_RESOLVED",
        }),
      );
    }

    return { status: "ASSIGNED" } as const;
  },
);
