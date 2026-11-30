import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { DeskOverview } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";

export const getDeskOverview = Effect.fn("getDeskOverview")(
  function* (): Effect.fn.Return<DeskOverview, AppError, ClaimsRepository> {
    const repository = yield* ClaimsRepository;

    return yield* repository.loadDeskOverview();
  },
);
