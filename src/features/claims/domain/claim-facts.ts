import { z } from "zod";

export const CLAIM_FACT_FIELDS = [
  "policyNumber",
  "insuredName",
  "nif",
  "plate",
  "eventDate",
  "eventPlace",
  "description",
  "counterparty",
  "injury",
] as const;

export type ClaimFactField = (typeof CLAIM_FACT_FIELDS)[number];

export const REQUIRED_CLAIM_FACT_FIELDS = [
  "policyNumber",
  "insuredName",
  "plate",
  "description",
] as const;

export const LOW_CONFIDENCE_THRESHOLD = 70;

export const CLAIM_FACT_LABELS = {
  policyNumber: "Policy number",
  insuredName: "Insured name",
  nif: "NIF",
  plate: "Plate",
  eventDate: "Event date",
  eventPlace: "Event place",
  description: "Description",
  counterparty: "Counterparty",
  injury: "Injury",
} satisfies Record<ClaimFactField, string>;

export function claimFactFieldLabel(field: ClaimFactField): string {
  return CLAIM_FACT_LABELS[field];
}

export function isRequiredClaimFactField(field: ClaimFactField): boolean {
  return (REQUIRED_CLAIM_FACT_FIELDS as readonly ClaimFactField[]).includes(
    field,
  );
}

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

export type ClaimFactCitation = z.infer<typeof citationSchema>;

const cited = <T extends z.ZodType>(value: T) =>
  z.object({
    value: value.nullable(),
    confidence: z.number().int().min(0).max(100),
    citation: citationSchema.nullable(),
  });

export const claimFactsSchema = z.object({
  policyNumber: cited(z.string()).describe(
    "The insurance policy number. Required for a complete extraction.",
  ),
  insuredName: cited(z.string()).describe(
    "The insured person or company name. Required for a complete extraction.",
  ),
  nif: cited(z.string()).describe(
    "The Portuguese tax number (NIF) of the insured, when stated.",
  ),
  plate: cited(z.string()).describe(
    "The vehicle registration plate. Required for a complete extraction.",
  ),
  eventDate: cited(z.string()).describe(
    "The event date as ISO 8601 (YYYY-MM-DD) only when the page states the event date.",
  ),
  eventPlace: cited(z.string()).describe("The event location, when stated."),
  description: cited(z.string()).describe(
    "A short description of the incident from the document text. Required for a complete extraction.",
  ),
  counterparty: cited(z.string()).describe(
    "The other party or vehicle involved, when stated.",
  ),
  injury: cited(z.boolean()).describe(
    "True only when the pages explicitly mention an injury. False only when the pages explicitly say there is no injury. Otherwise null.",
  ),
});

export type ClaimFacts = z.infer<typeof claimFactsSchema>;

export type ClaimFactExtractionRow = {
  field: ClaimFactField;
  value: string | null;
  confidence: number;
  documentId: string | null;
  pageNumber: number | null;
  quote: string | null;
};

export type ClaimFactsIssueCode =
  | "EMPTY_VALUE"
  | "MISSING_CITATION"
  | "NULL_WITH_CITATION"
  | "NULL_WITH_CONFIDENCE"
  | "UNKNOWN_DOCUMENT"
  | "UNKNOWN_PAGE"
  | "QUOTE_NOT_FOUND";

export type ClaimFactsIssue = {
  field: ClaimFactField;
  code: ClaimFactsIssueCode;
  message: string;
};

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

export function claimFactsShapeIssues(facts: ClaimFacts): ClaimFactsIssue[] {
  const issues: ClaimFactsIssue[] = [];

  for (const field of CLAIM_FACT_FIELDS) {
    const fact = facts[field];

    if (fact.value === null) {
      if (fact.citation !== null) {
        issues.push({
          field,
          code: "NULL_WITH_CITATION",
          message: `${field}: null value has a citation`,
        });
      }

      if (fact.confidence !== 0) {
        issues.push({
          field,
          code: "NULL_WITH_CONFIDENCE",
          message: `${field}: null value has non-zero confidence`,
        });
      }

      continue;
    }

    if (
      typeof fact.value === "string" &&
      fact.value.trim().length === 0
    ) {
      issues.push({
        field,
        code: "EMPTY_VALUE",
        message: `${field}: empty value`,
      });
    }

    if (fact.citation === null) {
      issues.push({
        field,
        code: "MISSING_CITATION",
        message: `${field}: value has no citation`,
      });
    }
  }

  return issues;
}

export function claimFactsCitationIssues(
  facts: ClaimFacts,
  index: CitationPageIndex,
): ClaimFactsIssue[] {
  const issues: ClaimFactsIssue[] = [];

  for (const field of CLAIM_FACT_FIELDS) {
    const fact = facts[field];

    if (fact.value === null || fact.citation === null) {
      continue;
    }

    const pages = index.get(fact.citation.documentId);

    if (pages === undefined) {
      issues.push({
        field,
        code: "UNKNOWN_DOCUMENT",
        message: `${field}: cited document ${fact.citation.documentId} is not part of the claim`,
      });
      continue;
    }

    const pageText = pages.get(fact.citation.pageNumber);

    if (pageText === undefined) {
      issues.push({
        field,
        code: "UNKNOWN_PAGE",
        message: `${field}: cited page ${fact.citation.pageNumber} does not exist`,
      });
      continue;
    }

    if (!isQuoteInPageText(fact.citation.quote, pageText)) {
      issues.push({
        field,
        code: "QUOTE_NOT_FOUND",
        message: `${field}: quote not found on document ${fact.citation.documentId} page ${fact.citation.pageNumber}`,
      });
    }
  }

  return issues;
}

export function claimFactsNeedsHuman(facts: ClaimFacts): {
  needsHuman: boolean;
  missingRequiredFields: ClaimFactField[];
  lowConfidenceFields: ClaimFactField[];
  reasons: string[];
} {
  const missingRequiredFields = REQUIRED_CLAIM_FACT_FIELDS.filter(
    (field) => facts[field].value === null,
  );
  const lowConfidenceFields = CLAIM_FACT_FIELDS.filter(
    (field) =>
      facts[field].value !== null &&
      facts[field].confidence < LOW_CONFIDENCE_THRESHOLD,
  );

  return {
    needsHuman:
      missingRequiredFields.length > 0 || lowConfidenceFields.length > 0,
    missingRequiredFields,
    lowConfidenceFields,
    reasons: [
      ...missingRequiredFields.map((field) => `${field}:missing_required`),
      ...lowConfidenceFields.map((field) => `${field}:low_confidence`),
    ],
  };
}

export function claimFactExtractionRows(
  facts: ClaimFacts,
): ClaimFactExtractionRow[] {
  return CLAIM_FACT_FIELDS.map((field) => {
    const fact = facts[field];
    const value =
      fact.value === null
        ? null
        : typeof fact.value === "string"
          ? fact.value.trim()
          : String(fact.value);
    const citation = value === null ? null : fact.citation;

    return {
      field,
      value,
      confidence: fact.confidence,
      documentId: citation?.documentId ?? null,
      pageNumber: citation?.pageNumber ?? null,
      quote: citation?.quote ?? null,
    };
  });
}

export function claimFactDisplayValue(
  field: ClaimFactField,
  value: string | null,
): string | null {
  if (value === null) {
    return null;
  }

  if (field !== "injury") {
    return value;
  }

  if (value === "true") {
    return "Yes";
  }

  if (value === "false") {
    return "No";
  }

  return value;
}

export function claimFactNeedsReview(
  field: ClaimFactField,
  value: string | null,
  confidence: number,
  hasCitation: boolean,
): boolean {
  if (value === null) {
    return isRequiredClaimFactField(field);
  }

  if (confidence < LOW_CONFIDENCE_THRESHOLD) {
    return true;
  }

  return !hasCitation;
}
