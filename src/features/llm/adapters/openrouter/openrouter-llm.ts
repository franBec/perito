import { Duration, Effect, Layer } from "effect";

import {
  isLlmCallError,
  LlmConfigurationError,
  LlmInvalidOutputError,
  LlmTransientError,
  type LlmCallError,
} from "@/lib/errors";

import type {
  LlmGenerateObjectInput,
  LlmGeneration,
  LlmShape,
} from "../../application/ports/llm";
import { Llm } from "../../application/ports/llm";

type OpenRouterLlmConfig = {
  apiKey: string | undefined;
  primaryModel: string;
  fallbackModel: string;
  timeoutMs: number;
};

function readCostUsdMicros(metadata: unknown): number | null {
  if (typeof metadata !== "object" || metadata === null) {
    return null;
  }

  const openrouter = (metadata as Record<string, unknown>).openrouter;

  if (typeof openrouter !== "object" || openrouter === null) {
    return null;
  }

  const usage = (openrouter as Record<string, unknown>).usage;

  if (typeof usage !== "object" || usage === null) {
    return null;
  }

  const cost = (usage as Record<string, unknown>).cost;

  return typeof cost === "number" && Number.isFinite(cost)
    ? Math.round(cost * 1_000_000)
    : null;
}

export function createOpenRouterLlm(config: OpenRouterLlmConfig): LlmShape {
  return {
    generateObject: <T>(
      input: LlmGenerateObjectInput<T>,
    ): Effect.Effect<LlmGeneration<T>, LlmCallError> => {
      const modelId =
        input.model === "primary" ? config.primaryModel : config.fallbackModel;

      if (config.apiKey === undefined || config.apiKey.length === 0) {
        return Effect.fail(
          new LlmConfigurationError({
            message: "The OpenRouter API key is not configured.",
            modelId,
          }),
        );
      }

      const apiKey = config.apiKey;

      return Effect.tryPromise({
        try: async (signal) => {
          const {
            APICallError,
            NoObjectGeneratedError,
            NoOutputGeneratedError,
            Output,
            TypeValidationError,
            generateText,
          } = await import("ai");
          const { createOpenRouter } = await import(
            "@openrouter/ai-sdk-provider"
          );

          const provider = createOpenRouter({
            apiKey,
            compatibility: "strict",
          });
          const model = provider.chat(modelId, {
            usage: { include: true },
            provider: { require_parameters: true },
          });
          const startedAt = Date.now();

          try {
            const result = await generateText({
              model,
              system: input.system,
              prompt: input.prompt,
              output: Output.object({
                schema: input.schema,
                name: input.schemaName,
                description: input.schemaDescription,
              }),
              temperature: 0,
              maxRetries: 0,
              abortSignal: signal,
            });

            return {
              object: result.output as T,
              modelId,
              inputTokens: result.usage.inputTokens ?? 0,
              outputTokens: result.usage.outputTokens ?? 0,
              costUsdMicros: readCostUsdMicros(result.providerMetadata),
              latencyMs: Date.now() - startedAt,
              rawText: result.text ?? "",
            };
          } catch (error) {
            const latencyMs = Date.now() - startedAt;

            if (NoObjectGeneratedError.isInstance(error)) {
              throw new LlmInvalidOutputError({
                message: "The model returned invalid structured output.",
                modelId,
                inputTokens: error.usage?.inputTokens ?? 0,
                outputTokens: error.usage?.outputTokens ?? 0,
                latencyMs,
                rawText: error.text,
                cause: error,
              });
            }

            if (
              TypeValidationError.isInstance(error) ||
              NoOutputGeneratedError.isInstance(error)
            ) {
              throw new LlmInvalidOutputError({
                message: "The model returned invalid structured output.",
                modelId,
                latencyMs,
                cause: error,
              });
            }

            if (APICallError.isInstance(error)) {
              throw new LlmTransientError({
                message:
                  error.statusCode === undefined
                    ? "The OpenRouter request failed."
                    : `The OpenRouter request failed (${error.statusCode}).`,
                modelId,
                latencyMs,
                cause: error,
              });
            }

            throw new LlmTransientError({
              message: "The OpenRouter request failed.",
              modelId,
              latencyMs,
              cause: error,
            });
          }
        },
        catch: (cause) =>
          isLlmCallError(cause)
            ? cause
            : new LlmTransientError({
                message: "The OpenRouter request failed.",
                modelId,
                cause,
              }),
      }).pipe(
        Effect.timeoutOrElse({
          duration: Duration.millis(config.timeoutMs),
          orElse: () =>
            Effect.fail(
              new LlmTransientError({
                message: "The OpenRouter request timed out.",
                modelId,
                latencyMs: config.timeoutMs,
              }),
            ),
        }),
      );
    },
  };
}

export function openRouterLlmLive(
  config: OpenRouterLlmConfig,
): Layer.Layer<Llm> {
  return Layer.succeed(Llm, createOpenRouterLlm(config));
}
