import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  claims,
  clients,
  escalations,
  extractions,
  jobs,
  policies,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import { ConflictError, DatabaseError, NotFoundError } from "@/lib/errors";

import {
  PolicyMatchRepository,
  type PolicyMatchRepositoryShape,
} from "../../application/ports/policy-match-repository";
import type { ClaimState } from "../../domain/claim";
import {
  POLICY_MATCH_DETAILS,
  policyMatchDetailLabel,
  type PolicyMatchDetail,
} from "../../domain/policy-match";
import { canTransitionClaimState } from "../../domain/transitions";
import { appendCaseEvents } from "./case-event-log";

function toPolicyMatchDetail(value: unknown): PolicyMatchDetail | null {
  return typeof value === "string" &&
    (POLICY_MATCH_DETAILS as readonly string[]).includes(value)
    ? (value as PolicyMatchDetail)
    : null;
}

export const PolicyMatchRepositoryLive = Layer.effect(
  PolicyMatchRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      loadForMatch: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [claimRow] = await db
              .select({ id: claims.id, state: claims.state })
              .from(claims)
              .where(eq(claims.id, claimId))
              .limit(1);

            if (!claimRow) {
              return null;
            }

            const factRows = await db
              .select({
                field: extractions.field,
                value: extractions.value,
              })
              .from(extractions)
              .where(
                and(
                  eq(extractions.claimId, claimId),
                  inArray(extractions.field, [
                    "policyNumber",
                    "nif",
                    "insuredName",
                    "plate",
                  ]),
                ),
              );

            const facts = new Map(
              factRows.map((fact) => [fact.field, fact.value]),
            );

            const candidates = await db
              .select({
                policyId: policies.id,
                clientId: policies.clientId,
                policyNumber: policies.policyNumber,
                plate: policies.plate,
                clientName: clients.name,
                clientNif: clients.nif,
              })
              .from(policies)
              .innerJoin(clients, eq(policies.clientId, clients.id));

            return {
              claim: {
                id: claimRow.id,
                state: claimRow.state,
              },
              keys: {
                policyNumber: facts.get("policyNumber") ?? null,
                nif: facts.get("nif") ?? null,
                insuredName: facts.get("insuredName") ?? null,
                plate: facts.get("plate") ?? null,
              },
              candidates,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      saveMatch: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: () =>
              db.transaction(async (tx) => {
                const [claimRow] = await tx
                  .select({ state: claims.state, version: claims.version })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (!claimRow) {
                  return { kind: "not_found" as const };
                }

                if (claimRow.state === input.targetState) {
                  return {
                    kind: "ok" as const,
                    state: claimRow.state,
                    version: claimRow.version,
                  };
                }

                if (
                  !canTransitionClaimState(claimRow.state, input.targetState)
                ) {
                  return {
                    kind: "conflict" as const,
                    current: claimRow.state,
                  };
                }

                const [updated] = await tx
                  .update(claims)
                  .set({
                    state: input.targetState,
                    version: sql`${claims.version} + 1`,
                    updatedAt: input.now,
                    ...(input.policy === null
                      ? {}
                      : {
                          policyId: input.policy.policyId,
                          clientId: input.policy.clientId,
                          policyMatchMethod: input.method,
                        }),
                  })
                  .where(
                    and(
                      eq(claims.id, input.claimId),
                      eq(claims.state, claimRow.state),
                    ),
                  )
                  .returning({
                    state: claims.state,
                    version: claims.version,
                  });

                if (!updated) {
                  return {
                    kind: "conflict" as const,
                    current: claimRow.state,
                  };
                }

                await appendCaseEvents(tx, [
                  {
                    id: randomUUID(),
                    claimId: input.claimId,
                    actor: "worker",
                    type: "CLAIM_STATE_CHANGED",
                    payload: {
                      from: claimRow.state,
                      to: input.targetState,
                      version: updated.version,
                    },
                    createdAt: input.now,
                  },
                ]);

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: "worker",
                    type: input.event.type,
                    payload: input.event.payload,
                    createdAt: input.event.createdAt,
                  },
                ]);

                if (input.targetState === "NEEDS_HUMAN") {
                  const detail = toPolicyMatchDetail(
                    input.event.payload.detail,
                  );

                  await tx
                    .insert(escalations)
                    .values({
                      id: randomUUID(),
                      claimId: input.claimId,
                      runId: null,
                      reason: "UNMATCHED_POLICY",
                      detail:
                        detail === null
                          ? "The policy number, NIF and name + plate did not match any policy."
                          : policyMatchDetailLabel(detail),
                      status: "OPEN",
                      assignedTo: null,
                      createdAt: input.now,
                      updatedAt: input.now,
                    })
                    .onConflictDoNothing();
                }

                if (input.followUpJobs.length > 0) {
                  await tx
                    .insert(jobs)
                    .values(
                      input.followUpJobs.map((job) => ({
                        id: job.id,
                        claimId: input.claimId,
                        step: job.step,
                        payload: job.payload,
                        status: "PENDING" as const,
                        attempts: 0,
                        maxAttempts: 3,
                        runAfter: input.now,
                        idempotencyKey: job.idempotencyKey,
                        createdAt: input.now,
                        updatedAt: input.now,
                      })),
                    )
                    .onConflictDoNothing({ target: jobs.idempotencyKey });
                }

                const [returned] = await tx
                  .select({ state: claims.state, version: claims.version })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .limit(1);

                return returned === undefined
                  ? { kind: "not_found" as const }
                  : {
                      kind: "ok" as const,
                      state: returned.state as ClaimState,
                      version: returned.version,
                    };
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({ resource: "Claim", id: input.claimId }),
            );
          }

          if (result.kind === "conflict") {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} cannot move from ${result.current} to ${input.targetState}`,
                reason: "INVALID_STATE_TRANSITION",
              }),
            );
          }

          return { state: result.state, version: result.version };
        }),
    } satisfies PolicyMatchRepositoryShape;
  }),
);
