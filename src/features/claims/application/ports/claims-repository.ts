import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimDetail, ClaimSummary } from "../dto";
import type { ClaimState, ClaimType } from "../../domain/claim";
import type { DocumentKind, UploadMime } from "../../domain/document";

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
  }): Effect.Effect<{ id: string }, AppError>;
  getState(id: string): Effect.Effect<ClaimState | null, AppError>;
  transitionState(input: {
    claimId: string;
    from: ClaimState;
    to: ClaimState;
    actor: string;
    now: Date;
  }): Effect.Effect<{ state: ClaimState; version: number }, AppError>;
}

export class ClaimsRepository extends Context.Service<
  ClaimsRepository,
  ClaimsRepositoryShape
>()("ClaimsRepository") {}
