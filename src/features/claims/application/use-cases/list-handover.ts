import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { HandoverQueueView } from "../dto";
import { HandoverRepository } from "../ports/handover-repository";

export const listHandover = Effect.fn("listHandover")(function* (
  assignee: string,
): Effect.fn.Return<HandoverQueueView, AppError, HandoverRepository> {
  const repository = yield* HandoverRepository;

  const [open, resolved, policies] = yield* Effect.all([
    repository.listOpen(),
    repository.listResolved(10),
    repository.listPolicyOptions(),
  ]);

  return {
    open,
    resolved,
    policies: policies.map((policy) => ({
      id: policy.id,
      label: `${policy.policyNumber} · ${policy.plate} · ${policy.clientName} (${policy.insurer})`,
    })),
    counts: {
      open: open.length,
      breached: open.filter((item) => item.slaState === "BREACHED").length,
      assignedToMe: open.filter((item) => item.assignedTo === assignee).length,
    },
  };
});
