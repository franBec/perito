import type { LlmDocumentMetadata, SensitiveRedactor } from "@/features/llm";

import { documentKindLabel, type DocumentKind } from "../domain/document";

export const MAX_PAGE_PROMPT_CHARS = 8_000;
export const MAX_TOTAL_PROMPT_CHARS = 40_000;

export type PromptDocument = {
  id: string;
  filename: string;
  kind: DocumentKind;
  pages: ReadonlyArray<{ pageNumber: number; text: string }>;
};

export type BuiltPromptBlocks = {
  blocks: string[];
  metadataDocuments: LlmDocumentMetadata[];
  documentList: string;
  omittedNote: string;
  pageCount: number;
};

export function buildPromptDocumentBlocks(input: {
  documents: PromptDocument[];
  redactor: SensitiveRedactor;
  maxPageChars?: number;
  maxTotalChars?: number;
}): BuiltPromptBlocks {
  const maxPageChars = input.maxPageChars ?? MAX_PAGE_PROMPT_CHARS;
  const blocks: string[] = [];
  const metadataDocuments: LlmDocumentMetadata[] = [];
  let remaining = input.maxTotalChars ?? MAX_TOTAL_PROMPT_CHARS;
  let omittedPages = 0;

  for (const document of input.documents) {
    const redactedFilename = input.redactor.redact(document.filename);
    const metadataPages: LlmDocumentMetadata["pages"] = [];

    for (const page of document.pages) {
      if (remaining <= 0) {
        omittedPages += 1;
        continue;
      }

      const redactedText = input.redactor.redact(page.text);
      const perPageText = redactedText.slice(0, maxPageChars);
      const includedText = perPageText.slice(0, remaining);
      const omittedChars = redactedText.length - includedText.length;
      remaining -= includedText.length;

      const truncation =
        omittedChars > 0
          ? `\n[truncated: ${omittedChars} characters omitted]`
          : "";

      blocks.push(
        [
          `[DOCUMENT id=${document.id} filename=${redactedFilename} page=${page.pageNumber}]`,
          `${includedText}${truncation}`,
          "[/DOCUMENT]",
        ].join("\n"),
      );

      metadataPages.push({
        pageNumber: page.pageNumber,
        text: includedText,
      });
    }

    if (metadataPages.length > 0) {
      metadataDocuments.push({
        id: document.id,
        filename: redactedFilename,
        pages: metadataPages,
      });
    }
  }

  const documentList = metadataDocuments
    .map((document) => {
      const source = input.documents.find(
        (candidate) => candidate.id === document.id,
      );
      const label =
        source === undefined ? "Document" : documentKindLabel(source.kind);

      return `- id=${document.id} filename=${document.filename} kind=${label} pages=${document.pages.length}`;
    })
    .join("\n");

  const omittedNote =
    omittedPages > 0
      ? `\n\n[${omittedPages} page(s) omitted by the input limit]`
      : "";

  return {
    blocks,
    metadataDocuments,
    documentList,
    omittedNote,
    pageCount: metadataDocuments.reduce(
      (total, document) => total + document.pages.length,
      0,
    ),
  };
}
