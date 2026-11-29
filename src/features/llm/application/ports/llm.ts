import { Context, type Effect } from "effect";
import type { ZodType } from "zod";

import type { LlmCallError } from "@/lib/errors";

export type LlmModelChoice = "primary" | "fallback";

export type LlmDocumentMetadata = {
  id: string;
  filename: string;
  pages: Array<{ pageNumber: number; text: string }>;
};

export type LlmGenerateObjectInput<T> = {
  schema: ZodType<T>;
  schemaName: string;
  schemaDescription?: string;
  system: string;
  prompt: string;
  model: LlmModelChoice;
  metadata: {
    documents: LlmDocumentMetadata[];
  };
};

export type LlmGeneration<T> = {
  object: T;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costUsdMicros: number | null;
  latencyMs: number;
  rawText: string;
};

export interface LlmShape {
  generateObject<T>(
    input: LlmGenerateObjectInput<T>,
  ): Effect.Effect<LlmGeneration<T>, LlmCallError>;
}

export class Llm extends Context.Service<Llm, LlmShape>()("Llm") {}
