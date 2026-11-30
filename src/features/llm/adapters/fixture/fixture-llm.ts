import { Effect, Layer } from "effect";

import {
  isLlmCallError,
  LlmConfigurationError,
  LlmInvalidOutputError,
  type LlmCallError,
} from "@/lib/errors";

import type {
  LlmGenerateObjectInput,
  LlmGeneration,
  LlmShape,
} from "../../application/ports/llm";
import { Llm } from "../../application/ports/llm";

type FixtureCitation = {
  documentId: string;
  pageNumber: number;
  quote: string;
};

type FixtureCitedString = {
  value: string | null;
  confidence: number;
  citation: FixtureCitation | null;
};

type FixtureCitedBoolean = {
  value: boolean | null;
  confidence: number;
  citation: FixtureCitation | null;
};

export type FixtureClaimFacts = {
  policyNumber: FixtureCitedString;
  insuredName: FixtureCitedString;
  nif: FixtureCitedString;
  plate: FixtureCitedString;
  eventDate: FixtureCitedString;
  eventPlace: FixtureCitedString;
  description: FixtureCitedString;
  counterparty: FixtureCitedString;
  injury: FixtureCitedBoolean;
};

type FixturePolicyClause = {
  clauseRef: string;
  title: string;
  coverageTopic: string;
  documentId: string;
  pageNumber: number;
  quote: string;
  confidence: number;
};

type PageRef = {
  documentId: string;
  pageNumber: number;
  text: string;
};

type LineHit = {
  documentId: string;
  pageNumber: number;
  line: string;
};

const MISSING: FixtureCitedString = {
  value: null,
  confidence: 0,
  citation: null,
};

const MISSING_INJURY: FixtureCitedBoolean = {
  value: null,
  confidence: 0,
  citation: null,
};

function pagesOf(
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
): PageRef[] {
  return metadata.documents.flatMap((document) =>
    document.pages.map((page) => ({
      documentId: document.id,
      pageNumber: page.pageNumber,
      text: page.text,
    })),
  );
}

function findLine(
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
  needle: string,
): LineHit | null {
  const lowerNeedle = needle.toLowerCase();

  for (const page of pagesOf(metadata)) {
    for (const rawLine of page.text.split(/\r?\n/)) {
      if (rawLine.toLowerCase().includes(lowerNeedle)) {
        return {
          documentId: page.documentId,
          pageNumber: page.pageNumber,
          line: rawLine.trim(),
        };
      }
    }
  }

  return null;
}

function findPlaceholderLine(
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
): (LineHit & { placeholder: string }) | null {
  for (const page of pagesOf(metadata)) {
    for (const rawLine of page.text.split(/\r?\n/)) {
      const match = rawLine.match(/\[\[PLATE_\d+\]\]/);

      if (match !== null) {
        return {
          documentId: page.documentId,
          pageNumber: page.pageNumber,
          line: rawLine.trim(),
          placeholder: match[0],
        };
      }
    }
  }

  return null;
}

function valueAfter(line: string, prefix: string): string | null {
  const index = line.toLowerCase().indexOf(prefix.toLowerCase());

  if (index < 0) {
    return null;
  }

  const value = line.slice(index + prefix.length).trim();

  return value.length > 0 ? value : null;
}

function found(value: string, hit: LineHit): FixtureCitedString {
  return {
    value,
    confidence: 95,
    citation: {
      documentId: hit.documentId,
      pageNumber: hit.pageNumber,
      quote: hit.line,
    },
  };
}

function foundInjury(value: boolean, hit: LineHit): FixtureCitedBoolean {
  return {
    value,
    confidence: 95,
    citation: {
      documentId: hit.documentId,
      pageNumber: hit.pageNumber,
      quote: hit.line,
    },
  };
}

function injuryField(
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
): FixtureCitedBoolean {
  const positive = findLine(metadata, "Lesão: Sim");
  const positiveAlt = positive ?? findLine(metadata, "Ferido: Sim");

  if (positiveAlt !== null) {
    return foundInjury(true, positiveAlt);
  }

  const negative = findLine(metadata, "Lesão: Não");

  if (negative !== null) {
    return foundInjury(false, negative);
  }

  return MISSING_INJURY;
}

function stringField(
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
  needle: string,
): FixtureCitedString {
  const hit = findLine(metadata, needle);

  if (hit === null) {
    return MISSING;
  }

  const value = valueAfter(hit.line, needle);

  return value === null ? MISSING : found(value, hit);
}

export function generateFixtureFacts(
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
): FixtureClaimFacts {
  const plateHit = findPlaceholderLine(metadata);

  return {
    policyNumber: stringField(metadata, "Número de apólice:"),
    insuredName: stringField(metadata, "Segurada:"),
    nif: stringField(metadata, "NIF:"),
    plate: plateHit === null ? MISSING : found(plateHit.placeholder, plateHit),
    eventDate: stringField(metadata, "Data do sinistro:"),
    eventPlace: stringField(metadata, "Local do sinistro:"),
    description: stringField(metadata, "Descrição:"),
    counterparty: stringField(metadata, "Opositor:"),
    injury: injuryField(metadata),
  };
}

const CLAUSE_TOPIC_TITLES: Record<string, string> = {
  COVERAGE: "Coverage",
  FRANCHISE: "Franchise",
  EXCLUSION: "Exclusion",
  NOTIFICATION_DEADLINE: "Notification deadline",
  DOCUMENTATION: "Required documents",
  OTHER: "Policy clause",
};

export function fixtureCoverageTopic(text: string): string {
  if (/exclu/i.test(text)) {
    return "EXCLUSION";
  }

  if (/franquia/i.test(text)) {
    return "FRANCHISE";
  }

  if (/prazo|comunicar|participa/i.test(text)) {
    return "NOTIFICATION_DEADLINE";
  }

  if (/declara[çc][ãa]o|documento/i.test(text)) {
    return "DOCUMENTATION";
  }

  if (/cobertura|colis[ãa]o/i.test(text)) {
    return "COVERAGE";
  }

  return "OTHER";
}

const CLAUSE_HEADING = /^Cl[áa]usula\s+([0-9]+(?:\.[0-9]+)*)\s*$/i;
const CLAUSE_INLINE = /^Cl[áa]usula\s+([0-9]+(?:\.[0-9]+)*)\s*[-–—:]\s*(.+)$/i;

export function generateFixturePolicyClauses(
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
): { clauses: FixturePolicyClause[] } {
  const clauses: FixturePolicyClause[] = [];

  for (const page of pagesOf(metadata)) {
    const lines = page.text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    for (const [index, line] of lines.entries()) {
      const inline = line.match(CLAUSE_INLINE);
      const heading = inline === null ? line.match(CLAUSE_HEADING) : null;
      const clauseRef = inline?.[1] ?? heading?.[1];
      const quote = inline?.[2] ?? lines[index + 1];

      if (clauseRef === undefined || quote === undefined) {
        continue;
      }

      const coverageTopic = fixtureCoverageTopic(quote);

      clauses.push({
        clauseRef,
        title: CLAUSE_TOPIC_TITLES[coverageTopic] ?? "Policy clause",
        coverageTopic,
        documentId: page.documentId,
        pageNumber: page.pageNumber,
        quote,
        confidence: 92,
      });
    }
  }

  return { clauses };
}

export function generateFixtureCoverage(
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
): unknown {
  const coverage = metadata.coverage;

  if (coverage === undefined) {
    throw new Error("The fixture coverage metadata is missing.");
  }

  const clauses = coverage.clauses;
  const description = coverage.claim.description ?? "";
  const exclusion = clauses.find(
    (clause) => clause.coverageTopic === "EXCLUSION",
  );

  if (
    exclusion !== undefined &&
    /sem carta|sem licen[çc]a|sem habilita/i.test(description)
  ) {
    return {
      verdict: "NOT_COVERED",
      summary:
        "The policy excludes damage caused by a driver without a valid licence.",
      citedClauseRefs: [exclusion.clauseRef],
      matchedExclusions: [exclusion.clauseRef],
      franchiseClauseRef: null,
      notificationDeadline: null,
      notificationClauseRef: null,
      confidence: 92,
    };
  }

  const franchise = clauses.find(
    (clause) => clause.coverageTopic === "FRANCHISE",
  );
  const deadline = clauses.find(
    (clause) => clause.coverageTopic === "NOTIFICATION_DEADLINE",
  );
  const coverageClause = clauses.find(
    (clause) => clause.coverageTopic === "COVERAGE",
  );
  const citedClauseRefs = [
    franchise?.clauseRef,
    deadline?.clauseRef,
    coverageClause?.clauseRef,
  ].filter((clauseRef): clauseRef is string => clauseRef !== undefined);

  if (citedClauseRefs.length === 0) {
    throw new Error("The fixture coverage metadata has no citable clause.");
  }

  const franquia = (coverage.policy.franquiaCents / 100).toFixed(2);

  return {
    verdict: "COVERED",
    summary: `Collision damage is covered by the policy. The franquia is €${franquia}.`,
    citedClauseRefs,
    matchedExclusions: [],
    franchiseClauseRef: franchise?.clauseRef ?? null,
    notificationDeadline: deadline === undefined ? null : "Eight days",
    notificationClauseRef: deadline?.clauseRef ?? null,
    confidence: 92,
  };
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

type FixtureGenerator = (
  metadata: LlmGenerateObjectInput<unknown>["metadata"],
) => unknown;

const FIXTURE_GENERATORS: Record<string, FixtureGenerator> = {
  claim_facts: generateFixtureFacts,
  policy_clauses: generateFixturePolicyClauses,
  coverage_assessment: generateFixtureCoverage,
};

export const FixtureLlm: LlmShape = {
  generateObject: <T>(
    input: LlmGenerateObjectInput<T>,
  ): Effect.Effect<LlmGeneration<T>, LlmCallError> =>
    Effect.try({
      try: () => {
        const modelId = `fixture/${input.model}`;
        const generator = FIXTURE_GENERATORS[input.schemaName];

        if (generator === undefined) {
          throw new LlmConfigurationError({
            message: `The fixture does not support schema ${input.schemaName}.`,
            modelId,
          });
        }

        const candidate = generator(input.metadata);
        const rawText = JSON.stringify(candidate);

        return {
          object: input.schema.parse(candidate),
          modelId,
          inputTokens: estimateTokens(input.system + input.prompt),
          outputTokens: estimateTokens(rawText),
          costUsdMicros: 0,
          latencyMs: Math.max(
            1,
            Math.ceil((input.system.length + input.prompt.length) / 400),
          ),
          rawText,
        };
      },
      catch: (cause) =>
        isLlmCallError(cause)
          ? cause
          : new LlmInvalidOutputError({
              message: `The fixture could not produce schema-valid output for ${input.schemaName}.`,
              modelId: `fixture/${input.model}`,
              cause,
            }),
    }),
};

export const FixtureLlmLive = Layer.succeed(Llm, FixtureLlm);
