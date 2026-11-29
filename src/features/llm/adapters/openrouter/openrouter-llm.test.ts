import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import { claimFactsSchema } from "@/features/claims";
import { LlmTransientError } from "@/lib/errors";

import { createOpenRouterLlm } from "./openrouter-llm";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
}));

vi.mock("ai", () => ({
  APICallError: { isInstance: () => false },
  NoObjectGeneratedError: { isInstance: () => false },
  NoOutputGeneratedError: { isInstance: () => false },
  TypeValidationError: { isInstance: () => false },
  Output: { object: () => ({}) },
  generateText: mocks.generateText,
}));

vi.mock("@openrouter/ai-sdk-provider", () => ({
  createOpenRouter: () => ({ chat: () => ({}) }),
}));

const config = {
  apiKey: "test-key",
  primaryModel: "primary-model",
  fallbackModel: "fallback-model",
};

const input = {
  schema: claimFactsSchema,
  schemaName: "claim_facts",
  schemaDescription: "Claim facts",
  system: "system prompt",
  prompt: "document pages",
  model: "primary" as const,
  metadata: { documents: [] },
};

const generation = {
  output: {},
  text: "{}",
  usage: { inputTokens: 1, outputTokens: 2 },
  providerMetadata: {},
};

describe("openrouter llm adapter", () => {
  it("aborts the request and fails transient when the call times out", async () => {
    const signals: AbortSignal[] = [];

    mocks.generateText.mockImplementation(
      ({ abortSignal }: { abortSignal: AbortSignal }) => {
        signals.push(abortSignal);

        return new Promise((resolve) => {
          abortSignal.addEventListener("abort", () => resolve(generation));
        });
      },
    );

    const llm = createOpenRouterLlm({ ...config, timeoutMs: 10 });

    const error = await Effect.runPromise(
      Effect.flip(llm.generateObject(input)),
    );

    expect(error).toBeInstanceOf(LlmTransientError);

    if (!(error instanceof LlmTransientError)) {
      throw new Error(
        `Expected a transient LLM error, received ${error._tag}`,
      );
    }

    expect(error.message).toBe("The OpenRouter request timed out.");
    expect(error.latencyMs).toBe(10);
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(true);
  });

  it("passes an abort signal to the provider call", async () => {
    mocks.generateText.mockResolvedValue(generation);

    const llm = createOpenRouterLlm({ ...config, timeoutMs: 10_000 });

    const result = await Effect.runPromise(llm.generateObject(input));
    const [call] = mocks.generateText.mock.calls[0] as [
      { abortSignal: AbortSignal },
    ];

    expect(call.abortSignal).toBeInstanceOf(AbortSignal);
    expect(call.abortSignal.aborted).toBe(false);
    expect(result.modelId).toBe("primary-model");
  });
});
