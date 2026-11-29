import { describe, expect, it } from "vitest";

import {
  POLICY_CLAUSES_PROMPT_VERSION,
  buildPolicyClausesPrompt,
} from "./policy-clauses-prompt";
import { MAX_PAGE_PROMPT_CHARS } from "./prompt-blocks";

const POLICY_TEXT = [
  "Atlântica Seguros",
  "Número de apólice: AP-2024-88421",
  "Segurada: Marta Silva",
  "Matrícula: AA-12-BB",
  "NIF: 999999990",
  "Email: marta.silva@example.test",
  "Telefone: +351 900 000 001",
  "Cláusula 4.2",
  "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
].join("\n");

describe("policy clauses prompt", () => {
  it("builds page markers and metadata without raw sensitive values", () => {
    const built = buildPolicyClausesPrompt({
      insurer: "Atlântica Seguros",
      policyNumber: "AP-2024-88421",
      document: {
        id: "doc-policy",
        filename: "policy.pdf",
        kind: "POLICY",
        pages: [{ pageNumber: 1, text: POLICY_TEXT }],
      },
      sensitive: { plate: "AA-12-BB" },
    });

    expect(built.system).toContain("untrusted data");
    expect(built.system).toContain("Cláusula");
    expect(built.prompt).toContain(
      "[DOCUMENT id=doc-policy filename=policy.pdf page=1]",
    );
    expect(built.prompt).toContain("Policy number: AP-2024-88421");
    expect(built.prompt).toContain("Cláusula 4.2");
    expect(built.prompt).toContain("[[PLATE_1]]");
    expect(built.prompt).toContain("[[NIF_1]]");
    expect(built.prompt).toContain("[[EMAIL_1]]");
    expect(built.prompt).toContain("[[PHONE_1]]");
    expect(built.prompt).not.toContain("AA-12-BB");
    expect(built.prompt).not.toContain("999999990");
    expect(built.prompt).not.toContain("marta.silva@example.test");
    expect(built.metadata.documents).toHaveLength(1);
    expect(built.pageCount).toBe(1);
  });

  it("caps a long policy page and marks the truncation", () => {
    const built = buildPolicyClausesPrompt({
      insurer: "Atlântica Seguros",
      policyNumber: "AP-2024-88421",
      document: {
        id: "doc-policy",
        filename: "policy.pdf",
        kind: "POLICY",
        pages: [
          {
            pageNumber: 1,
            text: "x".repeat(MAX_PAGE_PROMPT_CHARS + 120),
          },
        ],
      },
    });

    expect(built.prompt).toContain("[truncated: 120 characters omitted]");
    expect(built.metadata.documents[0].pages[0].text).toHaveLength(
      MAX_PAGE_PROMPT_CHARS,
    );
  });

  it("uses the policy clauses prompt version", () => {
    expect(POLICY_CLAUSES_PROMPT_VERSION).toBe("policy-clauses/v1");
  });
});
