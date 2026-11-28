import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { Job } from "../../domain/job";
import { DEFAULT_MAX_ATTEMPTS } from "../../domain/retry";
import {
  JobsRepository,
  type EnqueueJobInput,
} from "../ports/jobs-repository";

export function enqueueJob(
  input: EnqueueJobInput,
): Effect.Effect<Job, AppError, JobsRepository> {
  return Effect.gen(function* () {
    const repository = yield* JobsRepository;

    return yield* repository.enqueue({
      ...input,
      id: randomUUID(),
      payload: input.payload ?? {},
      claimId: input.claimId ?? null,
      maxAttempts: Math.max(1, input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS),
      runAfter: input.runAfter ?? input.now,
      idempotencyKey: input.idempotencyKey ?? randomUUID(),
    });
  });
}
