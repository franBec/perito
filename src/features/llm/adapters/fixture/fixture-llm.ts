import { Effect, Layer } from "effect";

import {
  isLlmCallError,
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
    nif: MISSING,
    plate: plateHit === null ? MISSING : found(plateHit.placeholder, plateHit),
    eventDate: MISSING,
    eventPlace: MISSING,
    description: stringField(metadata, "Descrição:"),
    counterparty: MISSING,
    injury: MISSING_INJURY,
  };
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export const FixtureLlm: LlmShape = {
  generateObject: <T>(
    input: LlmGenerateObjectInput<T>,
  ): Effect.Effect<LlmGeneration<T>, LlmCallError> =>
    Effect.try({
      try: () => {
        const facts = generateFixtureFacts(input.metadata);
        const rawText = JSON.stringify(facts);

        return {
          object: input.schema.parse(facts),
          modelId: `fixture/${input.model}`,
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
              message: "The fixture could not produce schema-valid claim facts.",
              modelId: `fixture/${input.model}`,
              cause,
            }),
    }),
};

export const FixtureLlmLive = Layer.succeed(Llm, FixtureLlm);
