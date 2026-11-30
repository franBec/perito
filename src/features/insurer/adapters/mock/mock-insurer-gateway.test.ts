import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
  InsurerGateway,
  type OutboundSubmission,
} from "../../application/ports/insurer-gateway";
import { MockInsurerGatewayLive } from "./mock-insurer-gateway";

const bytes = new TextEncoder().encode("%PDF-1.7\n");

function submission(
  overrides: Partial<OutboundSubmission> = {},
): OutboundSubmission {
  return {
    claimId: "claim-1",
    policyNumber: "AP-2024-88421",
    formPdf: { filename: "claim-form.pdf", bytes },
    idempotencyKey: "insurer-submit:claim-1",
    attempt: 1,
    simulateOutage: false,
    ...overrides,
  };
}

function run<A, E>(effect: Effect.Effect<A, E, InsurerGateway>) {
  return Effect.runPromise(effect.pipe(Effect.provide(MockInsurerGatewayLive)));
}

describe("mock insurer gateway", () => {
  it("returns a deterministic reference for the same key", async () => {
    const first = await run(
      Effect.gen(function* () {
        const gateway = yield* InsurerGateway;
        return yield* gateway.submit(submission());
      }),
    );
    const second = await run(
      Effect.gen(function* () {
        const gateway = yield* InsurerGateway;
        return yield* gateway.submit(submission());
      }),
    );

    expect(first.reference).toMatch(/^ATL-[A-F0-9]{10}$/);
    expect(first.reference).toBe(second.reference);
  });

  it("changes the reference when the key changes", async () => {
    const first = await run(
      Effect.gen(function* () {
        const gateway = yield* InsurerGateway;
        return yield* gateway.submit(submission());
      }),
    );
    const second = await run(
      Effect.gen(function* () {
        const gateway = yield* InsurerGateway;
        return yield* gateway.submit(
          submission({ idempotencyKey: "insurer-submit:claim-2" }),
        );
      }),
    );

    expect(first.reference).not.toBe(second.reference);
  });

  it("fails the forced outage on the first attempt only", async () => {
    const firstError = await run(
      Effect.gen(function* () {
        const gateway = yield* InsurerGateway;
        return yield* Effect.flip(
          gateway.submit(submission({ simulateOutage: true, attempt: 1 })),
        );
      }),
    );

    expect(firstError._tag).toBe("UpstreamError");
    expect(firstError.retryable).toBe(true);
    expect(firstError.message).toContain("503");

    const second = await run(
      Effect.gen(function* () {
        const gateway = yield* InsurerGateway;
        return yield* gateway.submit(
          submission({ simulateOutage: true, attempt: 2 }),
        );
      }),
    );

    expect(second.reference).toMatch(/^ATL-/);
  });

  it("rejects a submission without a policy number as non-retryable", async () => {
    const error = await run(
      Effect.gen(function* () {
        const gateway = yield* InsurerGateway;
        return yield* Effect.flip(
          gateway.submit(submission({ policyNumber: null })),
        );
      }),
    );

    expect(error._tag).toBe("UpstreamError");
    expect(error.retryable).toBe(false);
    expect(error.message).toContain("400");
  });
});
