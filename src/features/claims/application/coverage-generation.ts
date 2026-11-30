import { Effect } from "effect";

import type { LlmGeneration, SensitiveRedactor } from "@/features/llm";

import type {
  CoverageAssessment,
  CoverageClauseInput,
} from "../domain/coverage";
import { coverageAssessmentIssues } from "../domain/coverage";
import type { AgentLlmCallRecord } from "./agent-trace-records";
import {
  generateCitedObjectWithLlm,
  type CitedCall,
  type CitedCallInput,
  type CitedFailureReason,
} from "./cited-generation";

export type CoverageCallInput = CitedCallInput;

export type CoverageCall = CitedCall<CoverageAssessment>;

export type CoverageAttemptResult =
  | {
      status: "SUCCESS";
      assessment: CoverageAssessment;
      generation: LlmGeneration<CoverageAssessment>;
      calls: AgentLlmCallRecord[];
    }
  | {
      status: "FAILED";
      calls: AgentLlmCallRecord[];
      reason: CitedFailureReason;
      message: string;
    };

export function restoreCoverageAssessment(
  assessment: CoverageAssessment,
  redactor: SensitiveRedactor,
): CoverageAssessment {
  return {
    ...assessment,
    summary: redactor.restore(assessment.summary),
    notificationDeadline:
      assessment.notificationDeadline === null
        ? null
        : redactor.restore(assessment.notificationDeadline),
  };
}

export function generateCoverageWithLlm(input: {
  system: string;
  prompt: string;
  schemaName: string;
  redactor: SensitiveRedactor;
  clauses: CoverageClauseInput[];
  now: () => Date;
  call: CoverageCall;
}): Effect.Effect<CoverageAttemptResult, never, never> {
  return generateCitedObjectWithLlm<CoverageAssessment>({
    system: input.system,
    prompt: input.prompt,
    schemaName: input.schemaName,
    redactor: input.redactor,
    now: input.now,
    call: input.call,
    validate: (generation) => {
      const restored = restoreCoverageAssessment(
        generation.object,
        input.redactor,
      );
      const issues = coverageAssessmentIssues(restored, input.clauses);

      if (issues.length === 0) {
        return { ok: true, value: restored };
      }

      return {
        ok: false,
        issues: issues.map((issue) => issue.message),
        previousText: input.redactor.redact(JSON.stringify(generation.object)),
      };
    },
  }).pipe(
    Effect.map((result): CoverageAttemptResult => {
      if (result.status === "FAILED") {
        return result;
      }

      return {
        status: "SUCCESS",
        assessment: result.value,
        generation: result.generation,
        calls: result.calls,
      };
    }),
  );
}
