import type { ApprovalType } from "./approval";
import type { ClaimState } from "./claim";

export const APPROVAL_QUEUE_SLA_HOURS = {
  EMAIL_SEND: 4,
  CLAIM_SUBMIT: 2,
} satisfies Record<ApprovalType, number>;

export const APPROVAL_TYPE_LABELS = {
  EMAIL_SEND: "Client email",
  CLAIM_SUBMIT: "Claim submission",
} satisfies Record<ApprovalType, string>;

export function approvalTypeLabel(type: ApprovalType): string {
  return APPROVAL_TYPE_LABELS[type];
}

export function approvalQueueSlaHours(type: ApprovalType): number {
  return APPROVAL_QUEUE_SLA_HOURS[type];
}

const REQUIRED_STATE: Record<ApprovalType, ClaimState> = {
  EMAIL_SEND: "DOCS_PENDING",
  CLAIM_SUBMIT: "AWAITING_APPROVAL",
};

/**
 * True when the claim is no longer in the state that owns the approval. The
 * decision actions refuse it; the queue shows it instead of hiding it.
 */
export function approvalQueueStale(input: {
  type: ApprovalType;
  claimState: ClaimState;
}): boolean {
  return input.claimState !== REQUIRED_STATE[input.type];
}
