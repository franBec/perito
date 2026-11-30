import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimState } from "../../domain/claim";
import type {
  PolicyCandidate,
  PolicyMatchDetail,
  PolicyMatchKeys,
  PolicyMatchMethod,
} from "../../domain/policy-match";

export type LoadedPolicyMatchInput = {
  claim: {
    id: string;
    state: ClaimState;
  };
  keys: PolicyMatchKeys;
  candidates: PolicyCandidate[];
};

export type PolicyMatchFollowUpJob = {
  id: string;
  step: "extract-policy-clauses" | "check-documents";
  payload: { claimId: string };
  idempotencyKey: string;
};

export type SavePolicyMatchInput = {
  claimId: string;
  targetState: "MATCHED" | "NEEDS_HUMAN";
  policy: {
    policyId: string;
    clientId: string;
    policyNumber: string;
  } | null;
  method: PolicyMatchMethod | null;
  now: Date;
  event: {
    id: string;
    type: "POLICY_MATCHED" | "POLICY_UNMATCHED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
  followUpJobs: PolicyMatchFollowUpJob[];
};

export interface PolicyMatchRepositoryShape {
  loadForMatch(
    claimId: string,
  ): Effect.Effect<LoadedPolicyMatchInput | null, AppError>;
  saveMatch(
    input: SavePolicyMatchInput,
  ): Effect.Effect<{ state: ClaimState; version: number }, AppError>;
}

export class PolicyMatchRepository extends Context.Service<
  PolicyMatchRepository,
  PolicyMatchRepositoryShape
>()("PolicyMatchRepository") {}

export type PolicyUnmatchedDetail = PolicyMatchDetail;
