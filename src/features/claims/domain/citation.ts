import { z } from "zod";

export const citationSchema = z.object({
  documentId: z.string().min(1).describe("The document id from the page block."),
  pageNumber: z
    .number()
    .int()
    .min(1)
    .describe("The 1-based page number from the page block."),
  quote: z
    .string()
    .min(1)
    .max(600)
    .describe("An exact quote copied from the cited page."),
});

export type Citation = z.infer<typeof citationSchema>;

export type CitationPageIndex = Map<string, Map<number, string>>;

export function buildCitationPageIndex(
  documents: ReadonlyArray<{
    id: string;
    pages: ReadonlyArray<{ pageNumber: number; text: string }>;
  }>,
): CitationPageIndex {
  const index: CitationPageIndex = new Map();

  for (const document of documents) {
    index.set(
      document.id,
      new Map(document.pages.map((page) => [page.pageNumber, page.text])),
    );
  }

  return index;
}

export function normalizeCitationText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function isQuoteInPageText(quote: string, pageText: string): boolean {
  const normalizedQuote = normalizeCitationText(quote);

  if (normalizedQuote.length === 0) {
    return false;
  }

  return normalizeCitationText(pageText).includes(normalizedQuote);
}
