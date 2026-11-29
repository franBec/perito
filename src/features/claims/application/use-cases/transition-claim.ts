import { Effect } from "effect";

import {
  ConflictError,
  NotFoundError,
  type AppError,
} from "@/lib/errors";

import type { ClaimState } from "../../domain/claim";
import { canTransitionClaimState } from "../../domain/transitions";
import { ClaimsRepository } from "../ports/claims-repository";

export const transitionClaim = Effect.fn("transitionClaim")(
  function* (
    claimId: string,
    to: ClaimState,
    actor: string,
    now: Date,
  ): Effect.fn.Return<
    { state: ClaimState; version: number },
    AppError,
    ClaimsRepository
  > {
    const repository = yield* ClaimsRepository;
    const current = yield* repository.getState(claimId);

    if (current === null) {
      return yield* Effect.fail(new NotFoundError({ resource: "Claim", id: claimId }));
    }

    if (!canTransitionClaimState(current, to)) {
      return yield* Effect.fail(
        new ConflictError({
          message: `Claim ${claimId} cannot move from ${current} to ${to}`,
          reason: "INVALID_STATE_TRANSITION",
        }),
      );
    }

    return yield* repository.transitionState({
      claimId,
      from: current,
      to,
      actor,
      now,
    });
  },
);
