import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimState, ClaimType } from "../../domain/claim";
import type { AgentRunStatus } from "../../domain/agent-trace";
import type { ClaimFactExtractionRow } from "../../domain/claim-facts";
import type { DocumentKind } from "../../domain/document";
import type {
  AgentLlmCallRecord,
  AgentRunRecord,
  AgentStepRecord,
} from "../agent-trace-records";

export type LoadedClaimFactsDocument = {
  id: string;
  filename: string;
  kind: DocumentKind;
  pages: Array<{ pageNumber: number; text: string }>;
};

export type LoadedClaimFactsInput = {
  claim: {
    id: string;
    state: ClaimState;
    claimType: ClaimType;
  };
  documents: LoadedClaimFactsDocument[];
  sensitive: {
    nif: string | null;
    email: string | null;
    phone: string | null;
    plate: string | null;
  };
  existingRun: { id: string; status: AgentRunStatus } | null;
  existingFactCount: number;
};

export type ClaimFactsFollowUpJob = {
  id: string;
  step: "match-policy";
  payload: { claimId: string };
  idempotencyKey: string;
};

export type SaveClaimFactsInput = {
  claimId: string;
  targetState: "TRIAGED" | "NEEDS_HUMAN";
  now: Date;
  run: AgentRunRecord;
  step: AgentStepRecord;
  calls: AgentLlmCallRecord[];
  facts: ClaimFactExtractionRow[];
  event: {
    id: string;
    type: "CLAIM_FACTS_EXTRACTED" | "CLAIM_FACTS_FAILED";
    payload: Record<string, unknown>;
    createdAt: Date;
  };
  followUpJobs: ClaimFactsFollowUpJob[];
};

export interface ClaimFactsRepositoryShape {
  loadForExtraction(
    claimId: string,
  ): Effect.Effect<LoadedClaimFactsInput | null, AppError>;
  saveExtraction(
    input: SaveClaimFactsInput,
  ): Effect.Effect<{ state: ClaimState; version: number }, AppError>;
}

export class ClaimFactsRepository extends Context.Service<
  ClaimFactsRepository,
  ClaimFactsRepositoryShape
>()("ClaimFactsRepository") {}
