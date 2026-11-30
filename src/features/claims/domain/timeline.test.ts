import { describe, expect, it } from "vitest";

import {
  timelineActorLabel,
  timelineEventDetail,
  timelineEventLabel,
  timelineEventRunId,
  timelineEventTone,
} from "./timeline";

describe("timeline labels", () => {
  it("maps known event types", () => {
    expect(timelineEventLabel("CLAIM_RECEIVED")).toBe("Claim received");
    expect(timelineEventLabel("SUBMISSION_RETRY")).toBe("Submission retry");
  });

  it("falls back for unknown event types", () => {
    expect(timelineEventLabel("SOMETHING_NEW")).toBe("Something new");
  });

  it("maps tones", () => {
    expect(timelineEventTone("CLAIM_RECEIVED")).toBe("success");
    expect(timelineEventTone("SUBMISSION_RETRY")).toBe("warning");
    expect(timelineEventTone("SUBMISSION_FAILED")).toBe("danger");
    expect(timelineEventTone("CLAIM_STATE_CHANGED")).toBe("info");
  });

  it("maps actors without leaking emails", () => {
    expect(timelineActorLabel("worker")).toBe("Perito");
    expect(timelineActorLabel("client")).toBe("Client");
    expect(timelineActorLabel("demo@perito.pt")).toBe("Advisor");
  });
});

describe("timeline details", () => {
  it("labels state changes", () => {
    expect(
      timelineEventDetail("CLAIM_STATE_CHANGED", {
        from: "DOCS_PENDING",
        to: "READY",
      }),
    ).toBe("Documents pending → Ready");
  });

  it("does not echo the intake email", () => {
    const detail = timelineEventDetail("CLAIM_RECEIVED", {
      emailSubject: "Marta Silva collision",
      emailBody: "Phone 912 345 678",
      documents: [{ id: "1" }, { id: "2" }],
    });

    expect(detail).toBe("2 documents received");
  });

  it("does not echo the email recipient", () => {
    const detail = timelineEventDetail("CLIENT_EMAIL_DRAFTED", {
      to: "marta@example.pt",
      subject: "Documento em falta",
      missingItemKeys: ["FRIENDLY_STATEMENT"],
    });

    expect(detail).toBe("1 missing item in the draft");
  });

  it("summarizes submission retries", () => {
    expect(
      timelineEventDetail("SUBMISSION_RETRY", {
        attempt: 1,
        reason: "UPSTREAM_UNAVAILABLE",
      }),
    ).toBe("Attempt 1 failed: UPSTREAM_UNAVAILABLE; retrying");
  });

  it("summarizes the receipt", () => {
    expect(
      timelineEventDetail("SUBMISSION_SUCCEEDED", {
        reference: "ATL-ABC123",
        attempts: 2,
      }),
    ).toBe("Receipt ATL-ABC123 after 2 attempts");
  });

  it("extracts run links for traceable events", () => {
    expect(
      timelineEventRunId("COVERAGE_ASSESSED", { runId: "run-1" }),
    ).toBe("run-1");
    expect(timelineEventRunId("CLAIM_RECEIVED", { runId: "run-1" })).toBe(
      null,
    );
  });
});
