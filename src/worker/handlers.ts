import { Effect } from "effect";
import { z } from "zod";

import type { AppServices } from "@/effect/runtime";
import {
  extractClaimFacts,
  extractDocumentPages,
  extractPolicyClauses,
  matchPolicy,
} from "@/features/claims";
import type { JobHandlers } from "@/features/jobs";
import { InternalError, UpstreamError } from "@/lib/errors";

const extractionPayloadSchema = z.object({
  documentId: z.string().min(1),
});

const claimFactsPayloadSchema = z.object({
  claimId: z.string().min(1),
});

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
    const parsed = claimFactsPayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid claim facts job payload" }),
      );
    }

    return extractClaimFacts({
      claimId: parsed.data.claimId,
      now: () => new Date(),
    }).pipe(Effect.asVoid);
  },

  "match-policy": (job) => {
    const parsed = claimFactsPayloadSchema.safeParse(job.payload);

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
    const parsed = claimFactsPayloadSchema.safeParse(job.payload);

    if (!parsed.success) {
      return Effect.fail(
        new InternalError({ message: "Invalid policy clauses job payload" }),
      );
    }

    return extractPolicyClauses({
      claimId: parsed.data.claimId,
      now: () => new Date(),
    }).pipe(Effect.asVoid);
  },
};
