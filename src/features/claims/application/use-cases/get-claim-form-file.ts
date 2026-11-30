import { Effect } from "effect";

import { NotFoundError, type AppError } from "@/lib/errors";

import { ClaimFormRepository } from "../ports/claim-form-repository";
import { DocumentStorage } from "../ports/document-storage";

export type ClaimFormFile = {
  filename: string;
  mime: string;
  sizeBytes: number;
  bytes: Uint8Array;
};

/**
 * Reads the generated claim form. Only `kind = CLAIM_FORM` documents are
 * served; uploaded packet files stay private.
 */
export const getClaimFormFile = Effect.fn("getClaimFormFile")(
  function* (input: {
    claimId: string;
    documentId: string;
  }): Effect.fn.Return<
    ClaimFormFile,
    AppError,
    ClaimFormRepository | DocumentStorage
  > {
    const repository = yield* ClaimFormRepository;
    const storage = yield* DocumentStorage;

    const document = yield* repository.findClaimFormDocument(input);

    if (document === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim form", id: input.documentId }),
      );
    }

    const bytes = yield* storage.read(document.storageKey);

    return {
      filename: document.filename,
      mime: document.mime,
      sizeBytes: document.sizeBytes,
      bytes,
    };
  },
);
