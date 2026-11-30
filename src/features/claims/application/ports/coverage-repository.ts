import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimState, ClaimType } from "../../domain/claim";
import type { AgentRunStatus } from "../../domain/agent-trace";
import type {
  CoverageAssessmentClauseRow,
  CoverageClauseStatus,
  CoverageVerdict,
  EscalationReason,
} from "../../domain/coverage";
import type { CoverageTopic } from "../../domain/policy-clauses";
import type {
  AgentLlmCallRecord,
  AgentRunRecord,
  AgentStepRecord,
} from "../agent-trace-records";

export type LoadedCoverageClause = {
  clauseRef: string;
  title: string;
  coverageTopic: CoverageTopic;
  pageNumber: number;
  quote: string;
  documentId: string;
  documentFilename: string;
};

export type LoadedCoverageHistory = {
  id: string;
  state: ClaimState;
  claimType: ClaimType;
  summary: string | null;
};

export type LoadedCoverageInput = {
  claim: {
    id: string;
    state: ClaimState;
    claimType: ClaimType;
    summary: string | null;
    clientId: string | null;
    policyId: string | null;
  };
  policy: {
    id: string;
    insurer: string;
    policyNumber: string;
    franquiaCents: number;
  } | null;
  facts: Array<{ field: string; value: string | null }>;
  clauses: LoadedCoverageClause[];
  clauseStatus: CoverageClauseStatus;
  history: LoadedCoverageHistory[];
  sensitive: {
    nif: string | null;
    email: string | null;
    phone: string | null;
    plate: string | null;
  };
  existingAssessment: { id: string; verdict: CoverageVerdict } | null;
  existingRun: { id: string; status: AgentRunStatus } | null;
};

export type CoverageAssessmentInput = {
  id: string;
  policyId: string;
  verdict: CoverageVerdict;
  summary: string;
  confidence: number;
  notificationDeadline: string | null;
  rows: CoverageAssessmentClauseRow[];
};

export type CoverageEscalationInput = {
  id: string;
  reason: EscalationReason;
  detail: string;
  status: "OPEN";
  assignedTo: null;
  createdAt: Date;
};

export type CoverageFollowUpJob = {
  id: string;
  step: "fill-claim-form";
  payload: { claimId: string };
  idempotencyKey: string;
};

export type SaveCoverageOutcomeInput = {
  claimId: string;
  resume?: boolean;
  targetState: "COVERAGE_CHECKED" | "NEEDS_HUMAN";
  now: Date;
  run: AgentRunRecord;
  step: AgentStepRecord;
  calls: AgentLlmCallRecord[];
  assessment: CoverageAssessmentInput | null;
  escalation: CoverageEscalationInput | null;
  followUpJobs: CoverageFollowUpJob[];
  event: {
    id: string;
    type: "COVERAGE_ASSESSED" | "COVERAGE_ESCALATED" | "COVERAGE_FAILED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
};

export type SaveCoverageResult =
  | {
      applied: true;
      state: "COVERAGE_CHECKED" | "NEEDS_HUMAN";
      version: number;
    }
  | {
      applied: false;
      reason: "NOT_READY" | "ALREADY_ASSESSED" | "ALREADY_PAST_COVERAGE";
    };

export interface CoverageRepositoryShape {
  loadForCoverage(
    claimId: string,
  ): Effect.Effect<LoadedCoverageInput | null, AppError>;
  saveCoverageOutcome(
    input: SaveCoverageOutcomeInput,
  ): Effect.Effect<SaveCoverageResult, AppError>;
}

export class CoverageRepository extends Context.Service<
  CoverageRepository,
  CoverageRepositoryShape
>()("CoverageRepository") {}
