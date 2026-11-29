import { describe, expect, it } from "vitest";

import type { ClaimFactView } from "@/features/claims";

import { sortClaimFacts } from "./claim-facts-sort";

function fact(input: {
  field: ClaimFactView["field"];
  label: string;
  value: string | null;
  confidence: number;
  required?: boolean;
  filename?: string;
  pageNumber?: number;
}): ClaimFactView {
  return {
    field: input.field,
    label: input.label,
    value: input.value,
    confidence: input.confidence,
    required: input.required ?? false,
    citation:
      input.filename === undefined
        ? null
        : {
            documentId: `doc-${input.filename}`,
            documentFilename: input.filename,
            pageNumber: input.pageNumber ?? 1,
            quote: "quote",
          },
    needsReview: false,
  };
}

const base = [
  fact({
    field: "policyNumber",
    label: "Policy number",
    value: "AP-2024-88421",
    confidence: 95,
    required: true,
    filename: "policy.pdf",
  }),
  fact({
    field: "insuredName",
    label: "Insured name",
    value: "Marta Silva",
    confidence: 90,
    required: true,
    filename: "policy.pdf",
  }),
  fact({
    field: "nif",
    label: "NIF",
    value: null,
    confidence: 0,
    filename: undefined,
  }),
  fact({
    field: "plate",
    label: "Plate",
    value: "AA-12-BB",
    confidence: 42,
    required: true,
    filename: "invoice.pdf",
  }),
  fact({
    field: "description",
    label: "Description",
    value: "Reparação de carroçaria após colisão",
    confidence: 100,
    required: true,
    filename: "invoice.pdf",
  }),
];

function fields(facts: ClaimFactView[]): string[] {
  return facts.map((item) => item.field);
}

describe("claim facts sorting", () => {
  it("keeps schema order when no sort is selected", () => {
    const before = fields(base);

    expect(fields(sortClaimFacts(base, null))).toEqual(before);
    expect(fields(base)).toEqual(before);
  });

  it("sorts by field label", () => {
    expect(
      fields(
        sortClaimFacts(base, { key: "field", direction: "asc" }),
      ),
    ).toEqual([
      "description",
      "insuredName",
      "nif",
      "plate",
      "policyNumber",
    ]);
  });

  it("sorts confidence weakest first and keeps optional missing last", () => {
    expect(
      fields(
        sortClaimFacts(base, { key: "confidence", direction: "asc" }),
      ),
    ).toEqual([
      "plate",
      "insuredName",
      "policyNumber",
      "description",
      "nif",
    ]);
  });

  it("sorts confidence strongest first and keeps optional missing last", () => {
    expect(
      fields(
        sortClaimFacts(base, { key: "confidence", direction: "desc" }),
      ),
    ).toEqual([
      "description",
      "policyNumber",
      "insuredName",
      "plate",
      "nif",
    ]);
  });

  it("sorts values and keeps nulls last", () => {
    expect(
      fields(sortClaimFacts(base, { key: "value", direction: "asc" })),
    ).toEqual([
      "plate",
      "policyNumber",
      "insuredName",
      "description",
      "nif",
    ]);
  });

  it("sorts evidence by filename and page and keeps missing last", () => {
    expect(
      fields(sortClaimFacts(base, { key: "evidence", direction: "asc" })),
    ).toEqual([
      "plate",
      "description",
      "policyNumber",
      "insuredName",
      "nif",
    ]);
  });
});
