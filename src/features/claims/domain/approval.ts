import { z } from "zod";

export const APPROVAL_TYPES = ["EMAIL_SEND", "CLAIM_SUBMIT"] as const;

export type ApprovalType = (typeof APPROVAL_TYPES)[number];

export const APPROVAL_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
] as const;

export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const APPROVAL_STATUS_LABELS = {
  PENDING: "Awaiting approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
} satisfies Record<ApprovalStatus, string>;

export function approvalStatusLabel(status: ApprovalStatus): string {
  return APPROVAL_STATUS_LABELS[status];
}

export const OUTBOX_STATUSES = ["QUEUED", "SENT", "FAILED"] as const;

export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

export const OUTBOX_STATUS_LABELS = {
  QUEUED: "Queued",
  SENT: "Sent",
  FAILED: "Failed",
} satisfies Record<OutboxStatus, string>;

export function outboxStatusLabel(status: OutboxStatus): string {
  return OUTBOX_STATUS_LABELS[status];
}

export function canDecideApproval(status: ApprovalStatus): boolean {
  return status === "PENDING";
}

export const REJECT_REASON_MAX_LENGTH = 500;

export const rejectReasonSchema = z
  .string()
  .trim()
  .min(1, "Enter a reason for the rejection.")
  .max(
    REJECT_REASON_MAX_LENGTH,
    `The reason must be ${REJECT_REASON_MAX_LENGTH} characters or fewer.`,
  );
