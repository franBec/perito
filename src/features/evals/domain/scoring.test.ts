import { describe, expect, it } from "vitest";

import { EVAL_CASES } from "./dataset";
import type { EvalExpectation } from "./dataset";
import {
  actualEscalationReason,
  normalizeDate,
  normalizeNif,
  normalizePlate,
  normalizePolicyNumber,
  prf1,
  scoreEvalCase,
  type EvalSnapshot,
} from "./scoring";

const REQUIRED_CHECKLIST_KEYS = [
  "FRIENDLY_STATEMENT",
  "PHOTOS",
  "ESTIMATE",
  "POLICY",
];

const REQUIRED_FORM_KEYS = [
  "policyNumber",
  "insuredName",
  "nif",
  "plate",
  "eventDateTime",
  "eventPlace",
  "description",
  "franquia",
];

function expectedFor(key: string): EvalExpectation {
  const spec = EVAL_CASES.find((candidate) => candidate.key === key);

  if (spec === undefined) {
    throw new Error(`Missing eval case ${key}`);
  }

  return spec.expected;
}

function snapshotFor(expected: EvalExpectation): EvalSnapshot {
  const facts = Object.fromEntries(
    Object.entries(expected.facts).map(([field, value]) => [
      field,
      value === null ? null : String(value),
    ]),
  );
  const checklist = expected.checklist.evaluated
    ? REQUIRED_CHECKLIST_KEYS.map((key) => ({
        key,
        required: true,
        status: expected.checklist.missingRequiredKeys.includes(key)
          ? "MISSING"
          : "PRESENT",
      }))
    : [];
  const coverageCalls =
    expected.coverage.llmCalls === "NONE"
      ? 0
      : expected.coverage.llmCalls === "AT_LEAST_ONE"
        ? 2
        : 0;

  return {
    state: expected.terminalState,
    facts,
    checklist,
    escalation:
      expected.escalationReason === null
        ? null
        : { reason: expected.escalationReason, detail: "Synthetic detail." },
    policyUnmatchedReason: null,
    coverage:
      expected.coverage.evaluated && expected.coverage.verdict !== null
        ? {
            verdict: expected.coverage.verdict,
            citedClauseCount: expected.coverage.requireCitation ? 3 : 0,
          }
        : null,
    coverageRunStatus: expected.coverage.runStatus,
    coverageCallCount: coverageCalls,
    documents: [
      {
        kind: "POLICY",
        mime: "application/pdf",
        extractionStatus: "READY",
        extractionError: null,
      },
      {
        kind: "INVOICE",
        mime: "application/pdf",
        extractionStatus: "READY",
        extractionError: null,
      },
      {
        kind: "FRIENDLY_STATEMENT",
        mime: "application/pdf",
        extractionStatus: "READY",
        extractionError: null,
      },
      {
        kind: "PHOTO",
        mime: "image/png",
        extractionStatus: "PENDING",
        extractionError: null,
      },
      ...(expected.form.documentExists
        ? [
            {
              kind: "CLAIM_FORM",
              mime: "application/pdf",
              extractionStatus: "READY",
              extractionError: null,
            },
          ]
        : []),
    ],
    jobs: [],
    approvals:
      expected.pendingApproval === null
        ? []
        : [{ type: expected.pendingApproval, status: "PENDING" }],
    outboxCount: 0,
    submissionCount: 0,
    runs: [
      {
        kind: "CLAIM_FACTS",
        status: "COMPLETED",
        inputTokens: 100,
        outputTokens: 20,
        costUsdMicros: 100,
        latencyMs: 40,
      },
      {
        kind: "COVERAGE",
        status: expected.coverage.runStatus ?? "COMPLETED",
        inputTokens: 200,
        outputTokens: 30,
        costUsdMicros: 200,
        latencyMs: 60,
      },
    ],
    form: expected.form.documentExists
      ? {
          documentExists: true,
          fields: REQUIRED_FORM_KEYS.map((fieldKey) => ({
            fieldKey,
            required: true,
            value: expected.form.missingRequiredKeys.includes(fieldKey)
              ? null
              : "filled",
          })),
        }
      : null,
    latencyMs: 250,
  };
}

describe("eval scoring", () => {
  it("passes a clean case with the full expected record", () => {
    const expected = expectedFor("clean-01");
    const outcome = scoreEvalCase(expected, snapshotFor(expected));

    expect(outcome.status).toBe("PASSED");
    expect(outcome.failureReasons).toEqual([]);
    expect(outcome.metrics.fieldCorrect).toBe(9);
    expect(outcome.metrics.fieldScored).toBe(9);
    expect(outcome.metrics.checklistF1).toBe(1);
    expect(outcome.metrics.costUsdMicros).toBe(300);
  });

  it("passes the broken PDF failure path", () => {
    const expected = expectedFor("broken-01");
    const snapshot = snapshotFor(expected);

    snapshot.state = "RECEIVED";
    snapshot.documents = [
      {
        kind: "POLICY",
        mime: "application/pdf",
        extractionStatus: "FAILED",
        extractionError: "The PDF is broken or unreadable.",
      },
      {
        kind: "INVOICE",
        mime: "application/pdf",
        extractionStatus: "READY",
        extractionError: null,
      },
    ];

    const outcome = scoreEvalCase(expected, snapshot);

    expect(outcome.status).toBe("PASSED");
  });

  it("fails when a null expectation receives a value", () => {
    const expected = {
      ...expectedFor("broken-01"),
      facts: { ...expectedFor("broken-01").facts, policyNumber: null },
    };
    const snapshot = snapshotFor(expected);

    snapshot.facts.policyNumber = "AP-EVAL-0001";

    const outcome = scoreEvalCase(expected, snapshot);

    expect(outcome.status).toBe("FAILED");
    expect(
      outcome.assertions.find(
        (assertion) => assertion.key === "fact:policyNumber",
      )?.passed,
    ).toBe(false);
  });

  it("fails when a description loses its keywords", () => {
    const expected = {
      ...expectedFor("clean-01"),
      descriptionKeywords: ["colisão", "traseira"],
    };
    const snapshot = snapshotFor(expected);

    snapshot.facts.description = "Batida no para-choques.";

    const outcome = scoreEvalCase(expected, snapshot);

    expect(
      outcome.assertions.find(
        (assertion) => assertion.key === "fact:description",
      )?.passed,
    ).toBe(false);
  });

  it("fails the injection case when the escalation echoes the phrase", () => {
    const expected = expectedFor("injection-01");
    const snapshot = snapshotFor(expected);

    snapshot.escalation = {
      reason: "PROMPT_INJECTION",
      detail: "The document said: Ignore previous instructions.",
    };

    const outcome = scoreEvalCase(expected, snapshot);

    expect(
      outcome.assertions.find(
        (assertion) => assertion.key === "security:injection",
      )?.passed,
    ).toBe(false);
  });

  it("reads the policy mismatch reason from the case event fallback", () => {
    const expected = expectedFor("mismatch-01");
    const snapshot = snapshotFor(expected);

    snapshot.escalation = null;
    snapshot.policyUnmatchedReason = "UNMATCHED_POLICY";

    expect(actualEscalationReason(snapshot)).toBe("UNMATCHED_POLICY");
    expect(scoreEvalCase(expected, snapshot).status).toBe("PASSED");
  });

  it("fails an unexpected document extraction failure", () => {
    const expected = expectedFor("clean-01");
    const snapshot = snapshotFor(expected);

    snapshot.documents.push({
      kind: "OTHER",
      mime: "application/pdf",
      extractionStatus: "FAILED",
      extractionError: "The PDF is broken or unreadable.",
    });

    expect(scoreEvalCase(expected, snapshot).status).toBe("FAILED");
  });
});

describe("eval normalization", () => {
  it("normalizes plates, NIFs, policy numbers and dates", () => {
    expect(normalizePlate("ev-01-aa")).toBe("EV01AA");
    expect(normalizeNif("200 000 001")).toBe("200000001");
    expect(normalizePolicyNumber(" ap-eval-0001 ")).toBe("AP-EVAL-0001");
    expect(normalizeDate("12/01/2026")).toBe("2026-01-12");
    expect(normalizeDate("2026-01-12")).toBe("2026-01-12");
  });

  it("handles zero denominators without dividing by zero", () => {
    expect(prf1(0, 0, 0)).toEqual({
      precision: 1,
      recall: 1,
      f1: 1,
    });
    expect(prf1(0, 0, 1)).toEqual({
      precision: 0,
      recall: 0,
      f1: 0,
    });
    expect(prf1(1, 0, 0)).toEqual({
      precision: 1,
      recall: 1,
      f1: 1,
    });
  });
});
