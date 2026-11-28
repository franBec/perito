import { eq } from "drizzle-orm";
import { Effect, Layer } from "effect";

import { claims, clients, policies } from "@/db/schema";
import { Db } from "@/effect/services/db";
import type { ClaimDetail } from "@/features/claims/application/dto";
import {
  ClaimsRepository,
  type ClaimsRepositoryShape,
} from "@/features/claims/application/ports/claims-repository";
import { claimStateLabel } from "@/features/claims/domain/claim";
import { DatabaseError } from "@/lib/errors";

export const ClaimsRepositoryLive = Layer.effect(
  ClaimsRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      findDetailById: (id: string) =>
        Effect.tryPromise({
          try: async (): Promise<ClaimDetail | null> => {
            const [row] = await db
              .select({
                id: claims.id,
                state: claims.state,
                summary: claims.summary,
                clientName: clients.name,
                clientEmail: clients.email,
                clientPhone: clients.phone,
                insurer: policies.insurer,
                policyNumber: policies.policyNumber,
                plate: policies.plate,
                franquiaCents: policies.franquiaCents,
              })
              .from(claims)
              .leftJoin(clients, eq(claims.clientId, clients.id))
              .leftJoin(policies, eq(claims.policyId, policies.id))
              .where(eq(claims.id, id))
              .limit(1);

            if (!row) {
              return null;
            }

            const client =
              row.clientName !== null &&
              row.clientEmail !== null &&
              row.clientPhone !== null
                ? {
                    name: row.clientName,
                    email: row.clientEmail,
                    phone: row.clientPhone,
                  }
                : null;

            const policy =
              row.insurer !== null &&
              row.policyNumber !== null &&
              row.plate !== null &&
              row.franquiaCents !== null
                ? {
                    insurer: row.insurer,
                    policyNumber: row.policyNumber,
                    plate: row.plate,
                    franquiaCents: row.franquiaCents,
                  }
                : null;

            return {
              id: row.id,
              state: row.state,
              stateLabel: claimStateLabel(row.state),
              summary: row.summary,
              client,
              policy,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    } satisfies ClaimsRepositoryShape;
  }),
);
