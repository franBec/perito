import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { HandoverCaseView, HandoverResolvedCaseView } from "../dto";
import type { ClaimState } from "../../domain/claim";
import type { EscalationResolutionAction } from "../../domain/handover";

export type HandoverPolicyOption = {
  id: string;
  clientId: string;
  clientName: string;
  insurer: string;
  policyNumber: string;
  plate: string;
};

export type ResolveEscalationInput = {
  escalationId: string;
  claimId: string;
  action: EscalationResolutionAction;
  policyId: string | null;
  note: string;
  actor: string;
  now: Date;
  eventId: string;
};

export type ResolveEscalationResult =
  | { status: "RESOLVED"; state: ClaimState; version: number }
  | { status: "ALREADY_RESOLVED" }
  | { status: "NOT_FOUND" }
  | {
      status: "CLAIM_NOT_NEEDS_HUMAN";
      state: ClaimState;
    }
  | {
      status: "CONFLICT";
      from: ClaimState;
      to: ClaimState;
    }
  | { status: "ACTION_NOT_ALLOWED" }
  | { status: "POLICY_REQUIRED" };

export type AssignEscalationInput = {
  escalationId: string;
  claimId: string;
  assignee: string;
  actor: string;
  now: Date;
};

export type AssignEscalationResult =
  | { status: "ASSIGNED" }
  | { status: "ALREADY_RESOLVED" }
  | { status: "NOT_FOUND" };

export interface HandoverRepositoryShape {
  listOpen(): Effect.Effect<HandoverCaseView[], AppError>;
  listResolved(
    limit: number,
  ): Effect.Effect<HandoverResolvedCaseView[], AppError>;
  listPolicyOptions(): Effect.Effect<HandoverPolicyOption[], AppError>;
  assign(
    input: AssignEscalationInput,
  ): Effect.Effect<AssignEscalationResult, AppError>;
  resolve(
    input: ResolveEscalationInput,
  ): Effect.Effect<ResolveEscalationResult, AppError>;
}

export class HandoverRepository extends Context.Service<
  HandoverRepository,
  HandoverRepositoryShape
>()("HandoverRepository") {}
