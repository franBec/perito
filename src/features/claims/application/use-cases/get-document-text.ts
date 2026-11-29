import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { DocumentTextView } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";

export function getDocumentText(input: {
  claimId: string;
  documentId: string;
  pageNumber: number;
}): Effect.Effect<DocumentTextView | null, AppError, ClaimsRepository> {
  return Effect.gen(function* () {
    const repository = yield* ClaimsRepository;

    return yield* repository.findDocumentText(input);
  });
}
