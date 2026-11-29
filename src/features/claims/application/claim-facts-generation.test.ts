import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { createSensitiveRedactor } from "@/features/llm";
import {
  LlmInvalidOutputError,
  LlmTransientError,
  type LlmCallError,
} from "@/lib/errors";

import {
  buildCitationPageIndex,
  claimFactsSchema,
  type ClaimFacts,
} from "../domain/claim-facts";
import {
  generateClaimFactsWithLlm,
  type ClaimFactsCallInput,
} from "./claim-facts-generation";

const POLICY_TEXT =
  "Atlântica Seguros\nNúmero de apólice: AP-2024-88421\nSegurada: Marta Silva\nMatrícula: AA-12-BB";
const INVOICE_TEXT =
  "Cliente: Marta Silva\nMatrícula: AA-12-BB\nDescrição: Reparação de carroçaria após colisão";

const pages = buildCitationPageIndex([
  { id: "doc-policy", pages: [{ pageNumber: 1, text: POLICY_TEXT }] },
  { id: "doc-invoice", pages: [{ pageNumber: 1, text: INVOICE_TEXT }] },
]);

const redactor = createSensitiveRedactor({ plate: "AA-12-BB" });

const missing = { value: null, confidence: 0, citation: null };

function facts(overrides: Record<string, unknown> = {}): ClaimFacts {
  return claimFactsSchema.parse({
    policyNumber: {
      value: "AP-2024-88421",
      confidence: 95,
      citation: {
        documentId: "doc-policy",
        pageNumber: 1,
        quote: "Número de apólice: AP-2024-88421",
      },
    },
    insuredName: {
      value: "Marta Silva",
      confidence: 95,
      citation: {
        documentId: "doc-policy",
        pageNumber: 1,
        quote: "Segurada: Marta Silva",
      },
    },
    nif: missing,
    plate: {
      value: "[[PLATE_1]]",
      confidence: 95,
      citation: {
        documentId: "doc-policy",
        pageNumber: 1,
        quote: "Matrícula: [[PLATE_1]]",
      },
    },
    eventDate: missing,
    eventPlace: missing,
    description: {
      value: "Reparação de carroçaria após colisão",
      confidence: 95,
      citation: {
        documentId: "doc-invoice",
        pageNumber: 1,
        quote: "Descrição: Reparação de carroçaria após colisão",
      },
    },
    counterparty: missing,
    injury: missing,
    ...overrides,
  });
}

function generation(input: ClaimFacts, modelId = "test/primary") {
  return {
    object: input,
    modelId,
    inputTokens: 100,
    outputTokens: 50,
    costUsdMicros: 0,
    latencyMs: 10,
    rawText: JSON.stringify(input),
  };
}

function success(input: ClaimFacts, modelId = "test/primary") {
  return Effect.succeed(generation(input, modelId));
}

function invalid(message = "invalid output"): Effect.Effect<never, LlmCallError> {
  return Effect.fail(
    new LlmInvalidOutputError({
      message,
      modelId: "test/primary",
      rawText: "{\"not\":\"facts\"}",
    }),
  );
}

function transient(): Effect.Effect<never, LlmCallError> {
  return Effect.fail(
    new LlmTransientError({ message: "network", modelId: "test/primary" }),
  );
}

function run(
  responses: Array<() => Effect.Effect<ReturnType<typeof generation>, LlmCallError>>,
) {
  const calls: ClaimFactsCallInput[] = [];
  let index = 0;

  return generateClaimFactsWithLlm({
    system: "Extract facts.",
    prompt: "ORIGINAL PROMPT",
    schemaName: "claim_facts",
    redactor,
    pages,
    now: () => new Date("2026-01-01T00:00:00.000Z"),
    call: (input) => {
      calls.push(input);

      const response = responses[index];

      index += 1;

      if (response === undefined) {
        return transient();
      }

      return response();
    },
  }).pipe(
    Effect.map((result) => ({ result, calls })),
  );
}

describe("claim facts llm orchestration", () => {
  it.effect("accepts a valid first response and restores placeholders", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* run([() => success(facts())]);

      expect(result.status).toBe("SUCCESS");
      expect(calls).toHaveLength(1);
      expect(calls[0].model).toBe("primary");
      expect(calls[0].prompt).toBe("ORIGINAL PROMPT");

      if (result.status === "SUCCESS") {
        expect(result.facts.plate.value).toBe("AA-12-BB");
        expect(result.facts.plate.citation?.quote).toBe(
          "Matrícula: AA-12-BB",
        );
        expect(result.needsHuman).toBe(false);
        expect(result.calls).toHaveLength(1);
      }
    }),
  );

  it.effect("repairs an invalid first response once", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* run([
        () => success(facts({ plate: { ...facts().plate, citation: null } })),
        () => success(facts()),
      ]);

      expect(result.status).toBe("SUCCESS");
      expect(calls).toHaveLength(2);
      expect(calls[1].prompt).toContain("The previous response was rejected");
      expect(calls[1].prompt).toContain("plate: value has no citation");
      expect(calls[1].prompt).toContain("Previous response:");
    }),
  );

  it.effect("retries a transient failure once with the original prompt", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* run([
        () => transient(),
        () => success(facts()),
      ]);

      expect(result.status).toBe("SUCCESS");
      expect(calls).toHaveLength(2);
      expect(calls[1].prompt).toBe("ORIGINAL PROMPT");
      expect(calls[1].model).toBe("primary");
    }),
  );

  it.effect("uses the fallback after two primary failures", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* run([
        () => invalid(),
        () => invalid(),
        () => success(facts(), "test/fallback"),
      ]);

      expect(result.status).toBe("SUCCESS");
      expect(calls.map((call) => call.model)).toEqual([
        "primary",
        "primary",
        "fallback",
      ]);

      if (result.status === "SUCCESS") {
        expect(result.generation.modelId).toBe("test/fallback");
        expect(result.calls).toHaveLength(3);
        expect(result.calls[2].status).toBe("COMPLETED");
      }
    }),
  );

  it.effect("escalates invalid output after the fallback", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* run([
        () => invalid(),
        () => invalid(),
        () => invalid(),
      ]);

      expect(result.status).toBe("FAILED");
      expect(calls).toHaveLength(3);

      if (result.status === "FAILED") {
        expect(result.reason).toBe("INVALID_OUTPUT");
        expect(result.calls.every((call) => call.status === "FAILED")).toBe(
          true,
        );
      }
    }),
  );

  it.effect("escalates a transient fallback failure", () =>
    Effect.gen(function* () {
      const { result } = yield* run([
        () => invalid(),
        () => invalid(),
        () => transient(),
      ]);

      expect(result.status).toBe("FAILED");

      if (result.status === "FAILED") {
        expect(result.reason).toBe("MODEL_FAILED");
      }
    }),
  );

  it.effect("flags low confidence as a business escalation", () =>
    Effect.gen(function* () {
      const { result } = yield* run([
        () =>
          success(
            facts({
              description: {
                ...facts().description,
                confidence: 50,
              },
            }),
          ),
      ]);

      expect(result.status).toBe("SUCCESS");

      if (result.status === "SUCCESS") {
        expect(result.needsHuman).toBe(true);
        expect(result.lowConfidenceFields).toEqual(["description"]);
        expect(result.reasons).toContain("description:low_confidence");
      }
    }),
  );
});
