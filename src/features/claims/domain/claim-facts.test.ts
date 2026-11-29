import { describe, expect, it } from "vitest";

import {
  LOW_CONFIDENCE_THRESHOLD,
  buildCitationPageIndex,
  claimFactDisplayValue,
  claimFactExtractionRows,
  claimFactNeedsReview,
  claimFactsCitationIssues,
  claimFactsNeedsHuman,
  claimFactsSchema,
  claimFactsShapeIssues,
  isQuoteInPageText,
  type ClaimFacts,
} from "./claim-facts";

const POLICY_TEXT =
  "Atlântica Seguros\nNúmero de apólice: AP-2024-88421\nSegurada: Marta Silva\nMatrícula: AA-12-BB";
const INVOICE_TEXT =
  "Cliente: Marta Silva\nMatrícula: AA-12-BB\nDescrição: Reparação de carroçaria após colisão";

const pages = buildCitationPageIndex([
  { id: "doc-policy", pages: [{ pageNumber: 1, text: POLICY_TEXT }] },
  { id: "doc-invoice", pages: [{ pageNumber: 1, text: INVOICE_TEXT }] },
]);

const missing = { value: null, confidence: 0, citation: null };

function found(
  value: string | boolean,
  quote: string,
  documentId = "doc-policy",
): { value: string | boolean; confidence: number; citation: unknown } {
  return {
    value,
    confidence: 95,
    citation: { documentId, pageNumber: 1, quote },
  };
}

function buildFacts(overrides: Record<string, unknown> = {}): ClaimFacts {
  return claimFactsSchema.parse({
    policyNumber: found("AP-2024-88421", "Número de apólice: AP-2024-88421"),
    insuredName: found("Marta Silva", "Segurada: Marta Silva"),
    nif: missing,
    plate: found("AA-12-BB", "Matrícula: AA-12-BB"),
    eventDate: missing,
    eventPlace: missing,
    description: found(
      "Reparação de carroçaria após colisão",
      "Descrição: Reparação de carroçaria após colisão",
      "doc-invoice",
    ),
    counterparty: missing,
    injury: missing,
    ...overrides,
  });
}

describe("claim facts rules", () => {
  it("accepts a complete, cited extraction", () => {
    const facts = buildFacts();

    expect(claimFactsShapeIssues(facts)).toEqual([]);
    expect(claimFactsCitationIssues(facts, pages)).toEqual([]);
    expect(claimFactsNeedsHuman(facts)).toEqual({
      needsHuman: false,
      missingRequiredFields: [],
      lowConfidenceFields: [],
      reasons: [],
    });
  });

  it("escalates a missing required field", () => {
    const needs = claimFactsNeedsHuman(buildFacts({ plate: missing }));

    expect(needs.needsHuman).toBe(true);
    expect(needs.missingRequiredFields).toEqual(["plate"]);
    expect(needs.reasons).toContain("plate:missing_required");
  });

  it("escalates a value below the confidence threshold", () => {
    const needs = claimFactsNeedsHuman(
      buildFacts({
        description: {
          value: "Reparação de carroçaria após colisão",
          confidence: LOW_CONFIDENCE_THRESHOLD - 1,
          citation: {
            documentId: "doc-invoice",
            pageNumber: 1,
            quote: "Descrição: Reparação de carroçaria após colisão",
          },
        },
      }),
    );

    expect(needs.needsHuman).toBe(true);
    expect(needs.lowConfidenceFields).toEqual(["description"]);
    expect(needs.reasons).toContain("description:low_confidence");
  });

  it("rejects a null value with a citation or confidence", () => {
    const issues = claimFactsShapeIssues(
      buildFacts({
        nif: {
          value: null,
          confidence: 50,
          citation: {
            documentId: "doc-policy",
            pageNumber: 1,
            quote: "Segurada: Marta Silva",
          },
        },
      }),
    );

    expect(issues.map((issue) => issue.code)).toEqual([
      "NULL_WITH_CITATION",
      "NULL_WITH_CONFIDENCE",
    ]);
  });

  it("rejects a value without a citation", () => {
    const issues = claimFactsShapeIssues(
      buildFacts({
        nif: { value: "999999990", confidence: 90, citation: null },
      }),
    );

    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe("MISSING_CITATION");
  });

  it("rejects an empty value", () => {
    const issues = claimFactsShapeIssues(
      buildFacts({
        insuredName: {
          value: "   ",
          confidence: 90,
          citation: {
            documentId: "doc-policy",
            pageNumber: 1,
            quote: "Segurada: Marta Silva",
          },
        },
      }),
    );

    expect(issues.map((issue) => issue.code)).toContain("EMPTY_VALUE");
  });

  it("normalizes whitespace and case for the quote check", () => {
    expect(
      isQuoteInPageText(
        "  número   DE apólice: AP-2024-88421 ",
        POLICY_TEXT,
      ),
    ).toBe(true);
    expect(isQuoteInPageText("paraphrased policy line", POLICY_TEXT)).toBe(
      false,
    );
  });

  it("rejects unknown documents, unknown pages and fabricated quotes", () => {
    const unknownDocument = claimFactsCitationIssues(
      buildFacts({
        policyNumber: found(
          "AP-2024-88421",
          "Número de apólice: AP-2024-88421",
          "doc-other",
        ),
      }),
      pages,
    );
    const unknownPage = claimFactsCitationIssues(
      buildFacts({
        policyNumber: {
          value: "AP-2024-88421",
          confidence: 95,
          citation: {
            documentId: "doc-policy",
            pageNumber: 2,
            quote: "Número de apólice: AP-2024-88421",
          },
        },
      }),
      pages,
    );
    const fabricated = claimFactsCitationIssues(
      buildFacts({
        policyNumber: found(
          "AP-2024-88421",
          "A different policy sentence",
        ),
      }),
      pages,
    );

    expect(unknownDocument[0].code).toBe("UNKNOWN_DOCUMENT");
    expect(unknownPage[0].code).toBe("UNKNOWN_PAGE");
    expect(fabricated[0].code).toBe("QUOTE_NOT_FOUND");
  });

  it("maps facts to extraction rows with text booleans and nulls", () => {
    const rows = claimFactExtractionRows(
      buildFacts({
        injury: {
          value: true,
          confidence: 95,
          citation: {
            documentId: "doc-policy",
            pageNumber: 1,
            quote: "Segurada: Marta Silva",
          },
        },
      }),
    );

    expect(rows).toHaveLength(9);

    const plateRow = rows.find((row) => row.field === "plate");
    const nifRow = rows.find((row) => row.field === "nif");
    const injuryRow = rows.find((row) => row.field === "injury");

    expect(plateRow).toMatchObject({
      value: "AA-12-BB",
      confidence: 95,
      documentId: "doc-policy",
      pageNumber: 1,
      quote: "Matrícula: AA-12-BB",
    });
    expect(nifRow).toMatchObject({
      value: null,
      confidence: 0,
      documentId: null,
      pageNumber: null,
      quote: null,
    });
    expect(injuryRow?.value).toBe("true");
  });

  it("formats display values and review flags", () => {
    expect(claimFactDisplayValue("injury", "true")).toBe("Yes");
    expect(claimFactDisplayValue("injury", "false")).toBe("No");
    expect(claimFactDisplayValue("injury", null)).toBeNull();
    expect(claimFactDisplayValue("plate", "AA-12-BB")).toBe("AA-12-BB");

    expect(claimFactNeedsReview("plate", null, 0, false)).toBe(true);
    expect(claimFactNeedsReview("nif", null, 0, false)).toBe(false);
    expect(claimFactNeedsReview("plate", "AA-12-BB", 90, true)).toBe(false);
    expect(claimFactNeedsReview("plate", "AA-12-BB", 90, false)).toBe(true);
    expect(claimFactNeedsReview("plate", "AA-12-BB", 20, true)).toBe(true);
  });
});
