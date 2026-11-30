import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ApprovalQueueItemView } from "../dto";
import type { ApprovalStatus, ApprovalType } from "../../domain/approval";
import type { ClaimState } from "../../domain/claim";
import type { ChecklistItemStatus } from "../../domain/checklist";
import type { ClientEmailPayload } from "../../domain/client-email";

export type LoadedDraftItem = {
  key: string;
  label: string;
  required: boolean;
  status: ChecklistItemStatus;
  position: number;
};

export type LoadedForDraft = {
  claim: {
    id: string;
    state: ClaimState;
  };
  client: {
    id: string;
    name: string;
    email: string;
  } | null;
  policyNumber: string | null;
  plate: string | null;
  items: LoadedDraftItem[];
  approvalCount: number;
};

export type CreateEmailDraftInput = {
  claimId: string;
  approvalId: string;
  payload: ClientEmailPayload;
  idempotencyKey: string;
  now: Date;
  event: {
    id: string;
    type: "CLIENT_EMAIL_DRAFTED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type CreateEmailDraftResult =
  { created: true } | { created: false; reason: "ALREADY_DRAFTED" };

export type LoadedApprovalDecision = {
  claim: {
    id: string;
    state: ClaimState;
  };
  approval: {
    id: string;
    claimId: string;
    type: ApprovalType;
    status: ApprovalStatus;
    payload: Record<string, unknown>;
  };
};

export type ApprovalSkipReason = "NO_MISSING_ITEMS" | "NO_RECIPIENT";

export type RecordApprovalSkipInput = {
  claimId: string;
  reason: ApprovalSkipReason;
  event: {
    id: string;
    type: "CLIENT_EMAIL_SKIPPED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type ApproveEmailInput = {
  claimId: string;
  approvalId: string;
  toEmail: string;
  subject: string;
  body: string;
  decidedBy: string;
  now: Date;
  outbox: {
    id: string;
    providerMessageId: string;
    sentAt: Date;
    idempotencyKey: string;
  };
  event: {
    id: string;
    type: "CLIENT_EMAIL_SENT";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type RejectEmailInput = {
  claimId: string;
  approvalId: string;
  reason: string;
  decidedBy: string;
  now: Date;
  event: {
    id: string;
    type: "CLIENT_EMAIL_REJECTED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type EmailDecisionResult =
  | { applied: true }
  | {
      applied: false;
      reason: "ALREADY_DECIDED";
      decision: "APPROVED" | "REJECTED";
    };

export interface ApprovalRepositoryShape {
  loadForDraft(claimId: string): Effect.Effect<LoadedForDraft | null, AppError>;
  createEmailDraft(
    input: CreateEmailDraftInput,
  ): Effect.Effect<CreateEmailDraftResult, AppError>;
  recordSkip(input: RecordApprovalSkipInput): Effect.Effect<void, AppError>;
  loadForDecision(input: {
    claimId: string;
    approvalId: string;
  }): Effect.Effect<LoadedApprovalDecision | null, AppError>;
  approveEmail(
    input: ApproveEmailInput,
  ): Effect.Effect<EmailDecisionResult, AppError>;
  rejectEmail(
    input: RejectEmailInput,
  ): Effect.Effect<EmailDecisionResult, AppError>;
  listPending(): Effect.Effect<ApprovalQueueItemView[], AppError>;
}

export class ApprovalRepository extends Context.Service<
  ApprovalRepository,
  ApprovalRepositoryShape
>()("ApprovalRepository") {}
