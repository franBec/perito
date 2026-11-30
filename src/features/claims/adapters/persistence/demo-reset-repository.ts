import { eq, inArray, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import { claims, clients, documents, policies } from "@/db/schema";
import { Db } from "@/effect/services/db";
import { DatabaseError } from "@/lib/errors";

import {
  DemoResetRepository,
  type DemoResetCounts,
} from "../../application/ports/demo-reset-repository";
import { DEMO_SEED_ACTOR } from "../../domain/demo-seed";
import { appendCaseEvents } from "./case-event-log";

const DEMO_RESET_LOCK_KEY = 2_147_483_001;

export const DemoResetRepositoryLive = Layer.effect(
  DemoResetRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      listEvalClaimIds: () =>
        Effect.tryPromise({
          try: async () => {
            const rows = await db
              .select({ id: claims.id })
              .from(claims)
              .where(eq(claims.isEval, true));

            return rows.map((row) => row.id);
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      reset: (input) =>
        Effect.tryPromise({
          try: async (): Promise<DemoResetCounts> => {
            return await db.transaction(async (tx) => {
              await tx.execute(
                sql`select pg_advisory_xact_lock(${DEMO_RESET_LOCK_KEY})`,
              );

              const [claimCount] = await tx
                .select({ value: sql<number>`count(*)::int` })
                .from(claims)
                .where(eq(claims.isEval, false));
              const [documentCount] = await tx
                .select({ value: sql<number>`count(*)::int` })
                .from(documents)
                .innerJoin(claims, eq(documents.claimId, claims.id))
                .where(eq(claims.isEval, false));
              const [evalCount] = await tx
                .select({ value: sql<number>`count(*)::int` })
                .from(claims)
                .where(eq(claims.isEval, true));

              // Jobs first: no new demo work can be claimed after this point.
              await tx.execute(sql`
                delete from jobs
                where claim_id is null
                  or not exists (
                    select 1 from claims c
                    where c.id = jobs.claim_id and c.is_eval = true
                  )
              `);

              // Every child row follows the claim cascade.
              await tx.delete(claims).where(eq(claims.isEval, false));
              await tx
                .delete(policies)
                .where(inArray(policies.id, input.definition.policies));
              await tx
                .delete(clients)
                .where(inArray(clients.id, input.definition.clients));

              for (const statement of input.statements) {
                await tx.execute(sql.raw(statement));
              }

              for (const event of input.definition.claims) {
                await appendCaseEvents(tx, [
                  {
                    id: event.eventId,
                    claimId: event.claimId,
                    actor: DEMO_SEED_ACTOR,
                    type: "CLAIM_RECEIVED",
                    payload: event.payload,
                    createdAt: input.now,
                  },
                ]);
              }

              return {
                claimsDeleted: claimCount?.value ?? 0,
                documentsDeleted: documentCount?.value ?? 0,
                evalClaimsKept: evalCount?.value ?? 0,
              };
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    };
  }),
);
