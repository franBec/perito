import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import { NotFoundError, type AppError } from "@/lib/errors";

import { choosePolicyMatch } from "../../domain/policy-match";
import {
  PolicyMatchRepository,
  type PolicyMatchFollowUpJob,
} from "../ports/policy-match-repository";

export type MatchPolicyResult =
  | {
      status: "MATCHED";
      method: string;
      policyId: string;
      state: "MATCHED";
    }
  | {
      status: "UNMATCHED";
      reason: string;
      detail: string;
      state: "NEEDS_HUMAN";
    }
  | { status: "SKIPPED"; reason: "NOT_TRIAGED" };

export const matchPolicy = Effect.fn("matchPolicy")(
  function* (input: {
    claimId: string;
    now: () => Date;
  }): Effect.fn.Return<
    MatchPolicyResult,
    AppError,
    PolicyMatchRepository
  > {
    const repository = yield* PolicyMatchRepository;

    const loaded = yield* repository.loadForMatch(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (loaded.claim.state !== "TRIAGED") {
      return { status: "SKIPPED", reason: "NOT_TRIAGED" } as const;
    }

    const match = choosePolicyMatch({
      keys: loaded.keys,
      candidates: loaded.candidates,
    });

    const now = input.now();

    if (match.status === "MATCHED") {
      const followUpJobs: PolicyMatchFollowUpJob[] = [
        {
          id: randomUUID(),
          step: "extract-policy-clauses",
          payload: { claimId: input.claimId },
          idempotencyKey: `extract-policy-clauses:${input.claimId}`,
        },
        {
          id: randomUUID(),
          step: "check-documents",
          payload: { claimId: input.claimId },
          idempotencyKey: `check-documents:${input.claimId}`,
        },
      ];

      yield* repository.saveMatch({
        claimId: input.claimId,
        targetState: "MATCHED",
        policy: {
          policyId: match.candidate.policyId,
          clientId: match.candidate.clientId,
          policyNumber: match.candidate.policyNumber,
        },
        method: match.method,
        now,
        event: {
          id: randomUUID(),
          type: "POLICY_MATCHED",
          payload: {
            policyId: match.candidate.policyId,
            policyNumber: match.candidate.policyNumber,
            matchedBy: match.method,
          },
          createdAt: now,
        },
        followUpJobs,
      });

      return {
        status: "MATCHED",
        method: match.method,
        policyId: match.candidate.policyId,
        state: "MATCHED",
      } as const;
    }

    yield* repository.saveMatch({
      claimId: input.claimId,
      targetState: "NEEDS_HUMAN",
      policy: null,
      method: null,
      now,
      event: {
        id: randomUUID(),
        type: "POLICY_UNMATCHED",
        payload: {
          reason: match.reason,
          detail: match.detail,
          policyNumber: loaded.keys.policyNumber,
          keysPresent: {
            policyNumber: loaded.keys.policyNumber !== null,
            nif: loaded.keys.nif !== null,
            insuredName: loaded.keys.insuredName !== null,
            plate: loaded.keys.plate !== null,
          },
        },
        createdAt: now,
      },
      followUpJobs: [],
    });

    return {
      status: "UNMATCHED",
      reason: match.reason,
      detail: match.detail,
      state: "NEEDS_HUMAN",
    } as const;
  },
);
