import { describe, expect, it } from "vitest";

import type { ClaimRunDetailRecord } from "./ports/claims-repository";
import { buildClaimTraceExport } from "./trace-export";

const CREATED_AT = new Date("2026-01-01T10:00:00.000Z");

function buildRecord(): ClaimRunDetailRecord {
  return {
    claim: {
      id: "claim-1",
      state: "COVERAGE_CHECKED",
      stateLabel: "Coverage checked",
      clientName: "Marta Silva",
    },
    run: {
      id: "run-1",
      kind: "COVERAGE",
      status: "COMPLETED",
      model: "deepseek/deepseek-v4.1-flash",
      promptVersion: "coverage/v1",
      startedAt: CREATED_AT,
      finishedAt: CREATED_AT,
      inputTokens: 10,
      outputTokens: 20,
      costUsdMicros: 30,
      latencyMs: 40,
      error: "Bearer abc.def.ghi sk-1234567890abcdefghij",
    },
    steps: [
      {
        id: "step-1",
        name: "assess-coverage",
        status: "COMPLETED",
        input: {
          claimId: "claim-1",
          nif: "123456789",
          email: "marta@example.pt",
          phone: "912 345 678",
          plate: "AA-12-BB",
          apiKey: "sk-1234567890abcdefghij",
          authorization: "Bearer abc.def.ghi",
          inputTokens: 10,
        },
        output: {
          verdict: "COVERED",
          confidence: 92,
        },
        error: null,
        latencyMs: 40,
        createdAt: CREATED_AT,
      },
    ],
    calls: [
      {
        id: "call-1",
        attempt: 1,
        model: "deepseek/deepseek-v4.1-flash",
        status: "COMPLETED",
        inputTokens: 10,
        outputTokens: 20,
        costUsdMicros: 30,
        latencyMs: 40,
        error: "Bearer abc.def.ghi",
        createdAt: CREATED_AT,
      },
    ],
    sensitive: {
      nif: "123456789",
      email: "marta@example.pt",
      phone: "912 345 678",
      plate: "AA-12-BB",
    },
  };
}

describe("claim trace export", () => {
  it("redacts sensitive values and secrets", () => {
    const exported = buildClaimTraceExport(buildRecord());
    const serialized = JSON.stringify(exported);

    expect(serialized).not.toContain("123456789");
    expect(serialized).not.toContain("marta@example.pt");
    expect(serialized).not.toContain("912 345 678");
    expect(serialized).not.toContain("AA-12-BB");
    expect(serialized).not.toContain("sk-1234567890abcdefghij");
    expect(serialized).not.toContain("Bearer abc.def.ghi");
    expect(serialized).not.toContain("Marta Silva");
  });

  it("keeps token counts and model metadata", () => {
    const exported = buildClaimTraceExport(buildRecord());

    expect(exported.run.inputTokens).toBe(10);
    expect(exported.run.outputTokens).toBe(20);
    expect(exported.calls[0]?.inputTokens).toBe(10);
    expect(exported.calls[0]?.model).toBe(
      "deepseek/deepseek-v4.1-flash",
    );
  });

  it("does not export prompt or response payloads", () => {
    const exported = buildClaimTraceExport(buildRecord());

    expect(exported.calls[0]).not.toHaveProperty("request");
    expect(exported.calls[0]).not.toHaveProperty("response");
    expect(exported).not.toHaveProperty("system");
    expect(exported).not.toHaveProperty("prompt");
  });

  it("redacts secret keys but keeps token counters", () => {
    const exported = buildClaimTraceExport(buildRecord());
    const input = exported.steps[0]?.input;

    expect(input?.apiKey).toBe("[REDACTED]");
    expect(input?.authorization).toBe("[REDACTED]");
    expect(input?.inputTokens).toBe(10);
  });
});
