import { randomUUID } from "node:crypto";

import { Effect } from "effect";
import { z } from "zod";

import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type AppError,
} from "@/lib/errors";

import type { ClaimState } from "../../domain/claim";
import {
  ESCALATION_RESOLUTION_ACTIONS,
  RESOLUTION_NOTE_MAX_LENGTH,
  RESOLUTION_NOTE_MIN_LENGTH,
} from "../../domain/handover";
import { HandoverRepository } from "../ports/handover-repository";

const resolveEscalationSchema = z.object({
  claimId: z.string().min(1),
  escalationId: z.string().min(1),
  action: z.enum(ESCALATION_RESOLUTION_ACTIONS),
  policyId: z.string().min(1).nullable().optional(),
  note: z
    .string()
    .trim()
    .min(RESOLUTION_NOTE_MIN_LENGTH, "Write a short note for the case record.")
    .max(
      RESOLUTION_NOTE_MAX_LENGTH,
      `The note must be ${RESOLUTION_NOTE_MAX_LENGTH} characters or fewer.`,
    ),
});

function fieldsFromIssues(
  issues: z.ZodError["issues"],
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};

  for (const issue of issues) {
    const key = issue.path[0];

    if (typeof key === "string") {
      fields[key] = [...(fields[key] ?? []), issue.message];
    }
  }

  return fields;
}

export type ResolveEscalationResult =
  { status: "RESOLVED"; state: ClaimState } | { status: "ALREADY_RESOLVED" };

export const resolveEscalation = Effect.fn("resolveEscalation")(
  function* (input: {
    claimId: string;
    escalationId: string;
    action: string;
    policyId?: string | null;
    note: string;
    actor: string;
    now: Date;
  }): Effect.fn.Return<ResolveEscalationResult, AppError, HandoverRepository> {
    const parsed = resolveEscalationSchema.safeParse(input);

    if (!parsed.success) {
      return yield* Effect.fail(
        new ValidationError({
          message: "Check the handover decision.",
          fields: fieldsFromIssues(parsed.error.issues),
        }),
      );
    }

    const repository = yield* HandoverRepository;

    const result = yield* repository.resolve({
      claimId: parsed.data.claimId,
      escalationId: parsed.data.escalationId,
      action: parsed.data.action,
      policyId: parsed.data.policyId ?? null,
      note: parsed.data.note,
      actor: input.actor,
      now: input.now,
      eventId: randomUUID(),
    });

    switch (result.status) {
      case "RESOLVED":
        return { status: "RESOLVED", state: result.state } as const;
      case "ALREADY_RESOLVED":
        return { status: "ALREADY_RESOLVED" } as const;
      case "NOT_FOUND":
        return yield* Effect.fail(
          new NotFoundError({
            resource: "Escalation",
            id: parsed.data.escalationId,
          }),
        );
      case "CLAIM_NOT_NEEDS_HUMAN":
        return yield* Effect.fail(
          new ConflictError({
            message: `Claim ${parsed.data.claimId} is not waiting for a human (${result.state})`,
            reason: "CLAIM_NOT_NEEDS_HUMAN",
          }),
        );
      case "CONFLICT":
        return yield* Effect.fail(
          new ConflictError({
            message: `Claim ${parsed.data.claimId} cannot move from ${result.from} to ${result.to}`,
            reason: "INVALID_STATE_TRANSITION",
          }),
        );
      case "POLICY_REQUIRED":
        return yield* Effect.fail(
          new ValidationError({
            message: "Choose the policy that covers this claim.",
            fields: { policyId: ["Choose the policy that covers this claim."] },
          }),
        );
      case "ACTION_NOT_ALLOWED":
        return yield* Effect.fail(
          new ValidationError({
            message: "This handover reason does not allow that decision.",
            fields: {
              action: ["This handover reason does not allow that decision."],
            },
          }),
        );
    }
  },
);
