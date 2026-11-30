import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import { ClaimFormRepository } from "../ports/claim-form-repository";

export type RegenerateClaimFormResult =
  | { status: "QUEUED" }
  | {
      status: "SKIPPED";
      reason: "NOT_COVERED" | "ALREADY_PAST_FORM";
    };

export const regenerateClaimForm = Effect.fn("regenerateClaimForm")(
  function* (input: {
    claimId: string;
    now: Date;
  }): Effect.fn.Return<
    RegenerateClaimFormResult,
    AppError,
    ClaimFormRepository
  > {
    const repository = yield* ClaimFormRepository;

    const queued = yield* repository.enqueueFormFill({
      claimId: input.claimId,
      now: input.now,
      job: {
        id: randomUUID(),
        step: "fill-claim-form",
        payload: { claimId: input.claimId },
        idempotencyKey: `fill-claim-form:${input.claimId}:manual:${randomUUID()}`,
      },
    });

    if (!queued.applied) {
      return { status: "SKIPPED", reason: queued.reason } as const;
    }

    return { status: "QUEUED" } as const;
  },
);
