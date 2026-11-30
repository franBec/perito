import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimAuditSummary, ClaimTimelineView } from "../dto";
import { ClaimsRepository } from "../ports/claims-repository";
import { verifyCaseEventChain } from "../../domain/audit-chain";
import {
  timelineActorLabel,
  timelineEventDetail,
  timelineEventLabel,
  timelineEventRunId,
  timelineEventTone,
} from "../../domain/timeline";

const TIMELINE_LIMIT = 50;

export const getClaimTimeline = Effect.fn("getClaimTimeline")(
  function* (input: {
    claimId: string;
    beforeSeq: number | null;
    limit?: number;
  }): Effect.fn.Return<ClaimTimelineView | null, AppError, ClaimsRepository> {
    const repository = yield* ClaimsRepository;
    const limit = input.limit ?? TIMELINE_LIMIT;
    const page = yield* repository.findTimeline({
      claimId: input.claimId,
      beforeSeq: input.beforeSeq,
      limit,
    });

    if (page === null) {
      return null;
    }

    const auditRecord = yield* repository.findAuditChain(input.claimId);
    const verification =
      auditRecord === null
        ? null
        : verifyCaseEventChain({
            rows: auditRecord.events,
            headHash: auditRecord.headHash,
            headCount: auditRecord.headCount,
          });

    const audit: ClaimAuditSummary =
      verification === null
        ? {
            status: "BROKEN",
            checked: 0,
            legacy: 0,
            firstBrokenSeq: null,
            detail: "Audit chain is unavailable.",
            headHash: null,
            headCount: 0,
          }
        : {
            status: verification.status,
            checked: verification.checked,
            legacy: verification.legacy,
            firstBrokenSeq: verification.firstBrokenSeq,
            detail: verification.detail,
            headHash: auditRecord?.headHash ?? null,
            headCount: auditRecord?.headCount ?? 0,
          };

    return {
      claim: page.claim,
      total: page.total,
      nextBeforeSeq: page.nextBeforeSeq,
      audit,
      events: page.events.map((event) => ({
        id: event.id,
        seq: event.seq,
        type: event.type,
        label: timelineEventLabel(event.type),
        tone: timelineEventTone(event.type),
        actorLabel: timelineActorLabel(event.actor),
        detail: timelineEventDetail(event.type, event.payload),
        runId: timelineEventRunId(event.type, event.payload),
        createdAt: event.createdAt,
      })),
    };
  },
);
