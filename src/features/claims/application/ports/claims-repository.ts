import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimDetail, ClaimSummary, DocumentTextView } from "../dto";
import type { ClaimState, ClaimType } from "../../domain/claim";
import type {
  DocumentExtractionStatus,
  DocumentKind,
  UploadMime,
} from "../../domain/document";

export type ClientReplyContext = {
  claim: {
    id: string;
    state: ClaimState;
  };
  hasFriendlyStatement: boolean;
};

export type ClientReplyJob =
  | {
      id: string;
      step: "extract-document-pages";
      payload: { documentId: string };
      idempotencyKey: string;
    }
  | {
      id: string;
      step: "check-documents";
      payload: { claimId: string };
      idempotencyKey: string;
    };

export type AddReplyDocumentInput = {
  claimId: string;
  documentId: string;
  filename: string;
  mime: UploadMime;
  sizeBytes: number;
  storageKey: string;
  now: Date;
  event: {
    id: string;
    actor: string;
    type: "CLIENT_REPLY_RECEIVED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
  jobs: ClientReplyJob[];
};

export type AddReplyDocumentResult =
  | { status: "ADDED" }
  | {
      status: "SKIPPED";
      reason: "NOT_AWAITING_REPLY" | "ALREADY_RECEIVED";
    };

export interface ClaimsRepositoryShape {
  findDetailById(id: string): Effect.Effect<ClaimDetail | null, AppError>;
  listSummaries(): Effect.Effect<ClaimSummary[], AppError>;
  createWithDocuments(input: {
    claim: {
      id: string;
      claimType: Extract<ClaimType, "AUTO_COLLISION">;
      summary: string;
      now: Date;
    };
    documents: Array<{
      id: string;
      kind: DocumentKind;
      filename: string;
      mime: UploadMime;
      sizeBytes: number;
      storageKey: string;
    }>;
    event: {
      id: string;
      actor: string;
      type: "CLAIM_RECEIVED";
      payload: Record<string, unknown>;
      now: Date;
    };
    jobs: Array<{
      id: string;
      step: "extract-document-pages";
      payload: { documentId: string };
      idempotencyKey: string;
    }>;
  }): Effect.Effect<{ id: string }, AppError>;
  getState(id: string): Effect.Effect<ClaimState | null, AppError>;
  transitionState(input: {
    claimId: string;
    from: ClaimState;
    to: ClaimState;
    actor: string;
    now: Date;
  }): Effect.Effect<{ state: ClaimState; version: number }, AppError>;
  findDocumentForExtraction(documentId: string): Effect.Effect<
    {
      id: string;
      claimId: string;
      filename: string;
      mime: string;
      storageKey: string;
      pageCount: number | null;
      extractionStatus: DocumentExtractionStatus;
    } | null,
    AppError
  >;
  replaceDocumentPages(input: {
    documentId: string;
    claimId: string;
    filename: string;
    pageCount: number;
    pages: Array<{ pageNumber: number; text: string; charCount: number }>;
    now: Date;
  }): Effect.Effect<void, AppError>;
  markDocumentExtractionFailed(input: {
    documentId: string;
    claimId: string;
    filename: string;
    reason: string;
    message: string;
    now: Date;
  }): Effect.Effect<void, AppError>;
  findDocumentText(input: {
    claimId: string;
    documentId: string;
    pageNumber: number;
  }): Effect.Effect<DocumentTextView | null, AppError>;
  loadForClientReply(
    claimId: string,
  ): Effect.Effect<ClientReplyContext | null, AppError>;
  addReplyDocument(
    input: AddReplyDocumentInput,
  ): Effect.Effect<AddReplyDocumentResult, AppError>;
}

export class ClaimsRepository extends Context.Service<
  ClaimsRepository,
  ClaimsRepositoryShape
>()("ClaimsRepository") {}
