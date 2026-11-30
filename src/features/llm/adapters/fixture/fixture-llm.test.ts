import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
  claimFactsSchema,
  coverageAssessmentSchema,
  policyClausesSchema,
} from "@/features/claims";
import { LlmConfigurationError } from "@/lib/errors";

import {
  FixtureLlm,
  generateFixtureCoverage,
  generateFixtureFacts,
  generateFixturePolicyClauses,
} from "./fixture-llm";

const policyText = [
  "Atlântica Seguros",
  "Número de apólice: AP-2024-88421",
  "Segurada: Marta Silva",
  "Matrícula: [[PLATE_1]]",
  "Cobertura: Colisão",
].join("\n");

const invoiceText = [
  "Cliente: Marta Silva",
  "Matrícula: [[PLATE_1]]",
  "Descrição: Reparação de carroçaria após colisão",
  "Total: 1 250,00 EUR",
].join("\n");

const metadata = {
  documents: [
    {
      id: "doc-policy",
      filename: "policy.pdf",
      pages: [{ pageNumber: 1, text: policyText }],
    },
    {
      id: "doc-invoice",
      filename: "invoice.pdf",
      pages: [{ pageNumber: 1, text: invoiceText }],
    },
  ],
};

describe("fixture llm", () => {
  it("produces schema-valid demo facts with real document ids and pages", () => {
    const facts = claimFactsSchema.parse(generateFixtureFacts(metadata));

    expect(facts.policyNumber.value).toBe("AP-2024-88421");
    expect(facts.policyNumber.confidence).toBe(95);
    expect(facts.policyNumber.citation).toEqual({
      documentId: "doc-policy",
      pageNumber: 1,
      quote: "Número de apólice: AP-2024-88421",
    });

    expect(facts.insuredName.value).toBe("Marta Silva");
    expect(facts.insuredName.citation).toEqual({
      documentId: "doc-policy",
      pageNumber: 1,
      quote: "Segurada: Marta Silva",
    });

    expect(facts.plate.value).toBe("[[PLATE_1]]");
    expect(facts.plate.citation).toEqual({
      documentId: "doc-policy",
      pageNumber: 1,
      quote: "Matrícula: [[PLATE_1]]",
    });

    expect(facts.description.value).toBe(
      "Reparação de carroçaria após colisão",
    );
    expect(facts.description.citation).toEqual({
      documentId: "doc-invoice",
      pageNumber: 1,
      quote: "Descrição: Reparação de carroçaria após colisão",
    });

    expect(facts.nif).toEqual({
      value: null,
      confidence: 0,
      citation: null,
    });
    expect(facts.eventDate).toEqual({
      value: null,
      confidence: 0,
      citation: null,
    });
    expect(facts.eventPlace).toEqual({
      value: null,
      confidence: 0,
      citation: null,
    });
    expect(facts.counterparty).toEqual({
      value: null,
      confidence: 0,
      citation: null,
    });
    expect(facts.injury).toEqual({
      value: null,
      confidence: 0,
      citation: null,
    });
  });

  it("returns a deterministic zero-cost generation", async () => {
    const result = await Effect.runPromise(
      FixtureLlm.generateObject({
        schema: claimFactsSchema,
        schemaName: "claim_facts",
        system: "Extract facts.",
        prompt: "Page text follows.",
        model: "primary",
        metadata,
      }),
    );

    expect(result.object.policyNumber.value).toBe("AP-2024-88421");
    expect(result.modelId).toBe("fixture/primary");
    expect(result.costUsdMicros).toBe(0);
    expect(result.inputTokens).toBeGreaterThan(0);
    expect(result.outputTokens).toBeGreaterThan(0);
    expect(result.rawText).toContain("[[PLATE_1]]");
  });
});

const policyClauseText = [
  "Atlântica Seguros",
  "Número de apólice: AP-2024-88421",
  "Cláusula 4.2",
  "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
  "Cláusula 5.1",
  "A segurada deve comunicar o sinistro no prazo de oito dias.",
].join("\n");

const policyMetadata = {
  documents: [
    {
      id: "doc-policy",
      filename: "policy.pdf",
      pages: [{ pageNumber: 1, text: policyClauseText }],
    },
  ],
};

describe("fixture policy clauses", () => {
  it("maps printed clauses to exact quotes", () => {
    const clauses = policyClausesSchema.parse(
      generateFixturePolicyClauses(policyMetadata),
    );

    expect(clauses.clauses.map((clause) => clause.clauseRef)).toEqual([
      "4.2",
      "5.1",
    ]);
    expect(clauses.clauses[0].coverageTopic).toBe("FRANCHISE");
    expect(clauses.clauses[0].quote).toBe(
      "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
    );
    expect(clauses.clauses[1].coverageTopic).toBe("NOTIFICATION_DEADLINE");
    expect(clauses.clauses[1].documentId).toBe("doc-policy");
    expect(clauses.clauses[1].pageNumber).toBe(1);
  });

  it("dispatches by schema name", async () => {
    const result = await Effect.runPromise(
      FixtureLlm.generateObject({
        schema: policyClausesSchema,
        schemaName: "policy_clauses",
        system: "Map clauses.",
        prompt: "Policy pages follow.",
        model: "primary",
        metadata: policyMetadata,
      }),
    );

    expect(result.object.clauses).toHaveLength(2);
    expect(result.modelId).toBe("fixture/primary");
    expect(result.costUsdMicros).toBe(0);
  });

  it("fails a policy page with no printed clauses", () => {
    expect(() =>
      policyClausesSchema.parse(
        generateFixturePolicyClauses({
          documents: [
            {
              id: "doc-policy",
              filename: "policy.pdf",
              pages: [{ pageNumber: 1, text: "Sem cláusulas numeradas." }],
            },
          ],
        }),
      ),
    ).toThrow();
  });

  it("rejects an unknown schema name as a configuration failure", async () => {
    const error = await Effect.runPromise(
      Effect.flip(
        FixtureLlm.generateObject({
          schema: policyClausesSchema,
          schemaName: "unknown_schema",
          system: "Map clauses.",
          prompt: "Policy pages follow.",
          model: "primary",
          metadata: policyMetadata,
        }),
      ),
    );

    expect(error).toBeInstanceOf(LlmConfigurationError);
  });
});

describe("fixture coverage assessment", () => {
  const coverageMetadata = {
    documents: [],
    coverage: {
      claim: {
        claimType: "AUTO_COLLISION",
        summary: "Colisão na Avenida da Liberdade",
        description: "Reparação de carroçaria após colisão",
        injury: "false",
      },
      policy: {
        insurer: "Atlântica Seguros",
        policyNumber: "AP-2024-88421",
        franquiaCents: 30000,
      },
      clauses: [
        {
          clauseRef: "4.2",
          title: "Franchise",
          coverageTopic: "FRANCHISE",
          pageNumber: 1,
          documentId: "doc-policy",
          quote: "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
        },
        {
          clauseRef: "5.1",
          title: "Notification deadline",
          coverageTopic: "NOTIFICATION_DEADLINE",
          pageNumber: 1,
          documentId: "doc-policy",
          quote: "A segurada deve comunicar o sinistro no prazo de oito dias.",
        },
        {
          clauseRef: "6.1",
          title: "Exclusion",
          coverageTopic: "EXCLUSION",
          pageNumber: 2,
          documentId: "doc-policy",
          quote:
            "Excluem-se os danos causados por condutor sem carta de condução válida.",
        },
        {
          clauseRef: "8.1",
          title: "Coverage",
          coverageTopic: "COVERAGE",
          pageNumber: 2,
          documentId: "doc-policy",
          quote:
            "Cobertura territorial: o contrato cobre danos próprios em Portugal continental.",
        },
      ],
    },
  };

  it("returns a covered assessment with franchise and deadline citations", () => {
    const assessment = coverageAssessmentSchema.parse(
      generateFixtureCoverage(coverageMetadata),
    );

    expect(assessment.verdict).toBe("COVERED");
    expect(assessment.franchiseClauseRef).toBe("4.2");
    expect(assessment.notificationClauseRef).toBe("5.1");
    expect(assessment.citedClauseRefs).toEqual(["4.2", "5.1", "8.1"]);
    expect(assessment.summary).toContain("€300.00");
  });

  it("returns a not-covered assessment when the description matches the exclusion", () => {
    const assessment = coverageAssessmentSchema.parse(
      generateFixtureCoverage({
        ...coverageMetadata,
        coverage: {
          ...coverageMetadata.coverage,
          claim: {
            ...coverageMetadata.coverage.claim,
            description: "Colisão com condutor sem carta de condução.",
          },
        },
      }),
    );

    expect(assessment.verdict).toBe("NOT_COVERED");
    expect(assessment.matchedExclusions).toEqual(["6.1"]);
    expect(assessment.confidence).toBe(92);
  });

  it("throws when no citable clause is present", () => {
    expect(() =>
      coverageAssessmentSchema.parse(
        generateFixtureCoverage({
          documents: [],
          coverage: {
            ...coverageMetadata.coverage,
            clauses: [
              {
                clauseRef: "6.1",
                title: "Exclusion",
                coverageTopic: "EXCLUSION",
                pageNumber: 2,
                documentId: "doc-policy",
                quote: "Excluem-se os danos.",
              },
            ],
          },
        }),
      ),
    ).toThrow();
  });
});

describe("fixture extended facts", () => {
  it("reads NIF, event date, event place and counterparty from explicit labels", () => {
    const facts = claimFactsSchema.parse(
      generateFixtureFacts({
        documents: [
          {
            id: "doc-statement",
            filename: "declaracao-amigavel.pdf",
            pages: [
              {
                pageNumber: 1,
                text: [
                  "Declaração Amigável",
                  "NIF: [[NIF_1]]",
                  "Data do sinistro: 2026-01-12",
                  "Local do sinistro: Avenida da Liberdade, Lisboa",
                  "Opositor: João Pereira",
                  "Lesão: Não",
                  "Descrição: Colisão traseira.",
                ].join("\n"),
              },
            ],
          },
        ],
      }),
    );

    expect(facts.nif.value).toBe("[[NIF_1]]");
    expect(facts.nif.citation?.quote).toBe("NIF: [[NIF_1]]");
    expect(facts.eventDate.value).toBe("2026-01-12");
    expect(facts.eventPlace.value).toBe("Avenida da Liberdade, Lisboa");
    expect(facts.counterparty.value).toBe("João Pereira");
    expect(facts.injury.value).toBe(false);
  });
});

describe("fixture injury detection", () => {
  it("detects an explicit injury line", () => {
    const facts = claimFactsSchema.parse(
      generateFixtureFacts({
        documents: [
          {
            id: "doc-statement",
            filename: "declaracao-amigavel.pdf",
            pages: [
              {
                pageNumber: 1,
                text: "Declaração Amigável\nLesão: Sim\nCondutor B ferido.",
              },
            ],
          },
        ],
      }),
    );

    expect(facts.injury.value).toBe(true);
    expect(facts.injury.confidence).toBe(95);
    expect(facts.injury.citation?.quote).toBe("Lesão: Sim");
  });

  it("keeps injury null when the pages are silent", () => {
    const facts = claimFactsSchema.parse(generateFixtureFacts(metadata));

    expect(facts.injury).toEqual({
      value: null,
      confidence: 0,
      citation: null,
    });
  });
});
