import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ApprovalQueueView } from "../dto";
import { ApprovalRepository } from "../ports/approval-repository";

export const listPendingApprovals = Effect.fn("listPendingApprovals")(
  function* (): Effect.fn.Return<
    ApprovalQueueView,
    AppError,
    ApprovalRepository
  > {
    const repository = yield* ApprovalRepository;
    const pending = yield* repository.listPending();

    return {
      pending,
      counts: {
        pending: pending.length,
        email: pending.filter((item) => item.type === "EMAIL_SEND").length,
        submission: pending.filter((item) => item.type === "CLAIM_SUBMIT")
          .length,
        breached: pending.filter((item) => item.slaState === "BREACHED").length,
      },
    };
  },
);
