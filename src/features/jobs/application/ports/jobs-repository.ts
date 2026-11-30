import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { Job } from "../../domain/job";

export type EnqueueJobInput = {
  step: string;
  payload?: Record<string, unknown>;
  claimId?: string | null;
  maxAttempts?: number;
  runAfter?: Date;
  idempotencyKey?: string;
  now: Date;
};

export interface JobsRepositoryShape {
  enqueue(
    input: EnqueueJobInput & { id: string },
  ): Effect.Effect<Job, AppError>;
  claimNext(input: {
    workerId: string;
    now: Date;
    leaseMs: number;
  }): Effect.Effect<Job | null, AppError>;
  complete(input: {
    jobId: string;
    result: unknown;
    now: Date;
  }): Effect.Effect<void, AppError>;
  reschedule(input: {
    jobId: string;
    runAfter: Date;
    error: string;
    now: Date;
  }): Effect.Effect<void, AppError>;
  deadLetter(input: {
    jobId: string;
    error: string;
    now: Date;
  }): Effect.Effect<void, AppError>;
}

export class JobsRepository extends Context.Service<
  JobsRepository,
  JobsRepositoryShape
>()("JobsRepository") {}
