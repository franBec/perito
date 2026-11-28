import { Context, type Effect } from "effect";

import type { DocumentExtractionError } from "@/lib/errors";

export type ExtractedPage = {
  pageNumber: number;
  text: string;
  charCount: number;
};

export type ExtractedPdf = {
  pageCount: number;
  pages: ExtractedPage[];
};

export interface PdfTextExtractorShape {
  extract(
    data: Uint8Array,
  ): Effect.Effect<ExtractedPdf, DocumentExtractionError>;
}

export class PdfTextExtractor extends Context.Service<
  PdfTextExtractor,
  PdfTextExtractorShape
>()("PdfTextExtractor") {}
