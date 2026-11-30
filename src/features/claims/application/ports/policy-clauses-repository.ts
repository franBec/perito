import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimState } from "../../domain/claim";
import type { AgentRunStatus } from "../../domain/agent-trace";
import type {
  CoverageTopic,
  PolicyClause,
} from "../../domain/policy-clauses";
import type { DocumentKind } from "../../domain/document";
import type {
  AgentLlmCallRecord,
  AgentRunRecord,
  AgentStepRecord,
} from "../agent-trace-records";

export type LoadedPolicyClausesDocument = {
  id: string;
  filename: string;
  kind: DocumentKind;
  extractionStatus: "PENDING" | "READY" | "FAILED";
  pages: Array<{ pageNumber: number; text: string }>;
};

export type LoadedPolicyClausesInput = {
  claim: {
    id: string;
    state: ClaimState;
    policyId: string | null;
  };
  policy: {
    id: string;
    insurer: string;
    policyNumber: string;
  } | null;
  documents: LoadedPolicyClausesDocument[];
  sensitive: {
    nif: string | null;
    email: string | null;
    phone: string | null;
    plate: string | null;
  };
  existingRun: { id: string; status: AgentRunStatus } | null;
  existingClauseCount: number;
};

export type PolicyClauseRow = {
  clauseRef: string;
  title: string;
  coverageTopic: CoverageTopic;
  pageNumber: number;
  quote: string;
  confidence: number;
};

export type PolicyClausesFollowUpJob = {
  id: string;
  step: "assess-coverage";
  payload: { claimId: string };
  idempotencyKey: string;
};

export type SavePolicyClausesInput = {
  claimId: string;
  policyId: string;
  documentId: string;
  now: Date;
  clauses: PolicyClauseRow[];
  run: AgentRunRecord;
  step: AgentStepRecord;
  calls: AgentLlmCallRecord[];
  followUpJobs: PolicyClausesFollowUpJob[];
  event: {
    id: string;
    type: "POLICY_CLAUSES_EXTRACTED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type SavePolicyClausesFailureInput = {
  claimId: string;
  now: Date;
  run: AgentRunRecord;
  step: AgentStepRecord;
  calls: AgentLlmCallRecord[];
  followUpJobs: PolicyClausesFollowUpJob[];
  event: {
    id: string;
    type: "POLICY_CLAUSES_FAILED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type PolicyClausesSkipReason =
  | "NOT_MATCHED"
  | "NO_POLICY_DOCUMENT"
  | "NO_POLICY_TEXT";

export type SavePolicyClausesResult =
  | { applied: true; clauseCount: number }
  | { applied: false; reason: "POLICY_CHANGED" | "ALREADY_EXTRACTED" };

export interface PolicyClausesRepositoryShape {
  loadForClauses(
    claimId: string,
  ): Effect.Effect<LoadedPolicyClausesInput | null, AppError>;
  saveClauses(
    input: SavePolicyClausesInput,
  ): Effect.Effect<SavePolicyClausesResult, AppError>;
  saveClausesFailure(
    input: SavePolicyClausesFailureInput,
  ): Effect.Effect<void, AppError>;
  recordSkip(input: {
    claimId: string;
    reason: PolicyClausesSkipReason;
    now: Date;
    followUpJobs: PolicyClausesFollowUpJob[];
  }): Effect.Effect<void, AppError>;
}

export class PolicyClausesRepository extends Context.Service<
  PolicyClausesRepository,
  PolicyClausesRepositoryShape
>()("PolicyClausesRepository") {}

export type PolicyClauseRecord = PolicyClause;
