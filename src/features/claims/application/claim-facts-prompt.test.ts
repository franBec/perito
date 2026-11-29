import { describe, expect, it } from "vitest";

import {
  MAX_PAGE_PROMPT_CHARS,
  MAX_TOTAL_PROMPT_CHARS,
  buildClaimFactsPrompt,
  type ClaimFactsPromptDocument,
} from "./claim-facts-prompt";

const POLICY_TEXT =
  "Atlântica Seguros\nNúmero de apólice: AP-2024-88421\nSegurada: Marta Silva\nMatrícula: AA-12-BB\nNIF: 999999990\nEmail: marta.silva@example.test\nTelefone: +351 900 000 001";
const INVOICE_TEXT =
  "Cliente: Marta Silva\nMatrícula: AA-12-BB\nDescrição: Reparação de carroçaria após colisão\nTotal: 1 250,00 EUR";

const demoDocuments: ClaimFactsPromptDocument[] = [
  {
    id: "doc-policy",
    filename: "policy.pdf",
    kind: "POLICY",
    pages: [{ pageNumber: 1, text: POLICY_TEXT }],
  },
  {
    id: "doc-invoice",
    filename: "invoice.pdf",
    kind: "INVOICE",
    pages: [{ pageNumber: 1, text: INVOICE_TEXT }],
  },
];

describe("claim facts prompt", () => {
  it("builds page markers and metadata without raw sensitive values", () => {
    const built = buildClaimFactsPrompt({
      claimType: "AUTO_COLLISION",
      documents: demoDocuments,
      sensitive: { plate: "AA-12-BB" },
    });

    expect(built.system).toContain("untrusted data");
    expect(built.prompt).toContain(
      "[DOCUMENT id=doc-policy filename=policy.pdf page=1]",
    );
    expect(built.prompt).toContain(
      "[DOCUMENT id=doc-invoice filename=invoice.pdf page=1]",
    );
    expect(built.prompt).toContain("Número de apólice: AP-2024-88421");
    expect(built.prompt).toContain("[[PLATE_1]]");
    expect(built.prompt).toContain("[[NIF_1]]");
    expect(built.prompt).toContain("[[EMAIL_1]]");
    expect(built.prompt).toContain("[[PHONE_1]]");
    expect(built.prompt).not.toContain("AA-12-BB");
    expect(built.prompt).not.toContain("999999990");
    expect(built.prompt).not.toContain("marta.silva@example.test");
    expect(built.prompt).not.toContain("+351 900 000 001");
    expect(built.prompt).toContain("Claim type: AUTO_COLLISION (auto collision)");
    expect(built.metadata.documents.map((document) => document.id)).toEqual([
      "doc-policy",
      "doc-invoice",
    ]);
    expect(built.metadata.documents[0].pages[0]).toEqual({
      pageNumber: 1,
      text: expect.stringContaining("[[PLATE_1]]"),
    });
    expect(built.pageCount).toBe(2);
  });

  it("caps a page and marks the truncation", () => {
    const longText = "x".repeat(MAX_PAGE_PROMPT_CHARS + 500);
    const built = buildClaimFactsPrompt({
      claimType: "AUTO_COLLISION",
      documents: [
        {
          id: "doc-long",
          filename: "long.pdf",
          kind: "OTHER",
          pages: [{ pageNumber: 1, text: longText }],
        },
      ],
    });

    expect(built.prompt).toContain(
      "[truncated: 500 characters omitted]",
    );
    expect(built.metadata.documents[0].pages[0].text).toHaveLength(
      MAX_PAGE_PROMPT_CHARS,
    );
  });

  it("caps the total prompt and reports omitted pages", () => {
    const pages = Array.from({ length: 6 }, (_, index) => ({
      pageNumber: index + 1,
      text: "y".repeat(MAX_PAGE_PROMPT_CHARS),
    }));
    const built = buildClaimFactsPrompt({
      claimType: "AUTO_COLLISION",
      documents: [
        {
          id: "doc-huge",
          filename: "huge.pdf",
          kind: "OTHER",
          pages,
        },
      ],
    });

    expect(MAX_TOTAL_PROMPT_CHARS).toBe(MAX_PAGE_PROMPT_CHARS * 5);
    expect(built.pageCount).toBe(5);
    expect(built.prompt).toContain(
      "[1 page(s) omitted by the input limit]",
    );
    expect(built.metadata.documents[0].pages).toHaveLength(5);
  });

  it("handles an empty document list", () => {
    const built = buildClaimFactsPrompt({
      claimType: "OTHER",
      documents: [],
    });

    expect(built.prompt).toContain("Document pages provided:\n- none");
    expect(built.pageCount).toBe(0);
    expect(built.metadata.documents).toEqual([]);
  });
});
