import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { claimFactsSchema } from "@/features/claims";

import { FixtureLlm, generateFixtureFacts } from "./fixture-llm";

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
