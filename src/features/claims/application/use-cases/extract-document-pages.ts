import { Effect } from "effect";

import {
  DocumentExtractionError,
  NotFoundError,
  type AppError,
} from "@/lib/errors";

import {
  extractionMessage,
  type DocumentExtractionFailureReason,
} from "../../domain/extraction";
import { ClaimsRepository } from "../ports/claims-repository";
import { DocumentStorage } from "../ports/document-storage";
import { PdfTextExtractor } from "../ports/pdf-text-extractor";

export const extractDocumentPages = Effect.fn("extractDocumentPages")(
  function* (input: {
    documentId: string;
    now: Date;
  }): Effect.fn.Return<
    { pageCount: number },
    AppError,
    ClaimsRepository | DocumentStorage | PdfTextExtractor
  > {
    const repository = yield* ClaimsRepository;
    const storage = yield* DocumentStorage;
    const extractor = yield* PdfTextExtractor;

    const document = yield* repository.findDocumentForExtraction(
      input.documentId,
    );

    if (document === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Document", id: input.documentId }),
      );
    }

    if (document.extractionStatus === "READY") {
      return { pageCount: document.pageCount ?? 0 };
    }

    const failExtraction = (failure: {
      reason: DocumentExtractionFailureReason;
      cause?: unknown;
    }) => {
      const message = extractionMessage(failure.reason);

      return repository
        .markDocumentExtractionFailed({
          documentId: document.id,
          claimId: document.claimId,
          filename: document.filename,
          reason: failure.reason,
          message,
          now: input.now,
        })
        .pipe(
          Effect.andThen(
            Effect.fail(
              new DocumentExtractionError({
                reason: failure.reason,
                message,
                cause: failure.cause,
              }),
            ),
          ),
        );
    };

    if (document.mime !== "application/pdf") {
      return yield* failExtraction({ reason: "UNSUPPORTED" });
    }

    const extracted = yield* Effect.gen(function* () {
      const data = yield* storage
        .read(document.storageKey)
        .pipe(
          Effect.catchEager((cause: AppError) =>
            failExtraction({ reason: "READ_FAILED", cause }),
          ),
        );

      return yield* extractor
        .extract(data)
        .pipe(
          Effect.catchEager((error: DocumentExtractionError) =>
            failExtraction({ reason: error.reason, cause: error.cause }),
          ),
        );
    });

    yield* repository.replaceDocumentPages({
      documentId: document.id,
      claimId: document.claimId,
      filename: document.filename,
      pageCount: extracted.pageCount,
      pages: extracted.pages,
      now: input.now,
    });

    return { pageCount: extracted.pageCount };
  },
);
