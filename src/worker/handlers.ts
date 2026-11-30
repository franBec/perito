import { Effect } from "effect";
import { z } from "zod";

import type { AppServices } from "@/effect/runtime";
import {
  assessCoverage,
  checkDocuments,
  draftClientEmail,
  extractClaimFacts,
  extractDocumentPages,
  extractPolicyClauses,
  fillClaimForm,
  matchPolicy,
  submitClaim,
} from "@/features/claims";
import type { JobHandlers } from "@/features/jobs";
import { InternalError, UpstreamError } from "@/lib/errors";

const extractionPayloadSchema = z.object({
  documentId: z.string().min(1),
});

const claimIdPayloadSchema = z.object({
  claimId: z.string().min(1),
});

const resumablePayloadSchema = claimIdPayloadSchema.extend({
  resume: z.boolean().optional(),
  escalationId: z.string().min(1).optional(),
});

function resumeSuffix(input: {
  resume?: boolean;
  escalationId?: string;
}): string | undefined {
  return input.resume === true && input.escalationId !== undefined
    ? `:resume:${input.escalationId}`
    : undefined;
}

export const workerHandlers: JobHandlers<AppServices> = {
  echo: (job) => Effect.succeed(job.payload),

  fail: () =>
    Effect.fail(
      new UpstreamError({
        message: "Synthetic job failure",
        service: "worker",
        retryable: true,
      }),
    ),

  "fail-terminal": () =>
    Effect.fail(
      new UpstreamError({
        message: "Synthetic terminal failure",
        service: "worker",
        retryable: false,
      }),
    ),

  "extract-document-pages": (job) => {
    const parsed = extractionPayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid extraction job payload" }),
      );
    }

    return extractDocumentPages({
      documentId: parsed.data.documentId,
      now: new Date(),
    }).pipe(Effect.asVoid);
  },

  "extract-claim-facts": (job) => {
    const parsed = resumablePayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid claim facts job payload" }),
      );
    }

    return extractClaimFacts({
      claimId: parsed.data.claimId,
      now: () => new Date(),
      resume: parsed.data.resume,
      keySuffix: resumeSuffix(parsed.data),
    }).pipe(Effect.asVoid);
  },

  "match-policy": (job) => {
    const parsed = claimIdPayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid policy match job payload" }),
      );
    }

    return matchPolicy({
      claimId: parsed.data.claimId,
      now: () => new Date(),
    }).pipe(Effect.asVoid);
  },

  "extract-policy-clauses": (job) => {
    const parsed = resumablePayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid policy clauses job payload" }),
      );
    }

    return extractPolicyClauses({
      claimId: parsed.data.claimId,
      now: () => new Date(),
      keySuffix: resumeSuffix(parsed.data),
    }).pipe(Effect.asVoid);
  },

  "check-documents": (job) => {
    const parsed = resumablePayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({
          message: "Invalid document checklist job payload",
        }),
      );
    }

    return checkDocuments({
      claimId: parsed.data.claimId,
      now: () => new Date(),
      keySuffix: resumeSuffix(parsed.data),
    }).pipe(Effect.asVoid);
  },

  "draft-client-email": (job) => {
    const parsed = resumablePayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid client email job payload" }),
      );
    }

    return draftClientEmail({
      claimId: parsed.data.claimId,
      now: () => new Date(),
      resume: parsed.data.resume,
      escalationId: parsed.data.escalationId,
    }).pipe(Effect.asVoid);
  },

  "assess-coverage": (job) => {
    const parsed = resumablePayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid coverage job payload" }),
      );
    }

    return assessCoverage({
      claimId: parsed.data.claimId,
      now: () => new Date(),
      resume: parsed.data.resume,
      keySuffix: resumeSuffix(parsed.data),
    }).pipe(Effect.asVoid);
  },

  "fill-claim-form": (job) => {
    const parsed = claimIdPayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid claim form job payload" }),
      );
    }

    return fillClaimForm({
      claimId: parsed.data.claimId,
      now: () => new Date(),
    }).pipe(Effect.asVoid);
  },

  "submit-claim": (job) => {
    const parsed = claimIdPayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid submission job payload" }),
      );
    }

    return submitClaim({
      claimId: parsed.data.claimId,
      attempt: job.attempts,
      maxAttempts: job.maxAttempts,
      now: new Date(),
    }).pipe(Effect.asVoid);
  },
};
