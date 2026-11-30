import { z } from "zod";

import type { ApprovalStatus } from "./approval";
import type { ClaimState } from "./claim";

export const CLAIM_SUBMIT_APPROVAL_TYPE = "CLAIM_SUBMIT";

export const CLAIM_SUBMIT_APPROVAL_KEY_PREFIX = "approval:CLAIM_SUBMIT";

export const SUBMISSION_IDEMPOTENCY_PREFIX = "insurer-submit";

export const SUBMISSION_JOB_KEY_PREFIX = "submit-claim";

export const SUBMISSION_MAX_ATTEMPTS = 3;

export const SUBMISSION_STATUSES = [
  "PENDING",
  "RETRYING",
  "SUBMITTED",
  "FAILED",
] as const;

export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const SUBMISSION_STATUS_LABELS = {
  PENDING: "Pending",
  RETRYING: "Retrying",
  SUBMITTED: "Submitted",
  FAILED: "Failed",
} satisfies Record<SubmissionStatus, string>;

export function submissionStatusLabel(status: SubmissionStatus): string {
  return SUBMISSION_STATUS_LABELS[status];
}

export const CLAIM_SUBMISSION_STATUSES = [
  "NONE",
  "READY",
  "AWAITING_APPROVAL",
  "SUBMITTING",
  "SUBMITTED",
  "REJECTED",
  "FAILED",
] as const;

export type ClaimSubmissionStatus = (typeof CLAIM_SUBMISSION_STATUSES)[number];

export const CLAIM_SUBMISSION_STATUS_LABELS = {
  NONE: "Not started",
  READY: "Ready",
  AWAITING_APPROVAL: "Awaiting approval",
  SUBMITTING: "Submitting",
  SUBMITTED: "Submitted",
  REJECTED: "Rejected",
  FAILED: "Failed",
} satisfies Record<ClaimSubmissionStatus, string>;

export function claimSubmissionStatusLabel(
  status: ClaimSubmissionStatus,
): string {
  return CLAIM_SUBMISSION_STATUS_LABELS[status];
}

export const SUBMISSION_FAILURE_REASONS = [
  "INSURER_REJECTED",
  "RETRY_EXHAUSTED",
  "FORM_MISSING",
  "FORM_CHANGED",
  "FORM_READ_FAILED",
  "NO_SUBMISSION",
] as const;

export type SubmissionFailureReason =
  (typeof SUBMISSION_FAILURE_REASONS)[number];

export const SUBMISSION_FAILURE_REASON_LABELS = {
  INSURER_REJECTED: "The insurer rejected the submission",
  RETRY_EXHAUSTED: "The insurer gateway stayed unavailable",
  FORM_MISSING: "The claim form is missing",
  FORM_CHANGED: "The claim form changed after approval",
  FORM_READ_FAILED: "The claim form could not be read",
  NO_SUBMISSION: "The submission record is missing",
} satisfies Record<SubmissionFailureReason, string>;

export function submissionFailureReasonLabel(
  reason: SubmissionFailureReason,
): string {
  return SUBMISSION_FAILURE_REASON_LABELS[reason];
}

/**
 * Pinned in the approval payload when the advisor requests submission. The
 * approve action and the worker both re-read the PDF and compare the hash, so a
 * changed form can never be submitted under an old approval.
 */
export const claimSubmitPayloadSchema = z.object({
  documentId: z.string().min(1),
  storageKey: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  templateVersion: z.string().min(1),
  fieldCount: z.number().int().nonnegative(),
});

export type ClaimSubmitPayload = z.infer<typeof claimSubmitPayloadSchema>;

export function deriveSubmissionStatus(input: {
  claimState: ClaimState;
  approvalStatus: ApprovalStatus | null;
  submissionStatus: SubmissionStatus | null;
  formReady: boolean;
}): ClaimSubmissionStatus {
  if (input.submissionStatus === "SUBMITTED") {
    return "SUBMITTED";
  }

  if (input.submissionStatus === "FAILED") {
    return "FAILED";
  }

  if (input.approvalStatus === "REJECTED") {
    return "REJECTED";
  }

  if (
    input.submissionStatus === "PENDING" ||
    input.submissionStatus === "RETRYING"
  ) {
    return "SUBMITTING";
  }

  if (input.approvalStatus === "PENDING") {
    return "AWAITING_APPROVAL";
  }

  if (input.approvalStatus === "APPROVED") {
    return "SUBMITTING";
  }

  if (input.claimState === "FORM_FILLED" && input.formReady) {
    return "READY";
  }

  return "NONE";
}

export function submissionRetryCount(attempts: number): number {
  return Math.max(0, Math.floor(attempts) - 1);
}

export function canRequestSubmission(status: ClaimSubmissionStatus): boolean {
  return status === "READY";
}

export function canDecideSubmission(status: ClaimSubmissionStatus): boolean {
  return status === "AWAITING_APPROVAL";
}
