import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { DocumentTextView } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";

export const getDocumentText = Effect.fn("getDocumentText")(
  function* (input: {
    claimId: string;
    documentId: string;
    pageNumber: number;
  }): Effect.fn.Return<
    DocumentTextView | null,
    AppError,
    ClaimsRepository
  > {
    const repository = yield* ClaimsRepository;

    return yield* repository.findDocumentText(input);
  },
);
