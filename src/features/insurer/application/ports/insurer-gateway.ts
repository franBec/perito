import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

export type OutboundSubmission = {
  claimId: string;
  policyNumber: string | null;
  formPdf: {
    filename: string;
    bytes: Uint8Array;
  };
  idempotencyKey: string;
  /**
   * 1-based submission attempt. The mock uses it to fail the forced outage
   * exactly once. A real adapter must not depend on it for idempotency.
   */
  attempt: number;
  /**
   * Demo-only flag. The mock returns a transient 503 on the first attempt.
   * Production composition keeps `INSURER_GATEWAY=mock` only.
   */
  simulateOutage: boolean;
};

export type SubmissionReceipt = {
  reference: string;
};

export interface InsurerGatewayShape {
  readonly name: "mock";
  submit(
    submission: OutboundSubmission,
  ): Effect.Effect<SubmissionReceipt, AppError>;
}

export class InsurerGateway extends Context.Service<
  InsurerGateway,
  InsurerGatewayShape
>()("InsurerGateway") {}
