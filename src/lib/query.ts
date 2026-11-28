import "server-only";

import type { Effect } from "effect";

import { runEffect, type AppServices } from "@/effect/runtime";

import { toAppErrorShape, statusFor } from "./error-shape";
import { isNextControlFlow } from "./framework-errors";
import { logger } from "./logger";

export async function runQuery<A, E>(
  effect: Effect.Effect<A, E, AppServices>,
): Promise<A> {
  const traceId = crypto.randomUUID();

  try {
    return await runEffect(effect);
  } catch (cause) {
    if (isNextControlFlow(cause)) {
      throw cause;
    }

    const error = toAppErrorShape(cause, traceId);
    const isServerError = statusFor(error.code) >= 500;
    const log = isServerError ? logger.error : logger.warn;
    log("Server query failed", {
      traceId,
      code: error.code,
      ...(isServerError ? { cause } : {}),
    });

    throw new Error(error.message);
  }
}
