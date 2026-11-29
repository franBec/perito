import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimSummary } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";

export const listClaims = Effect.fn("listClaims")(
  function* (): Effect.fn.Return<
    ClaimSummary[],
    AppError,
    ClaimsRepository
  > {
    const repository = yield* ClaimsRepository;

    return yield* repository.listSummaries();
  },
);
