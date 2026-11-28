import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimDetail } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";

export function getClaimDetail(
  id: string,
): Effect.Effect<ClaimDetail | null, AppError, ClaimsRepository> {
  return Effect.gen(function* () {
    const repository = yield* ClaimsRepository;

    return yield* repository.findDetailById(id);
  });
}
