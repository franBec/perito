import { createHash, randomUUID } from "node:crypto";

import { Effect } from "effect";

import { NotFoundError, type AppError } from "@/lib/errors";

import {
  CLAIM_SUBMIT_APPROVAL_KEY_PREFIX,
  claimSubmitPayloadSchema,
} from "../../domain/claim-submission";
import { CLAIM_FORM_TEMPLATE_VERSION } from "../../domain/claim-form";
import { DocumentStorage } from "../ports/document-storage";
import { SubmissionRepository } from "../ports/submission-repository";

export type RequestSubmissionApprovalResult =
  | { status: "REQUESTED"; approvalId: string }
  | {
      status: "SKIPPED";
      reason: "NOT_READY" | "ALREADY_REQUESTED";
    };

/**
 * The advisor freezes the filled form and opens the submission gate. The
 * approval payload pins the PDF document and its hash. No submission row exists
 * until the approval is approved.
 */
export const requestSubmissionApproval = Effect.fn("requestSubmissionApproval")(
  function* (input: {
    claimId: string;
    actor: string;
    now: Date;
  }): Effect.fn.Return<
    RequestSubmissionApprovalResult,
    AppError,
    SubmissionRepository | DocumentStorage
  > {
    const repository = yield* SubmissionRepository;
    const storage = yield* DocumentStorage;

    const loaded = yield* repository.loadForRequest(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (loaded.claim.state !== "FORM_FILLED") {
      return { status: "SKIPPED", reason: "NOT_READY" } as const;
    }

    if (
      loaded.formDocument === null ||
      loaded.missingRequiredFieldKeys.length > 0
    ) {
      return { status: "SKIPPED", reason: "NOT_READY" } as const;
    }

    if (loaded.existingApproval !== null) {
      if (loaded.existingApproval.status === "PENDING") {
        return { status: "SKIPPED", reason: "ALREADY_REQUESTED" } as const;
      }
    }

    const bytes = yield* storage.read(loaded.formDocument.storageKey);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const payload = claimSubmitPayloadSchema.parse({
      documentId: loaded.formDocument.id,
      storageKey: loaded.formDocument.storageKey,
      sha256,
      templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
      fieldCount: loaded.fieldCount,
    });

    const approvalId = randomUUID();
    const approvalKey =
      loaded.approvalCount === 0
        ? `${CLAIM_SUBMIT_APPROVAL_KEY_PREFIX}:${input.claimId}`
        : `${CLAIM_SUBMIT_APPROVAL_KEY_PREFIX}:${input.claimId}:${loaded.approvalCount}`;
    const created = yield* repository.createSubmissionApproval({
      claimId: input.claimId,
      approvalId,
      payload,
      idempotencyKey: approvalKey,
      actor: input.actor,
      now: input.now,
      event: {
        id: randomUUID(),
        type: "CLAIM_SUBMIT_REQUESTED",
        payload: {
          approvalId,
          documentId: payload.documentId,
          sha256: payload.sha256,
          templateVersion: payload.templateVersion,
          fieldCount: payload.fieldCount,
          attempt: loaded.approvalCount + 1,
        },
        createdAt: input.now,
      },
    });

    if (!created.created) {
      return {
        status: "SKIPPED",
        reason:
          created.reason === "ALREADY_REQUESTED"
            ? "ALREADY_REQUESTED"
            : "NOT_READY",
      } as const;
    }

    return { status: "REQUESTED", approvalId } as const;
  },
);
