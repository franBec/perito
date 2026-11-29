import { Effect } from "effect";

import type { LlmGeneration, SensitiveRedactor } from "@/features/llm";

import {
  claimFactsCitationIssues,
  claimFactsNeedsHuman,
  claimFactsShapeIssues,
  type ClaimFactField,
  type ClaimFacts,
  type CitationPageIndex,
} from "../domain/claim-facts";
import type { AgentLlmCallRecord } from "./agent-trace-records";
import {
  generateCitedObjectWithLlm,
  type CitedCall,
  type CitedCallInput,
  type CitedFailureReason,
} from "./cited-generation";

export type ClaimFactsFailureReason = CitedFailureReason;

export type ClaimFactsCallInput = CitedCallInput;

export type ClaimFactsCall = CitedCall<ClaimFacts>;

export type ClaimFactsAttemptResult =
  | {
      status: "SUCCESS";
      facts: ClaimFacts;
      generation: LlmGeneration<ClaimFacts>;
      calls: AgentLlmCallRecord[];
      needsHuman: boolean;
      missingRequiredFields: ClaimFactField[];
      lowConfidenceFields: ClaimFactField[];
      reasons: string[];
    }
  | {
      status: "FAILED";
      calls: AgentLlmCallRecord[];
      reason: CitedFailureReason;
      message: string;
    };

type CitedValue<T> = {
  value: T | null;
  confidence: number;
  citation: {
    documentId: string;
    pageNumber: number;
    quote: string;
  } | null;
};

function restoreFact<T>(
  fact: CitedValue<T>,
  redactor: SensitiveRedactor,
): CitedValue<T> {
  return {
    value:
      typeof fact.value === "string"
        ? (redactor.restore(fact.value) as T)
        : fact.value,
    confidence: fact.confidence,
    citation:
      fact.citation === null
        ? null
        : {
            ...fact.citation,
            quote: redactor.restore(fact.citation.quote),
          },
  };
}

export function restoreClaimFacts(
  facts: ClaimFacts,
  redactor: SensitiveRedactor,
): ClaimFacts {
  return {
    policyNumber: restoreFact(facts.policyNumber, redactor),
    insuredName: restoreFact(facts.insuredName, redactor),
    nif: restoreFact(facts.nif, redactor),
    plate: restoreFact(facts.plate, redactor),
    eventDate: restoreFact(facts.eventDate, redactor),
    eventPlace: restoreFact(facts.eventPlace, redactor),
    description: restoreFact(facts.description, redactor),
    counterparty: restoreFact(facts.counterparty, redactor),
    injury: restoreFact(facts.injury, redactor),
  };
}

export function generateClaimFactsWithLlm(input: {
  system: string;
  prompt: string;
  schemaName: string;
  redactor: SensitiveRedactor;
  pages: CitationPageIndex;
  now: () => Date;
  call: ClaimFactsCall;
}): Effect.Effect<ClaimFactsAttemptResult, never, never> {
  return generateCitedObjectWithLlm<ClaimFacts>({
    system: input.system,
    prompt: input.prompt,
    schemaName: input.schemaName,
    redactor: input.redactor,
    now: input.now,
    call: input.call,
    validate: (generation) => {
      const facts = restoreClaimFacts(generation.object, input.redactor);
      const issues = [
        ...claimFactsShapeIssues(facts),
        ...claimFactsCitationIssues(facts, input.pages),
      ];

      if (issues.length === 0) {
        return { ok: true, value: facts };
      }

      return {
        ok: false,
        issues: issues.map((issue) => issue.message),
        previousText: input.redactor.redact(JSON.stringify(generation.object)),
      };
    },
  }).pipe(
    Effect.map((result): ClaimFactsAttemptResult => {
      if (result.status === "FAILED") {
        return result;
      }

      const needs = claimFactsNeedsHuman(result.value);

      return {
        status: "SUCCESS",
        facts: result.value,
        generation: result.generation,
        calls: result.calls,
        needsHuman: needs.needsHuman,
        missingRequiredFields: needs.missingRequiredFields,
        lowConfidenceFields: needs.lowConfidenceFields,
        reasons: needs.reasons,
      };
    }),
  );
}
