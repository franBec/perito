import { randomUUID } from "node:crypto";

import { Effect } from "effect";
import type { z } from "zod";

import { EmailGateway } from "@/features/email";
import {
  ConflictError,
  InternalError,
  NotFoundError,
  ValidationError,
  type AppError,
} from "@/lib/errors";

import {
  clientEmailMessageSchema,
  clientEmailPayloadSchema,
} from "../../domain/client-email";
import { ApprovalRepository } from "../ports/approval-repository";

const APPROVAL_TYPE = "EMAIL_SEND";
const OUTBOX_IDEMPOTENCY_PREFIX = "email-send";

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

export type ApproveClientEmailResult =
  | { status: "APPROVED"; outboxId: string }
  | {
      status: "ALREADY_DECIDED";
      decision: "APPROVED" | "REJECTED";
    };

export const approveClientEmail = Effect.fn("approveClientEmail")(
  function* (input: {
    claimId: string;
    approvalId: string;
    subject: string;
    body: string;
    actor: string;
    now: Date;
  }): Effect.fn.Return<
    ApproveClientEmailResult,
    AppError,
    ApprovalRepository | EmailGateway
  > {
    const repository = yield* ApprovalRepository;
    const gateway = yield* EmailGateway;

    const message = clientEmailMessageSchema.safeParse({
      subject: input.subject,
      body: input.body,
    });

    if (!message.success) {
      return yield* Effect.fail(
        new ValidationError({
          message: "Check the client email.",
          fields: fieldsFromIssues(message.error.issues),
        }),
      );
    }

    const loaded = yield* repository.loadForDecision({
      claimId: input.claimId,
      approvalId: input.approvalId,
    });

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({
          resource: "Approval",
          id: input.approvalId,
        }),
      );
    }

    if (loaded.approval.type !== APPROVAL_TYPE) {
      return yield* Effect.fail(
        new ConflictError({
          message: `Approval ${input.approvalId} is not a client email approval`,
          reason: "APPROVAL_TYPE_MISMATCH",
        }),
      );
    }

    if (loaded.approval.status !== "PENDING") {
      return {
        status: "ALREADY_DECIDED",
        decision: loaded.approval.status,
      } as const;
    }

    if (loaded.claim.state !== "DOCS_PENDING") {
      return yield* Effect.fail(
        new ConflictError({
          message: `Claim ${input.claimId} is not waiting for a client email (${loaded.claim.state})`,
          reason: "CLAIM_NOT_DOCS_PENDING",
        }),
      );
    }

    const draft = clientEmailPayloadSchema.safeParse(
      loaded.approval.payload,
    );

    if (!draft.success) {
      return yield* Effect.fail(
        new InternalError({
          message: "The stored client email draft is invalid",
        }),
      );
    }

    const idempotencyKey = `${OUTBOX_IDEMPOTENCY_PREFIX}:${input.approvalId}`;
    const receipt = yield* gateway.send({
      to: draft.data.to,
      subject: message.data.subject,
      body: message.data.body,
      idempotencyKey,
    });

    const outboxId = randomUUID();
    const result = yield* repository.approveEmail({
      claimId: input.claimId,
      approvalId: input.approvalId,
      toEmail: draft.data.to,
      subject: message.data.subject,
      body: message.data.body,
      decidedBy: input.actor,
      now: input.now,
      outbox: {
        id: outboxId,
        providerMessageId: receipt.providerMessageId,
        sentAt: input.now,
        idempotencyKey,
      },
      event: {
        id: randomUUID(),
        type: "CLIENT_EMAIL_SENT",
        payload: {
          approvalId: input.approvalId,
          outboxId,
          to: draft.data.to,
          subject: message.data.subject,
          idempotencyKey,
          providerMessageId: receipt.providerMessageId,
        },
        createdAt: input.now,
      },
    });

    if (!result.applied) {
      return {
        status: "ALREADY_DECIDED",
        decision: result.decision,
      } as const;
    }

    return { status: "APPROVED", outboxId } as const;
  },
);
