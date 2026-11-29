import { describe, expect, it } from "vitest";

import { buildCitationPageIndex } from "./citation";
import {
  derivePolicyClausesStatus,
  policyClauseIssues,
  policyClausesSchema,
  selectPolicyDocument,
  type PolicyClause,
} from "./policy-clauses";

const POLICY_TEXT = [
  "Atlântica Seguros",
  "Cláusula 4.2",
  "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
  "Cláusula 5.1",
  "A segurada deve comunicar o sinistro no prazo de oito dias.",
].join("\n");

const index = buildCitationPageIndex([
  { id: "doc-policy", pages: [{ pageNumber: 1, text: POLICY_TEXT }] },
]);

function clause(overrides: Partial<PolicyClause> = {}): PolicyClause {
  return {
    clauseRef: "4.2",
    title: "Franchise",
    coverageTopic: "FRANCHISE",
    documentId: "doc-policy",
    pageNumber: 1,
    quote: "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
    confidence: 92,
    ...overrides,
  };
}

describe("policy clause validation", () => {
  it("accepts a clause whose quote and number are on the cited page", () => {
    const parsed = policyClausesSchema.parse({ clauses: [clause()] });

    expect(
      policyClauseIssues(parsed.clauses, index, "doc-policy"),
    ).toEqual([]);
  });

  it("rejects a fabricated quote", () => {
    const issues = policyClauseIssues(
      [clause({ quote: "A franquia é de 1000 EUR em todos os casos." })],
      index,
      "doc-policy",
    );

    expect(issues.map((issue) => issue.code)).toEqual(["QUOTE_NOT_FOUND"]);
  });

  it("rejects a cited page that does not exist", () => {
    const issues = policyClauseIssues(
      [clause({ pageNumber: 9 })],
      index,
      "doc-policy",
    );

    expect(issues.map((issue) => issue.code)).toEqual(["UNKNOWN_PAGE"]);
  });

  it("rejects a clause that cites another document", () => {
    const issues = policyClauseIssues(
      [clause({ documentId: "doc-invoice" })],
      index,
      "doc-policy",
    );

    expect(issues.map((issue) => issue.code)).toEqual([
      "NOT_POLICY_DOCUMENT",
    ]);
  });

  it("rejects a clause number that is not printed on the page", () => {
    const issues = policyClauseIssues(
      [clause({ clauseRef: "9.9" })],
      index,
      "doc-policy",
    );

    expect(issues.map((issue) => issue.code)).toEqual(["REF_NOT_FOUND"]);
  });

  it("rejects duplicate clause numbers", () => {
    const issues = policyClauseIssues(
      [clause(), clause()],
      index,
      "doc-policy",
    );

    expect(issues.map((issue) => issue.code)).toEqual([
      "DUPLICATE_CLAUSE_REF",
    ]);
  });

  it("rejects an empty clause list", () => {
    const issues = policyClauseIssues([], index, "doc-policy");

    expect(issues.map((issue) => issue.code)).toEqual(["NO_CLAUSES"]);
  });
});

describe("policy clauses status", () => {
  it("is NONE without a matched policy", () => {
    expect(
      derivePolicyClausesStatus({
        hasPolicy: false,
        clauseCount: 0,
        latestRunStatus: null,
      }),
    ).toBe("NONE");
  });

  it("is READY when clauses exist", () => {
    expect(
      derivePolicyClausesStatus({
        hasPolicy: true,
        clauseCount: 2,
        latestRunStatus: null,
      }),
    ).toBe("READY");
  });

  it("is FAILED when the latest run failed", () => {
    expect(
      derivePolicyClausesStatus({
        hasPolicy: true,
        clauseCount: 0,
        latestRunStatus: "FAILED",
      }),
    ).toBe("FAILED");
  });

  it("is PENDING otherwise", () => {
    expect(
      derivePolicyClausesStatus({
        hasPolicy: true,
        clauseCount: 0,
        latestRunStatus: null,
      }),
    ).toBe("PENDING");
  });
});

describe("policy document selection", () => {
  const documents = [
    {
      id: "doc-invoice",
      kind: "INVOICE" as const,
      filename: "invoice.pdf",
      pages: [{ pageNumber: 1, text: "Fatura 2026/001" }],
    },
    {
      id: "doc-other",
      kind: "OTHER" as const,
      filename: "packet.pdf",
      pages: [
        {
          pageNumber: 1,
          text: "Número de apólice: AP-2024-88421",
        },
      ],
    },
  ];

  it("prefers a POLICY document", () => {
    const selected = selectPolicyDocument(
      [
        ...documents,
        {
          id: "doc-policy",
          kind: "POLICY" as const,
          filename: "policy.pdf",
          pages: [{ pageNumber: 1, text: "Apólice" }],
        },
      ],
      "AP-2024-88421",
    );

    expect(selected?.id).toBe("doc-policy");
  });

  it("falls back to the PDF that prints the policy number", () => {
    const selected = selectPolicyDocument(documents, "AP-2024-88421");

    expect(selected?.id).toBe("doc-other");
  });

  it("returns null when nothing matches", () => {
    expect(selectPolicyDocument(documents, "AP-2024-99999")).toBeNull();
    expect(selectPolicyDocument([], "AP-2024-88421")).toBeNull();
  });
});
