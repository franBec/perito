import { Effect } from "effect";

import type { LlmGeneration, SensitiveRedactor } from "@/features/llm";

import type { CitationPageIndex } from "../domain/citation";
import {
  policyClauseIssues,
  type PolicyClause,
  type PolicyClauses,
} from "../domain/policy-clauses";
import type { AgentLlmCallRecord } from "./agent-trace-records";
import {
  generateCitedObjectWithLlm,
  type CitedCall,
  type CitedCallInput,
  type CitedFailureReason,
} from "./cited-generation";

export type PolicyClausesCallInput = CitedCallInput;

export type PolicyClausesCall = CitedCall<PolicyClauses>;

export type PolicyClausesAttemptResult =
  | {
      status: "SUCCESS";
      clauses: PolicyClause[];
      generation: LlmGeneration<PolicyClauses>;
      calls: AgentLlmCallRecord[];
    }
  | {
      status: "FAILED";
      calls: AgentLlmCallRecord[];
      reason: CitedFailureReason;
      message: string;
    };

export function restorePolicyClauses(
  clauses: PolicyClauses,
  redactor: SensitiveRedactor,
): PolicyClauses {
  return {
    clauses: clauses.clauses.map((clause) => ({
      ...clause,
      title: redactor.restore(clause.title),
      quote: redactor.restore(clause.quote),
    })),
  };
}

export function generatePolicyClausesWithLlm(input: {
  system: string;
  prompt: string;
  schemaName: string;
  redactor: SensitiveRedactor;
  pages: CitationPageIndex;
  policyDocumentId: string;
  now: () => Date;
  call: PolicyClausesCall;
}): Effect.Effect<PolicyClausesAttemptResult, never, never> {
  return generateCitedObjectWithLlm<PolicyClauses>({
    system: input.system,
    prompt: input.prompt,
    schemaName: input.schemaName,
    redactor: input.redactor,
    now: input.now,
    call: input.call,
    validate: (generation) => {
      const restored = restorePolicyClauses(generation.object, input.redactor);
      const issues = policyClauseIssues(
        restored.clauses,
        input.pages,
        input.policyDocumentId,
      );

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
    Effect.map((result): PolicyClausesAttemptResult => {
      if (result.status === "FAILED") {
        return result;
      }

      return {
        status: "SUCCESS",
        clauses: result.value.clauses,
        generation: result.generation,
        calls: result.calls,
      };
    }),
  );
}
