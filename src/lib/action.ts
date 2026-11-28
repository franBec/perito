import type { Effect } from "effect";

import { runEffect, type AppServices } from "@/effect/runtime";

import type { AppErrorShape } from "./error-shape";
import { toAppErrorShape, statusFor } from "./error-shape";
import { isNextControlFlow } from "./framework-errors";
import { logger } from "./logger";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AppErrorShape };

export type FormState = {
  error: AppErrorShape | null;
};

export async function runAction<T, E>(
  effect: Effect.Effect<T, E, AppServices>,
): Promise<ActionResult<T>> {
  const traceId = crypto.randomUUID();

  try {
    const data = await runEffect(effect);

    return { ok: true, data };
  } catch (cause) {
    if (isNextControlFlow(cause)) {
      throw cause;
    }

    const error = toAppErrorShape(cause, traceId);
    const isServerError = statusFor(error.code) >= 500;
    const log = isServerError ? logger.error : logger.warn;
    log("Server action failed", {
      traceId,
      code: error.code,
      ...(isServerError ? { cause } : {}),
    });

    return { ok: false, error };
  }
}
