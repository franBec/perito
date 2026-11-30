import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ApprovalStatus, ApprovalType } from "../../domain/approval";
import type { ClaimState } from "../../domain/claim";
import type {
  ClaimSubmitPayload,
  SubmissionFailureReason,
  SubmissionStatus,
} from "../../domain/claim-submission";

export type SubmissionFormDocument = {
  id: string;
  filename: string;
  mime: string;
  sizeBytes: number;
  storageKey: string;
};

export type LoadedForSubmissionRequest = {
  claim: {
    id: string;
    state: ClaimState;
    version: number;
  };
  formDocument: SubmissionFormDocument | null;
  fieldCount: number;
  missingRequiredFieldKeys: string[];
  existingApproval: {
    id: string;
    status: ApprovalStatus;
  } | null;
  approvalCount: number;
};

export type CreateSubmissionApprovalInput = {
  claimId: string;
  approvalId: string;
  payload: ClaimSubmitPayload;
  idempotencyKey: string;
  actor: string;
  now: Date;
  event: {
    id: string;
    type: "CLAIM_SUBMIT_REQUESTED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type CreateSubmissionApprovalResult =
  | { created: true; approvalId: string }
  | {
      created: false;
      reason: "ALREADY_REQUESTED" | "NOT_READY";
    };

export type LoadedSubmissionDecision = {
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
  formDocument: SubmissionFormDocument | null;
  submission: {
    id: string;
    status: SubmissionStatus;
  } | null;
};

export type ApproveSubmissionInput = {
  claimId: string;
  approvalId: string;
  submissionId: string;
  gateway: string;
  idempotencyKey: string;
  formDocumentId: string;
  formSha256: string;
  simulateOutage: boolean;
  decidedBy: string;
  now: Date;
  job: {
    id: string;
    step: "submit-claim";
    payload: { claimId: string };
    idempotencyKey: string;
    maxAttempts: number;
  };
  event: {
    id: string;
    type: "CLAIM_SUBMIT_APPROVED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type ApproveSubmissionResult =
  | { applied: true; submissionId: string; jobId: string }
  | {
      applied: false;
      reason: "ALREADY_DECIDED";
      decision: "APPROVED" | "REJECTED";
    }
  | { applied: false; reason: "ALREADY_QUEUED" };

export type RejectSubmissionInput = {
  claimId: string;
  approvalId: string;
  reason: string;
  decidedBy: string;
  now: Date;
  event: {
    id: string;
    type: "CLAIM_SUBMIT_REJECTED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type RejectSubmissionResult =
  | { applied: true }
  | {
      applied: false;
      reason: "ALREADY_DECIDED";
      decision: "APPROVED" | "REJECTED";
    };

export type LoadedForSubmit = {
  claim: {
    id: string;
    state: ClaimState;
    policyNumber: string | null;
  };
  submission: {
    id: string;
    status: SubmissionStatus;
    idempotencyKey: string;
    formDocumentId: string;
    formSha256: string;
    simulateOutage: boolean;
    attempts: number;
  } | null;
  formDocument: SubmissionFormDocument | null;
};

export type RecordAttemptResult =
  | { recorded: true; attempt: number }
  | {
      recorded: false;
      reason: "ALREADY_SUBMITTED" | "ALREADY_FAILED";
    };

export type RecordSuccessInput = {
  claimId: string;
  submissionId: string;
  reference: string;
  gateway: string;
  submittedAt: Date;
  now: Date;
  event: {
    id: string;
    type: "SUBMISSION_SUCCEEDED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type RecordSuccessResult =
  | { applied: true; stateChanged: boolean }
  | { applied: false; reason: "ALREADY_SUBMITTED" };

export type RecordFailureInput = {
  claimId: string;
  submissionId: string;
  attempt: number;
  reason: SubmissionFailureReason;
  message: string;
  terminal: boolean;
  now: Date;
  event: {
    id: string;
    type: "SUBMISSION_RETRY" | "SUBMISSION_FAILED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type RecordFailureResult =
  | {
      applied: true;
      status: "RETRYING" | "FAILED";
      stateChanged: boolean;
    }
  | {
      applied: false;
      reason: "ALREADY_SUBMITTED" | "ALREADY_FAILED";
    };

export interface SubmissionRepositoryShape {
  loadForRequest(
    claimId: string,
  ): Effect.Effect<LoadedForSubmissionRequest | null, AppError>;
  createSubmissionApproval(
    input: CreateSubmissionApprovalInput,
  ): Effect.Effect<CreateSubmissionApprovalResult, AppError>;
  loadForDecision(input: {
    claimId: string;
    approvalId: string;
  }): Effect.Effect<LoadedSubmissionDecision | null, AppError>;
  approveSubmission(
    input: ApproveSubmissionInput,
  ): Effect.Effect<ApproveSubmissionResult, AppError>;
  rejectSubmission(
    input: RejectSubmissionInput,
  ): Effect.Effect<RejectSubmissionResult, AppError>;
  loadForSubmit(
    claimId: string,
  ): Effect.Effect<LoadedForSubmit | null, AppError>;
  recordAttempt(input: {
    claimId: string;
    submissionId: string;
    now: Date;
    event: {
      id: string;
      type: "SUBMISSION_ATTEMPT";
      payload: Record<string, unknown>;
      createdAt: Date;
    };
  }): Effect.Effect<RecordAttemptResult, AppError>;
  recordSuccess(
    input: RecordSuccessInput,
  ): Effect.Effect<RecordSuccessResult, AppError>;
  recordFailure(
    input: RecordFailureInput,
  ): Effect.Effect<RecordFailureResult, AppError>;
}

export class SubmissionRepository extends Context.Service<
  SubmissionRepository,
  SubmissionRepositoryShape
>()("SubmissionRepository") {}
