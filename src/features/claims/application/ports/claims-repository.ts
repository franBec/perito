import { Context, type Effect } from "effect";

import type { SensitiveValues } from "@/features/llm";
import type { AppError } from "@/lib/errors";

import type {
  ClaimDetail,
  ClaimSummary,
  DeskOverview,
  DocumentTextView,
} from "../dto";
import type { ClaimState, ClaimType } from "../../domain/claim";
import type { CaseEventChainRow } from "../../domain/audit-chain";
import type { AgentRunKind, AgentStepStatus } from "../../domain/agent-trace";
import type { LlmCallStatus } from "../../domain/agent-trace";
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

export type ClaimHeaderRecord = {
  id: string;
  state: ClaimState;
  stateLabel: string;
  clientName: string | null;
};

export type ClaimTimelineEventRecord = {
  id: string;
  seq: number;
  actor: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: Date;
};

export type ClaimTimelineRecord = {
  claim: ClaimHeaderRecord;
  events: ClaimTimelineEventRecord[];
  total: number;
  nextBeforeSeq: number | null;
};

export type ClaimAuditRecord = {
  claim: ClaimHeaderRecord;
  headHash: string | null;
  headCount: number;
  events: CaseEventChainRow[];
};

export type ClaimRunDetailRecord = {
  claim: ClaimHeaderRecord;
  run: {
    id: string;
    kind: AgentRunKind;
    status: "RUNNING" | "COMPLETED" | "ESCALATED" | "FAILED";
    model: string;
    promptVersion: string;
    startedAt: Date;
    finishedAt: Date | null;
    inputTokens: number;
    outputTokens: number;
    costUsdMicros: number | null;
    latencyMs: number;
    error: string | null;
  };
  steps: Array<{
    id: string;
    name: string;
    status: AgentStepStatus;
    input: Record<string, unknown>;
    output: Record<string, unknown> | null;
    error: string | null;
    latencyMs: number;
    createdAt: Date;
  }>;
  calls: Array<{
    id: string;
    attempt: number;
    model: string;
    status: LlmCallStatus;
    inputTokens: number;
    outputTokens: number;
    costUsdMicros: number | null;
    latencyMs: number;
    error: string | null;
    createdAt: Date;
  }>;
  sensitive: SensitiveValues;
};

export type ClaimRunDetailQuery = {
  claimId: string;
  runId: string;
};

export type ClaimTimelineQuery = {
  claimId: string;
  beforeSeq: number | null;
  limit: number;
};

export interface ClaimsRepositoryShape {
  findDetailById(id: string): Effect.Effect<ClaimDetail | null, AppError>;
  findTimeline(
    input: ClaimTimelineQuery,
  ): Effect.Effect<ClaimTimelineRecord | null, AppError>;
  findRunDetail(
    input: ClaimRunDetailQuery,
  ): Effect.Effect<ClaimRunDetailRecord | null, AppError>;
  findAuditChain(
    claimId: string,
  ): Effect.Effect<ClaimAuditRecord | null, AppError>;
  listSummaries(): Effect.Effect<ClaimSummary[], AppError>;
  loadDeskOverview(): Effect.Effect<DeskOverview, AppError>;
  createWithDocuments(input: {
    claim: {
      id: string;
      claimType: ClaimType;
      isEval: boolean;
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
