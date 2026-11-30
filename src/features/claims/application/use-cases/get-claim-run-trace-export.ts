import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimTraceExport } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";
import { buildClaimTraceExport } from "../trace-export";

export const getClaimRunTraceExport = Effect.fn("getClaimRunTraceExport")(
  function* (input: {
    claimId: string;
    runId: string;
  }): Effect.fn.Return<ClaimTraceExport | null, AppError, ClaimsRepository> {
    const repository = yield* ClaimsRepository;
    const record = yield* repository.findRunDetail(input);

    if (record === null) {
      return null;
    }

    return buildClaimTraceExport(record);
  },
);
