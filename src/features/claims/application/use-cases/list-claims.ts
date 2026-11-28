import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimSummary } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";

export function listClaims(): Effect.Effect<
  ClaimSummary[],
  AppError,
  ClaimsRepository
> {
  return Effect.gen(function* () {
    const repository = yield* ClaimsRepository;

    return yield* repository.listSummaries();
  });
}
