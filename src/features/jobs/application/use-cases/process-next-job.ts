import { Cause, Effect } from "effect";

import { isAppError, type AppError } from "@/lib/errors";

import type { Job } from "../../domain/job";
import { backoffDelayMs, shouldRetry } from "../../domain/retry";
import { JobsRepository } from "../ports/jobs-repository";

export type JobHandler<R = never> = (
  job: Job,
) => Effect.Effect<unknown, AppError, R>;

export type JobHandlers<R = never> = Record<string, JobHandler<R>>;

export type JobRunResult =
  | { processed: false }
  | {
      processed: true;
      job: Job;
      outcome: "COMPLETED" | "RETRY" | "DEAD";
      error?: string;
    };

export const processNextJob = Effect.fn("processNextJob")(
  function* <R = never>(input: {
    workerId: string;
    handlers: JobHandlers<R>;
    now: Date;
    leaseMs: number;
    backoffBaseMs: number;
    backoffMaxMs: number;
  }): Effect.fn.Return<
    JobRunResult,
    AppError,
    JobsRepository | R
  > {
    const repository = yield* JobsRepository;
    const job = yield* repository.claimNext({
      workerId: input.workerId,
      now: input.now,
      leaseMs: input.leaseMs,
    });

    if (job === null) {
      return { processed: false } as const;
    }

    const handler = input.handlers[job.step];

    if (handler === undefined) {
      const error = `Unknown job step: ${job.step}`;

      yield* repository.deadLetter({
        jobId: job.id,
        error,
        now: input.now,
      });

      return { processed: true, job, outcome: "DEAD", error } as const;
    }

    const outcome = yield* handler(job).pipe(
      Effect.map((result) => ({ ok: true as const, result })),
      Effect.catchCause((cause) =>
        Effect.succeed({ ok: false as const, cause }),
      ),
    );

    if (outcome.ok) {
      yield* repository.complete({
        jobId: job.id,
        result: outcome.result ?? null,
        now: input.now,
      });

      return { processed: true, job, outcome: "COMPLETED" } as const;
    }

    const failure: unknown = Cause.squash(outcome.cause);
    const appError = isAppError(failure) ? failure : null;
    const error = appError?.message ?? "Job handler crashed";
    const retryable = appError?.retryable === true;

    if (
      shouldRetry({
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        retryable,
      })
    ) {
      const delayMs = backoffDelayMs(
        job.attempts,
        input.backoffBaseMs,
        input.backoffMaxMs,
      );

      yield* repository.reschedule({
        jobId: job.id,
        runAfter: new Date(input.now.getTime() + delayMs),
        error,
        now: input.now,
      });

      return { processed: true, job, outcome: "RETRY", error } as const;
    }

    yield* repository.deadLetter({
      jobId: job.id,
      error,
      now: input.now,
    });

    return { processed: true, job, outcome: "DEAD", error } as const;
  },
);
