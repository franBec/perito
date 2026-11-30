import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimState } from "../../domain/claim";
import type {
  BuiltClaimFormField,
  ClaimFormClientRecord,
  ClaimFormDocumentRecord,
  ClaimFormExistingField,
  ClaimFormFactValue,
  ClaimFormFieldKey,
  ClaimFormPolicyRecord,
} from "../../domain/claim-form";
import type { DocumentKind } from "../../domain/document";

export type LoadedClaimForm = {
  claim: {
    id: string;
    state: ClaimState;
    version: number;
  };
  policy: ClaimFormPolicyRecord | null;
  client: ClaimFormClientRecord | null;
  facts: ClaimFormFactValue[];
  documents: Array<ClaimFormDocumentRecord & { id: string }>;
  existingFields: ClaimFormExistingField[];
  formDocument: {
    id: string;
    filename: string;
    mime: string;
    sizeBytes: number;
    storageKey: string;
  } | null;
  latestFailure: { reason: string; message: string } | null;
};

export type SaveFormFillInput = {
  claimId: string;
  now: Date;
  document: {
    id: string;
    filename: string;
    mime: string;
    sizeBytes: number;
    storageKey: string;
  };
  fields: BuiltClaimFormField[];
  missingRequiredKeys: ClaimFormFieldKey[];
  advisorInputKeys: ClaimFormFieldKey[];
  targetState: Extract<ClaimState, "COVERAGE_CHECKED" | "FORM_FILLED">;
  event: {
    id: string;
    createdAt: Date;
    fieldCount: number;
    missingRequiredKeys: ClaimFormFieldKey[];
    advisorInputKeys: ClaimFormFieldKey[];
    targetState: "COVERAGE_CHECKED" | "FORM_FILLED";
    regenerated: boolean;
  };
};

export type SaveFormFillResult =
  | { applied: true; state: ClaimState; version: number; documentId: string }
  | {
      applied: false;
      reason: "NOT_COVERED" | "ALREADY_PAST_FORM";
    };

export type SaveFormInputsInput = {
  claimId: string;
  values: Array<{ key: ClaimFormFieldKey; value: string }>;
  actor: string;
  now: Date;
  event: {
    id: string;
    payload: Record<string, unknown>;
    createdAt: Date;
  };
  job: {
    id: string;
    step: "fill-claim-form";
    payload: { claimId: string };
    idempotencyKey: string;
  };
};

export type SaveFormInputsResult =
  | { applied: true }
  | { applied: false; reason: "NOT_COVERED" | "ALREADY_PAST_FORM" };

export type EnqueueFormFillInput = {
  claimId: string;
  now: Date;
  job: {
    id: string;
    step: "fill-claim-form";
    payload: { claimId: string };
    idempotencyKey: string;
  };
};

export type EnqueueFormFillResult =
  | { applied: true }
  | { applied: false; reason: "NOT_COVERED" | "ALREADY_PAST_FORM" };

export type ClaimFormDocumentFile = {
  id: string;
  claimId: string;
  filename: string;
  mime: string;
  sizeBytes: number;
  kind: DocumentKind;
  storageKey: string;
};

export interface ClaimFormRepositoryShape {
  loadForFormFill(
    claimId: string,
  ): Effect.Effect<LoadedClaimForm | null, AppError>;
  saveFormFill(
    input: SaveFormFillInput,
  ): Effect.Effect<SaveFormFillResult, AppError>;
  saveFormInputs(
    input: SaveFormInputsInput,
  ): Effect.Effect<SaveFormInputsResult, AppError>;
  enqueueFormFill(
    input: EnqueueFormFillInput,
  ): Effect.Effect<EnqueueFormFillResult, AppError>;
  markFormFillFailed(input: {
    claimId: string;
    reason: string;
    message: string;
    now: Date;
    event: {
      id: string;
      payload: Record<string, unknown>;
      createdAt: Date;
    };
  }): Effect.Effect<void, AppError>;
  findClaimFormDocument(input: {
    claimId: string;
    documentId: string;
  }): Effect.Effect<ClaimFormDocumentFile | null, AppError>;
}

export class ClaimFormRepository extends Context.Service<
  ClaimFormRepository,
  ClaimFormRepositoryShape
>()("ClaimFormRepository") {}
