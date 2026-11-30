import { createHash } from "node:crypto";

import { Effect, Layer } from "effect";

import { UpstreamError } from "@/lib/errors";

import {
  InsurerGateway,
  type InsurerGatewayShape,
} from "../../application/ports/insurer-gateway";

const OUTAGE_MESSAGE = "The insurer gateway is unavailable (503).";
const REJECTION_MESSAGE =
  "The insurer rejected the submission (400): policy number is missing.";

function referenceFor(idempotencyKey: string): string {
  const digest = createHash("sha256")
    .update(idempotencyKey)
    .digest("hex")
    .slice(0, 10)
    .toUpperCase();

  return `ATL-${digest}`;
}

/**
 * Side-effect-free mock. The reference is derived from the idempotency key, so
 * a repeated call with the same key returns the same receipt. The forced outage
 * fails only the first attempt; the attempt number comes from the durable
 * submission row, never from process memory.
 */
export const MockInsurerGatewayLive = Layer.succeed(InsurerGateway, {
  name: "mock",
  submit: (submission) => {
    if (submission.simulateOutage && submission.attempt === 1) {
      return Effect.fail(
        new UpstreamError({
          message: OUTAGE_MESSAGE,
          service: "insurer",
          retryable: true,
        }),
      );
    }

    if (
      submission.policyNumber === null ||
      submission.policyNumber.trim().length === 0
    ) {
      return Effect.fail(
        new UpstreamError({
          message: REJECTION_MESSAGE,
          service: "insurer",
          retryable: false,
        }),
      );
    }

    return Effect.succeed({
      reference: referenceFor(submission.idempotencyKey),
    });
  },
} satisfies InsurerGatewayShape);
