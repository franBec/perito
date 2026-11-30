import { describe, expect, it } from "vitest";

import {
  buildCoveragePrompt,
  COVERAGE_PROMPT_VERSION,
} from "./coverage-prompt";

const clauses = [
  {
    clauseRef: "4.2",
    title: "Franchise",
    coverageTopic: "FRANCHISE" as const,
    pageNumber: 1,
    quote: "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
    documentId: "doc-policy",
    documentFilename: "policy.pdf",
  },
];

describe("coverage prompt", () => {
  it("redacts sensitive values and keeps the clause refs", () => {
    const built = buildCoveragePrompt({
      claim: {
        claimType: "AUTO_COLLISION",
        summary: "Colisão da Marta Silva, NIF 999999990, matrícula AA-12-BB.",
        description: "Contacto marta.silva@example.test ou +351 900 000 001.",
        eventDate: null,
        eventPlace: null,
        counterparty: null,
        injury: "false",
      },
      policy: {
        insurer: "Atlântica Seguros",
        policyNumber: "AP-2024-88421",
        franquiaCents: 30000,
      },
      clauses,
      clauseStatus: "READY",
      history: [
        {
          id: "prior-claim",
          state: "CLOSED",
          claimType: "AUTO_COLLISION",
          summary: "Sinistro anterior da Marta Silva.",
        },
      ],
      sensitive: {
        nif: "999999990",
        email: "marta.silva@example.test",
        phone: "+351 900 000 001",
        plate: "AA-12-BB",
      },
    });

    expect(COVERAGE_PROMPT_VERSION).toBe("coverage/v1");
    expect(built.prompt).not.toContain("999999990");
    expect(built.prompt).not.toContain("marta.silva@example.test");
    expect(built.prompt).not.toContain("+351 900 000 001");
    expect(built.prompt).not.toContain("AA-12-BB");
    expect(built.prompt).toContain("[[NIF_1]]");
    expect(built.prompt).toContain("[[PLATE_1]]");
    expect(built.prompt).toContain("ref=4.2");
    expect(built.prompt).toContain("Franquia: €300.00");
    expect(built.system).toContain("advisor review");
    expect(built.metadata.coverage.clauses[0].clauseRef).toBe("4.2");
  });
});
