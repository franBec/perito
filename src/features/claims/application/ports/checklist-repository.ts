import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimState } from "../../domain/claim";
import type { ChecklistItemStatus } from "../../domain/checklist";
import type {
  DocumentExtractionStatus,
  DocumentKind,
} from "../../domain/document";

export type LoadedChecklistDocument = {
  id: string;
  kind: DocumentKind;
  filename: string;
  mime: string;
  extractionStatus: DocumentExtractionStatus;
};

export type LoadedChecklistInput = {
  claim: {
    id: string;
    state: ClaimState;
  };
  documents: LoadedChecklistDocument[];
};

export type ChecklistItemRecord = {
  key: string;
  label: string;
  required: boolean;
  status: ChecklistItemStatus;
  evidenceDocumentId: string | null;
  detail: string | null;
  position: number;
};

export type ChecklistFollowUpJob = {
  id: string;
  step: "draft-client-email" | "assess-coverage";
  payload: { claimId: string };
  idempotencyKey: string;
};

export type SaveChecklistInput = {
  claimId: string;
  items: ChecklistItemRecord[];
  targetState: "DOCS_PENDING" | "READY";
  now: Date;
  followUpJobs: ChecklistFollowUpJob[];
  event: {
    id: string;
    type: "DOCUMENTS_CHECKED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type SaveChecklistResult =
  | { applied: true; state: "DOCS_PENDING" | "READY"; version: number }
  | {
      applied: false;
      reason: "NOT_MATCHED" | "ALREADY_CHECKED" | "ALREADY_PAST_CHECKLIST";
    };

export interface ChecklistRepositoryShape {
  loadForChecklist(
    claimId: string,
  ): Effect.Effect<LoadedChecklistInput | null, AppError>;
  saveChecklist(
    input: SaveChecklistInput,
  ): Effect.Effect<SaveChecklistResult, AppError>;
}

export class ChecklistRepository extends Context.Service<
  ChecklistRepository,
  ChecklistRepositoryShape
>()("ChecklistRepository") {}
