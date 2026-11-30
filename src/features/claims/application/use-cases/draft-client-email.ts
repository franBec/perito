import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import { NotFoundError, type AppError } from "@/lib/errors";

import { buildClientEmailDraft } from "../../domain/client-email";
import {
  ApprovalRepository,
  type ApprovalSkipReason,
} from "../ports/approval-repository";

const APPROVAL_TYPE = "EMAIL_SEND";
const APPROVAL_IDEMPOTENCY_PREFIX = "approval:EMAIL_SEND";

export type DraftClientEmailResult =
  | { status: "DRAFTED"; approvalId: string }
  | {
      status: "SKIPPED";
      reason:
        | "NOT_DOCS_PENDING"
        | "NO_MISSING_ITEMS"
        | "NO_RECIPIENT"
        | "ALREADY_DRAFTED";
    };

export const draftClientEmail = Effect.fn("draftClientEmail")(
  function* (input: {
    claimId: string;
    now: () => Date;
  }): Effect.fn.Return<DraftClientEmailResult, AppError, ApprovalRepository> {
    const repository = yield* ApprovalRepository;

    const loaded = yield* repository.loadForDraft(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (loaded.claim.state !== "DOCS_PENDING") {
      return { status: "SKIPPED", reason: "NOT_DOCS_PENDING" } as const;
    }

    if (loaded.hasApproval) {
      return { status: "SKIPPED", reason: "ALREADY_DRAFTED" } as const;
    }

    const now = input.now();
    const recordSkip = (reason: ApprovalSkipReason) =>
      repository.recordSkip({
        claimId: input.claimId,
        reason,
        event: {
          id: randomUUID(),
          type: "CLIENT_EMAIL_SKIPPED",
          payload: {},
          createdAt: now,
        },
      });

    if (loaded.client === null) {
      yield* recordSkip("NO_RECIPIENT");

      return { status: "SKIPPED", reason: "NO_RECIPIENT" } as const;
    }

    const missingItems = loaded.items
      .filter((item) => item.required && item.status !== "PRESENT")
      .map((item) => ({ key: item.key, position: item.position }));

    if (missingItems.length === 0) {
      yield* recordSkip("NO_MISSING_ITEMS");

      return { status: "SKIPPED", reason: "NO_MISSING_ITEMS" } as const;
    }

    const draft = buildClientEmailDraft({
      clientName: loaded.client.name,
      policyNumber: loaded.policyNumber,
      plate: loaded.plate,
      missingItems,
    });

    if (draft === null) {
      yield* recordSkip("NO_MISSING_ITEMS");

      return { status: "SKIPPED", reason: "NO_MISSING_ITEMS" } as const;
    }

    const approvalId = randomUUID();
    const missingItemKeys = missingItems.map((item) => item.key);
    const created = yield* repository.createEmailDraft({
      claimId: input.claimId,
      approvalId,
      payload: {
        to: loaded.client.email,
        subject: draft.subject,
        body: draft.body,
        missingItemKeys,
      },
      idempotencyKey: `${APPROVAL_IDEMPOTENCY_PREFIX}:${input.claimId}`,
      now,
      event: {
        id: randomUUID(),
        type: "CLIENT_EMAIL_DRAFTED",
        payload: {
          approvalId,
          to: loaded.client.email,
          subject: draft.subject,
          missingItemKeys,
          type: APPROVAL_TYPE,
        },
        createdAt: now,
      },
    });

    if (!created.created) {
      return { status: "SKIPPED", reason: "ALREADY_DRAFTED" } as const;
    }

    return { status: "DRAFTED", approvalId } as const;
  },
);
