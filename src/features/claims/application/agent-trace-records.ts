import type { LlmModelChoice } from "@/features/llm";

import type {
  AgentRunKind,
  AgentStepStatus,
  LlmCallStatus,
} from "../domain/agent-trace";

export type AgentLlmCallRecord = {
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

export type AgentRunRecord = {
  id: string;
  kind: AgentRunKind;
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

export type AgentStepRecord = {
  id: string;
  name: string;
  status: AgentStepStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error: string | null;
  latencyMs: number;
  createdAt: Date;
};

export function aggregateCallTotals(calls: AgentLlmCallRecord[]): {
  inputTokens: number;
  outputTokens: number;
  costUsdMicros: number | null;
  latencyMs: number;
} {
  const knownCosts = calls
    .map((call) => call.costUsdMicros)
    .filter((cost): cost is number => cost !== null);

  return {
    inputTokens: calls.reduce((total, call) => total + call.inputTokens, 0),
    outputTokens: calls.reduce((total, call) => total + call.outputTokens, 0),
    costUsdMicros:
      knownCosts.length === 0
        ? null
        : knownCosts.reduce((total, cost) => total + cost, 0),
    latencyMs: calls.reduce((total, call) => total + call.latencyMs, 0),
  };
}
