import type { LlmModelChoice } from "@/features/llm";

import type { AgentStepStatus, LlmCallStatus } from "../domain/agent-trace";

export type ClaimFactsCallRecord = {
  id: string;
  attempt: number;
  model: string;
  modelChoice: LlmModelChoice;
  status: LlmCallStatus;
  inputTokens: number;
  outputTokens: number;
  costUsdMicros: number | null;
  latencyMs: number;
  request: {
    system: string;
    prompt: string;
    schemaName: string;
    model: LlmModelChoice;
  };
  response: {
    text: string;
    object?: unknown;
  } | null;
  error: string | null;
  createdAt: Date;
};

export type ClaimFactsRunRecord = {
  id: string;
  status: "COMPLETED" | "ESCALATED" | "FAILED";
  model: string;
  promptVersion: string;
  startedAt: Date;
  finishedAt: Date;
  inputTokens: number;
  outputTokens: number;
  costUsdMicros: number | null;
  latencyMs: number;
  error: string | null;
};

export type ClaimFactsStepRecord = {
  id: string;
  name: string;
  status: AgentStepStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error: string | null;
  latencyMs: number;
  createdAt: Date;
};
