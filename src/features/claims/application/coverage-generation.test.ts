import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { createSensitiveRedactor } from "@/features/llm";
import {
  LlmInvalidOutputError,
  LlmTransientError,
  type LlmCallError,
} from "@/lib/errors";

import {
  coverageAssessmentSchema,
  type CoverageAssessment,
  type CoverageClauseInput,
} from "../domain/coverage";
import {
  generateCoverageWithLlm,
  type CoverageCallInput,
} from "./coverage-generation";

const clauses: CoverageClauseInput[] = [
  { clauseRef: "4.2", coverageTopic: "FRANCHISE" },
  { clauseRef: "5.1", coverageTopic: "NOTIFICATION_DEADLINE" },
  { clauseRef: "8.1", coverageTopic: "COVERAGE" },
];

const redactor = createSensitiveRedactor({ plate: "AA-12-BB" });

function assessment(
  overrides: Partial<CoverageAssessment> = {},
): CoverageAssessment {
  return coverageAssessmentSchema.parse({
    verdict: "COVERED",
    summary: "Collision damage is covered.",
    citedClauseRefs: ["4.2", "5.1", "8.1"],
    matchedExclusions: [],
    franchiseClauseRef: "4.2",
    notificationDeadline: "Eight days",
    notificationClauseRef: "5.1",
    confidence: 92,
    ...overrides,
  });
}

function generation(input: CoverageAssessment, modelId = "test/primary") {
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

function run(
  responses: Array<
    () => Effect.Effect<ReturnType<typeof generation>, LlmCallError>
  >,
) {
  const calls: CoverageCallInput[] = [];
  let index = 0;

  return generateCoverageWithLlm({
    system: "Assess coverage.",
    prompt: "ORIGINAL PROMPT",
    schemaName: "coverage_assessment",
    redactor,
    clauses,
    now: () => new Date("2026-01-01T00:00:00.000Z"),
    call: (input) => {
      calls.push(input);

      const response = responses[index];
      index += 1;

      return response === undefined
        ? Effect.fail(
            new LlmTransientError({
              message: "network",
              modelId: "test/primary",
            }),
          )
        : response();
    },
  }).pipe(Effect.map((result) => ({ result, calls })));
}

describe("coverage llm orchestration", () => {
  it.effect("accepts a valid first response", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* run([
        () => Effect.succeed(generation(assessment())),
      ]);

      expect(result.status).toBe("SUCCESS");
      expect(calls).toHaveLength(1);

      if (result.status === "SUCCESS") {
        expect(result.assessment.verdict).toBe("COVERED");
        expect(result.assessment.franchiseClauseRef).toBe("4.2");
      }
    }),
  );

  it.effect("repairs an unknown clause ref once", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* run([
        () =>
          Effect.succeed(
            generation(assessment({ citedClauseRefs: ["9.9"] })),
          ),
        () => Effect.succeed(generation(assessment())),
      ]);

      expect(result.status).toBe("SUCCESS");
      expect(calls).toHaveLength(2);
      expect(calls[1].prompt).toContain("The previous response was rejected");
      expect(calls[1].prompt).toContain("not part of the claim");
    }),
  );

  it.effect("fails after the fallback returns an invalid assessment", () =>
    Effect.gen(function* () {
      const invalid = () =>
        Effect.succeed(
          generation(assessment({ matchedExclusions: ["4.2"] })),
        );
      const { result, calls } = yield* run([invalid, invalid, invalid]);

      expect(result.status).toBe("FAILED");
      expect(calls).toHaveLength(3);

      if (result.status === "FAILED") {
        expect(result.reason).toBe("INVALID_OUTPUT");
      }
    }),
  );

  it.effect("returns a model failure when the fallback is transient", () =>
    Effect.gen(function* () {
      const invalid = () =>
        Effect.fail(
          new LlmInvalidOutputError({
            message: "invalid",
            modelId: "test/primary",
          }),
        );
      const { result } = yield* run([
        invalid,
        invalid,
        () =>
          Effect.fail(
            new LlmTransientError({
              message: "network",
              modelId: "test/fallback",
            }),
          ),
      ]);

      expect(result.status).toBe("FAILED");

      if (result.status === "FAILED") {
        expect(result.reason).toBe("MODEL_FAILED");
      }
    }),
  );
});
