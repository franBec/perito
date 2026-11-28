import { and, eq, lt, lte, or, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import { jobs } from "@/db/schema";
import { Db } from "@/effect/services/db";
import { DatabaseError } from "@/lib/errors";

import type { Job } from "../../domain/job";
import { DEFAULT_MAX_ATTEMPTS } from "../../domain/retry";
import {
  JobsRepository,
  type JobsRepositoryShape,
} from "../../application/ports/jobs-repository";

function toJob(row: typeof jobs.$inferSelect): Job {
  return {
    id: row.id,
    claimId: row.claimId,
    step: row.step,
    payload: row.payload,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    runAfter: row.runAfter,
    leaseUntil: row.leaseUntil,
    lockedBy: row.lockedBy,
    idempotencyKey: row.idempotencyKey,
    lastError: row.lastError,
    result: row.result,
  };
}

export const JobsRepositoryLive = Layer.effect(
  JobsRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      enqueue: (input) =>
        Effect.tryPromise({
          try: async () => {
            const now = input.now;

            const [inserted] = await db
              .insert(jobs)
              .values({
                id: input.id,
                claimId: input.claimId ?? null,
                step: input.step,
                payload: input.payload ?? {},
                status: "PENDING",
                attempts: 0,
                maxAttempts: input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
                runAfter: input.runAfter ?? now,
                idempotencyKey: input.idempotencyKey ?? input.id,
                createdAt: now,
                updatedAt: now,
              })
              .onConflictDoNothing({ target: jobs.idempotencyKey })
              .returning();

            if (inserted) {
              return toJob(inserted);
            }

            const [existing] = await db
              .select()
              .from(jobs)
              .where(eq(jobs.idempotencyKey, input.idempotencyKey ?? input.id))
              .limit(1);

            if (!existing) {
              throw new Error("Enqueue lost its idempotent job row");
            }

            return toJob(existing);
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      claimNext: ({ workerId, now, leaseMs }) =>
        Effect.tryPromise({
          try: () =>
            db.transaction(async (tx) => {
              const [candidate] = await tx
                .select()
                .from(jobs)
                .where(
                  or(
                    and(eq(jobs.status, "PENDING"), lte(jobs.runAfter, now)),
                    and(eq(jobs.status, "RUNNING"), lt(jobs.leaseUntil, now)),
                  ),
                )
                .orderBy(jobs.runAfter, jobs.createdAt)
                .limit(1)
                .for("update", { skipLocked: true });

              if (!candidate) {
                return null;
              }

              const [claimed] = await tx
                .update(jobs)
                .set({
                  status: "RUNNING",
                  attempts: sql`${jobs.attempts} + 1`,
                  leaseUntil: new Date(now.getTime() + leaseMs),
                  lockedBy: workerId,
                  updatedAt: now,
                })
                .where(eq(jobs.id, candidate.id))
                .returning();

              return claimed ? toJob(claimed) : null;
            }),
          catch: (cause) => new DatabaseError({ cause }),
        }),

      complete: ({ jobId, result, now }) =>
        Effect.tryPromise({
          try: async () => {
            await db
              .update(jobs)
              .set({
                status: "COMPLETED",
                result,
                leaseUntil: null,
                lockedBy: null,
                completedAt: now,
                updatedAt: now,
              })
              .where(eq(jobs.id, jobId));
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      reschedule: ({ jobId, runAfter, error, now }) =>
        Effect.tryPromise({
          try: async () => {
            await db
              .update(jobs)
              .set({
                status: "PENDING",
                runAfter,
                leaseUntil: null,
                lockedBy: null,
                lastError: error,
                updatedAt: now,
              })
              .where(eq(jobs.id, jobId));
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      deadLetter: ({ jobId, error, now }) =>
        Effect.tryPromise({
          try: async () => {
            await db
              .update(jobs)
              .set({
                status: "DEAD",
                leaseUntil: null,
                lockedBy: null,
                lastError: error,
                completedAt: now,
                updatedAt: now,
              })
              .where(eq(jobs.id, jobId));
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    } satisfies JobsRepositoryShape;
  }),
);
