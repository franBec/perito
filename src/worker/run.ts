import { Effect } from "effect";

import { runEffect, type AppServices } from "@/effect/runtime";
import {
  processNextJob,
  type JobHandlers,
  type JobRunResult,
} from "@/features/jobs";
import { logger } from "@/lib/logger";

import type { WorkerConfig } from "./config";

function logOutcome(result: Extract<JobRunResult, { processed: true }>) {
  const fields = {
    jobId: result.job.id,
    step: result.job.step,
    attempts: result.job.attempts,
  };

  if (result.outcome === "COMPLETED") {
    logger.info("job.completed", fields);
    return;
  }

  if (result.outcome === "RETRY") {
    logger.warn("job.retry", { ...fields, error: result.error });
    return;
  }

  logger.error("job.dead", { ...fields, error: result.error });
}

export async function runWorkerOnce(
  config: WorkerConfig,
  handlers: JobHandlers<AppServices>,
): Promise<JobRunResult> {
  const result = await runEffect(
    processNextJob({
      workerId: config.workerId,
      handlers,
      now: config.now(),
      leaseMs: config.leaseMs,
      backoffBaseMs: config.backoffBaseMs,
      backoffMaxMs: config.backoffMaxMs,
    }),
  );

  if (result.processed) {
    logOutcome(result);
  }

  return result;
}

export async function runWorkerLoop(
  config: WorkerConfig,
  handlers: JobHandlers<AppServices>,
  isStopping: () => boolean = () => false,
): Promise<void> {
  logger.info("worker.started", {
    workerId: config.workerId,
    pollMs: config.pollMs,
    leaseMs: config.leaseMs,
  });

  while (!isStopping()) {
    try {
      const result = await runWorkerOnce(config, handlers);

      if (!result.processed) {
        await runEffect(Effect.sleep(config.pollMs));
      }
    } catch (error) {
      logger.error("worker.error", {
        workerId: config.workerId,
        message: error instanceof Error ? error.message : String(error),
      });

      await runEffect(Effect.sleep(config.pollMs));
    }
  }

  logger.info("worker.stopped", { workerId: config.workerId });
}
