import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimDetail } from "../dto";
import type { ClaimState } from "../../domain/claim";

export interface ClaimsRepositoryShape {
  findDetailById(id: string): Effect.Effect<ClaimDetail | null, AppError>;
  getState(id: string): Effect.Effect<ClaimState | null, AppError>;
  transitionState(input: {
    claimId: string;
    from: ClaimState;
    to: ClaimState;
    actor: string;
    now: Date;
  }): Effect.Effect<{ state: ClaimState; version: number }, AppError>;
}

export class ClaimsRepository extends Context.Service<
  ClaimsRepository,
  ClaimsRepositoryShape
>()("ClaimsRepository") {}
