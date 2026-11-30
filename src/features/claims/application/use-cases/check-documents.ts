import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import { NotFoundError, type AppError } from "@/lib/errors";

import {
  evaluateChecklist,
  summarizeChecklist,
  type ChecklistCounts,
} from "../../domain/checklist";
import { ATLANTICA_AUTO_CHECKLIST } from "../../domain/checklists/atlantica-auto";
import {
  ChecklistRepository,
  type ChecklistFollowUpJob,
} from "../ports/checklist-repository";

const CHECKABLE_STATES = ["MATCHED", "DOCS_CHECKED", "DOCS_PENDING"] as const;

export type CheckDocumentsResult =
  | {
      status: "COMPLETED";
      state: "DOCS_PENDING" | "READY";
      counts: ChecklistCounts;
    }
  | {
      status: "SKIPPED";
      reason: "NOT_MATCHED" | "ALREADY_CHECKED" | "ALREADY_PAST_CHECKLIST";
    };

export const checkDocuments = Effect.fn("checkDocuments")(
  function* (input: {
    claimId: string;
    now: () => Date;
  }): Effect.fn.Return<
    CheckDocumentsResult,
    AppError,
    ChecklistRepository
  > {
    const repository = yield* ChecklistRepository;

    const loaded = yield* repository.loadForChecklist(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (
      !(CHECKABLE_STATES as readonly string[]).includes(loaded.claim.state)
    ) {
      return {
        status: "SKIPPED",
        reason:
          loaded.claim.state === "NEEDS_HUMAN"
            ? "NOT_MATCHED"
            : "ALREADY_PAST_CHECKLIST",
      } as const;
    }

    const results = evaluateChecklist(
      ATLANTICA_AUTO_CHECKLIST,
      loaded.documents,
    );
    const summary = summarizeChecklist(results);
    const targetState = summary.hasMissingRequired
      ? "DOCS_PENDING"
      : "READY";
    const now = input.now();
    const followUpJobs: ChecklistFollowUpJob[] =
      targetState === "DOCS_PENDING" && summary.requiredMissingKeys.length > 0
        ? [
            {
              id: randomUUID(),
              step: "draft-client-email",
              payload: { claimId: input.claimId },
              idempotencyKey: `draft-client-email:${input.claimId}`,
            },
          ]
        : targetState === "READY"
          ? [
              {
                id: randomUUID(),
                step: "assess-coverage",
                payload: { claimId: input.claimId },
                idempotencyKey: `assess-coverage:${input.claimId}`,
              },
            ]
          : [];

    const saved = yield* repository.saveChecklist({
      claimId: input.claimId,
      items: results.map((item, position) => ({
        key: item.key,
        label: item.label,
        required: item.required,
        status: item.status,
        evidenceDocumentId: item.evidence?.documentId ?? null,
        detail: item.detail,
        position,
      })),
      targetState,
      now,
      followUpJobs,
      event: {
        id: randomUUID(),
        type: "DOCUMENTS_CHECKED",
        payload: {
          targetState,
          counts: summary.counts,
          requiredMissingKeys: summary.requiredMissingKeys,
          items: results.map((item) => ({
            key: item.key,
            status: item.status,
            evidenceDocumentId: item.evidence?.documentId ?? null,
          })),
        },
        createdAt: now,
      },
    });

    if (!saved.applied) {
      return {
        status: "SKIPPED",
        reason: saved.reason,
      } as const;
    }

    return {
      status: "COMPLETED",
      state: saved.state,
      counts: summary.counts,
    } as const;
  },
);
