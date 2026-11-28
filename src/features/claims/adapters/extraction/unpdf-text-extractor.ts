import { Effect, Layer } from "effect";

import { DocumentExtractionError } from "@/lib/errors";

import {
  PdfTextExtractor,
  type ExtractedPdf,
} from "../../application/ports/pdf-text-extractor";
import {
  classifyPdfError,
  extractionMessage,
  sanitizePageText,
} from "../../domain/extraction";

export async function extractPdfPages(
  data: Uint8Array,
): Promise<ExtractedPdf> {
  const { extractText } = await import("unpdf");
  const { totalPages, text } = await extractText(data, {
    mergePages: false,
  });

  return {
    pageCount: totalPages,
    pages: text.map((pageText, index) => {
      const sanitized = sanitizePageText(pageText);

      return {
        pageNumber: index + 1,
        text: sanitized,
        charCount: sanitized.length,
      };
    }),
  };
}

export const UnpdfTextExtractorLive = Layer.succeed(PdfTextExtractor, {
  extract: (data) =>
    Effect.tryPromise({
      try: () => extractPdfPages(data),
      catch: (cause) => {
        const reason = classifyPdfError(cause);

        return new DocumentExtractionError({
          reason,
          message: extractionMessage(reason),
          cause,
        });
      },
    }),
});
