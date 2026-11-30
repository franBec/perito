import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import { NotFoundError, type AppError } from "@/lib/errors";

import {
  buildClaimFormFields,
  type ClaimFormFieldKey,
} from "../../domain/claim-form";
import { ClaimFormFiller } from "../ports/claim-form-filler";
import { ClaimFormRepository } from "../ports/claim-form-repository";
import { ClaimFormTemplateSource } from "../ports/claim-form-template";
import { DocumentStorage } from "../ports/document-storage";

const FORM_FILENAME = "atlantica-claim-form.pdf";

const PAST_FORM_STATES = ["AWAITING_APPROVAL", "SUBMITTED", "CLOSED"] as const;

export type FillClaimFormResult =
  | { status: "FILLED"; state: "FORM_FILLED"; documentId: string }
  | {
      status: "NEEDS_INPUT";
      state: "COVERAGE_CHECKED";
      documentId: string;
      missingRequiredKeys: ClaimFormFieldKey[];
    }
  | {
      status: "SKIPPED";
      reason: "NOT_COVERED" | "ALREADY_PAST_FORM";
    };

/**
 * Deterministic form fill. No prompt, no model call and no `agent_runs` row:
 * the values come from the cited extraction, the stored policy and client
 * records, or a previous advisor edit. The generated PDF is written before the
 * transaction and stays readable through the claim-scoped file route.
 */
export const fillClaimForm = Effect.fn("fillClaimForm")(
  function* (input: {
    claimId: string;
    now: () => Date;
  }): Effect.fn.Return<
    FillClaimFormResult,
    AppError,
    | ClaimFormRepository
    | ClaimFormTemplateSource
    | ClaimFormFiller
    | DocumentStorage
  > {
    const repository = yield* ClaimFormRepository;
    const templates = yield* ClaimFormTemplateSource;
    const filler = yield* ClaimFormFiller;
    const storage = yield* DocumentStorage;

    const loaded = yield* repository.loadForFormFill(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (
      loaded.claim.state !== "COVERAGE_CHECKED" &&
      loaded.claim.state !== "FORM_FILLED"
    ) {
      return {
        status: "SKIPPED",
        reason: (PAST_FORM_STATES as readonly string[]).includes(
          loaded.claim.state,
        )
          ? "ALREADY_PAST_FORM"
          : "NOT_COVERED",
      } as const;
    }

    const built = buildClaimFormFields({
      facts: loaded.facts,
      policy: loaded.policy,
      client: loaded.client,
      documents: loaded.documents,
      existing: loaded.existingFields,
    });
    const documentId = loaded.formDocument?.id ?? randomUUID();
    const storageKey = `${input.claimId}/claim-form.pdf`;
    const targetState =
      built.missingRequiredKeys.length === 0 ? "FORM_FILLED" : "COVERAGE_CHECKED";
    const regenerated = loaded.formDocument !== null;
    const eventId = randomUUID();

    const saved = yield* Effect.gen(function* () {
      const template = yield* templates.load();
      const bytes = yield* filler.fill({
        templateBytes: template.bytes,
        templateVersion: template.version,
        values: built.values,
      });
      const stored = yield* storage.save({
        claimId: input.claimId,
        documentId,
        mime: "application/pdf",
        data: bytes,
        storageKey,
      });

      return yield* repository.saveFormFill({
        claimId: input.claimId,
        now: input.now(),
        document: {
          id: documentId,
          filename: FORM_FILENAME,
          mime: "application/pdf",
          sizeBytes: bytes.byteLength,
          storageKey: stored.storageKey,
        },
        fields: built.fields,
        missingRequiredKeys: built.missingRequiredKeys,
        advisorInputKeys: built.advisorInputKeys,
        targetState,
        event: {
          id: eventId,
          createdAt: input.now(),
          fieldCount: built.fields.length,
          missingRequiredKeys: built.missingRequiredKeys,
          advisorInputKeys: built.advisorInputKeys,
          targetState,
          regenerated,
        },
      });
    }).pipe(
      Effect.catchEager((error: AppError) => {
        const failedAt = input.now();
        const reason =
          typeof (error as { reason?: unknown }).reason === "string"
            ? ((error as { reason: string }).reason)
            : "FILL_FAILED";

        return repository
          .markFormFillFailed({
            claimId: input.claimId,
            reason,
            message: error.message,
            now: failedAt,
            event: {
              id: randomUUID(),
              payload: {
                reason,
                message: error.message,
              },
              createdAt: failedAt,
            },
          })
          .pipe(Effect.andThen(Effect.fail(error)));
      }),
    );

    if (!saved.applied) {
      return { status: "SKIPPED", reason: saved.reason } as const;
    }

    if (saved.state === "FORM_FILLED") {
      return {
        status: "FILLED",
        state: "FORM_FILLED",
        documentId: saved.documentId,
      } as const;
    }

    return {
      status: "NEEDS_INPUT",
      state: "COVERAGE_CHECKED",
      documentId: saved.documentId,
      missingRequiredKeys: built.missingRequiredKeys,
    } as const;
  },
);
