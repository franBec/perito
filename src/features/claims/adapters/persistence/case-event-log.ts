import { desc, eq, sql } from "drizzle-orm";

import type { db } from "@/db";
import { caseEvents, claims } from "@/db/schema";

import {
  CASE_EVENT_HASH_VERSION,
  caseEventHash,
  normalizeCaseEventPayload,
} from "../../domain/audit-chain";

export type CaseEventTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type CaseEventInput = {
  id: string;
  claimId: string;
  actor: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: Date;
};

export type AppendedCaseEvent = {
  id: string;
  seq: number;
  prevHash: string | null;
  hash: string;
};

export async function appendCaseEvents(
  tx: CaseEventTx,
  events: CaseEventInput[],
): Promise<AppendedCaseEvent[]> {
  if (events.length === 0) {
    return [];
  }

  const claimId = events[0].claimId;

  if (events.some((event) => event.claimId !== claimId)) {
    throw new Error("A case event batch must belong to one claim.");
  }

  const [claimRow] = await tx
    .select({ id: claims.id })
    .from(claims)
    .where(eq(claims.id, claimId))
    .for("update");

  if (claimRow === undefined) {
    throw new Error(`Claim ${claimId} is missing for a case event append.`);
  }

  const [lastRow] = await tx
    .select({ seq: caseEvents.seq, hash: caseEvents.hash })
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId))
    .orderBy(desc(caseEvents.seq))
    .limit(1);

  let seq = lastRow?.seq ?? 0;
  let prevHash = lastRow?.hash ?? null;

  const rows = events.map((event) => {
    seq += 1;

    const payload = normalizeCaseEventPayload(event.payload);
    const hash = caseEventHash({
      claimId: event.claimId,
      seq,
      id: event.id,
      actor: event.actor,
      type: event.type,
      payload,
      createdAt: event.createdAt.toISOString(),
      prevHash,
      hashVersion: CASE_EVENT_HASH_VERSION,
    });

    const row = {
      id: event.id,
      claimId: event.claimId,
      actor: event.actor,
      type: event.type,
      payload,
      seq,
      prevHash,
      hash,
      hashVersion: CASE_EVENT_HASH_VERSION,
      createdAt: event.createdAt,
    };

    prevHash = hash;

    return row;
  });

  await tx.insert(caseEvents).values(rows);

  const last = rows[rows.length - 1];

  await tx
    .update(claims)
    .set({
      auditHeadHash: last.hash,
      auditEventCount: sql`${claims.auditEventCount} + ${rows.length}`,
    })
    .where(eq(claims.id, claimId));

  return rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    prevHash: row.prevHash,
    hash: row.hash,
  }));
}
