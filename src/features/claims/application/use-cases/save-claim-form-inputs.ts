import { createHash, randomUUID } from "node:crypto";

import { Effect } from "effect";

import { ValidationError, type AppError } from "@/lib/errors";

import {
  claimFormInputIssues,
  claimFormRelevantInputs,
} from "../../domain/claim-form";
import { ClaimFormRepository } from "../ports/claim-form-repository";

export type SaveClaimFormInputsResult =
  | { status: "QUEUED" }
  | {
      status: "SKIPPED";
      reason: "NOT_COVERED" | "ALREADY_PAST_FORM";
    };

export const saveClaimFormInputs = Effect.fn("saveClaimFormInputs")(
  function* (input: {
    claimId: string;
    values: Record<string, string>;
    actor: string;
    now: Date;
  }): Effect.fn.Return<
    SaveClaimFormInputsResult,
    AppError,
    ClaimFormRepository
  > {
    const repository = yield* ClaimFormRepository;
    const issues = claimFormInputIssues(input.values);

    if (Object.keys(issues).length > 0) {
      return yield* Effect.fail(
        new ValidationError({
          message: "Check the claim form fields.",
          fields: issues,
        }),
      );
    }

    const values = claimFormRelevantInputs(input.values);

    if (values.length === 0) {
      return yield* Effect.fail(
        new ValidationError({
          message: "Enter at least one field.",
          fields: { form: ["Enter at least one field."] },
        }),
      );
    }

    const fingerprint = createHash("sha256")
      .update(
        values
          .map((entry) => `${entry.key}=${entry.value}`)
          .sort()
          .join("\n"),
      )
      .digest("hex")
      .slice(0, 16);

    const saved = yield* repository.saveFormInputs({
      claimId: input.claimId,
      values,
      actor: input.actor,
      now: input.now,
      event: {
        id: randomUUID(),
        payload: {
          keys: values.map((entry) => entry.key),
        },
        createdAt: input.now,
      },
      job: {
        id: randomUUID(),
        step: "fill-claim-form",
        payload: { claimId: input.claimId },
        idempotencyKey: `fill-claim-form:${input.claimId}:input:${fingerprint}`,
      },
    });

    if (!saved.applied) {
      return { status: "SKIPPED", reason: saved.reason } as const;
    }

    return { status: "QUEUED" } as const;
  },
);
