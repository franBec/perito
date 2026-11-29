import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimDetail } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";

export const getClaimDetail = Effect.fn("getClaimDetail")(
  function* (
    id: string,
  ): Effect.fn.Return<ClaimDetail | null, AppError, ClaimsRepository> {
    const repository = yield* ClaimsRepository;

    return yield* repository.findDetailById(id);
  },
);
