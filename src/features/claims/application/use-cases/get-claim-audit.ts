import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimAuditView } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";
import { verifyCaseEventChain } from "../../domain/audit-chain";

export const getClaimAudit = Effect.fn("getClaimAudit")(
  function* (
    claimId: string,
  ): Effect.fn.Return<ClaimAuditView | null, AppError, ClaimsRepository> {
    const repository = yield* ClaimsRepository;
    const record = yield* repository.findAuditChain(claimId);

    if (record === null) {
      return null;
    }

    const verification = verifyCaseEventChain({
      rows: record.events,
      headHash: record.headHash,
      headCount: record.headCount,
    });
    const rowsBySeq = new Map(
      verification.rows.map((row) => [row.seq, row]),
    );

    return {
      claim: record.claim,
      status: verification.status,
      checked: verification.checked,
      legacy: verification.legacy,
      firstBrokenSeq: verification.firstBrokenSeq,
      detail: verification.detail,
      headHash: record.headHash,
      headCount: record.headCount,
      events: record.events.map((event) => {
        const row = rowsBySeq.get(event.seq);

        return {
          id: event.id,
          seq: event.seq,
          type: event.type,
          actor: event.actor,
          createdAt: event.createdAt,
          hash: event.hash,
          prevHash: event.prevHash,
          hashVersion: event.hashVersion,
          status: row?.status ?? "BROKEN",
          detail: row?.detail ?? "Event was not verified.",
        };
      }),
    };
  },
);
