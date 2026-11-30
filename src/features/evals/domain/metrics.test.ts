import { describe, expect, it } from "vitest";

import { EVAL_CASES } from "./dataset";
import type { EvalCaseOutcome } from "./eval";
import { aggregateEvalMetrics, type EvalScoredCase } from "./metrics";
import { errorCaseOutcome } from "./scoring";

function expectedFor(key: string) {
  const spec = EVAL_CASES.find((candidate) => candidate.key === key);

  if (spec === undefined) {
    throw new Error(`Missing eval case ${key}`);
  }

  return spec.expected;
}

const passedOutcome: EvalCaseOutcome = {
  status: "PASSED",
  assertions: [
    {
      key: "escalation:reason",
      kind: "ESCALATION",
      expected: "none",
      actual: "none",
      passed: true,
      detail: null,
    },
  ],
  failureReasons: [],
  metrics: {
    fieldAccuracy: 1,
    fieldCorrect: 9,
    fieldScored: 9,
    checklistPrecision: 1,
    checklistRecall: 1,
    checklistF1: 1,
    checklistTruePositives: 0,
    checklistFalsePositives: 0,
    checklistFalseNegatives: 0,
    latencyMs: 100,
    costUsdMicros: 100,
    inputTokens: 10,
    outputTokens: 5,
  },
};

describe("eval metrics", () => {
  it("aggregates a pass and an error without dividing by zero", () => {
    const scored: EvalScoredCase[] = [
      { expected: expectedFor("clean-01"), outcome: passedOutcome },
      {
        expected: expectedFor("broken-01"),
        outcome: errorCaseOutcome("boom", 50),
      },
    ];
    const metrics = aggregateEvalMetrics(scored, 2);

    expect(metrics.passRate).toBe(0.5);
    expect(metrics.passedCount).toBe(1);
    expect(metrics.failedCount).toBe(1);
    expect(metrics.fieldCorrect).toBe(9);
    expect(metrics.fieldScored).toBe(18);
    expect(metrics.fieldAccuracy).toBe(0.5);
    expect(metrics.checklistEvaluatedCases).toBe(1);
    expect(metrics.checklistF1).toBe(1);
    expect(metrics.escalationPrecision).toBe(1);
    expect(metrics.escalationRecall).toBe(1);
    expect(metrics.avgLatencyMs).toBe(75);
    expect(metrics.avgCostUsdMicros).toBe(50);
    expect(metrics.avgInputTokens).toBe(5);
    expect(metrics.avgOutputTokens).toBe(2.5);
  });

  it("counts a missed escalation as a recall failure", () => {
    const metrics = aggregateEvalMetrics(
      [
        {
          expected: expectedFor("injury-01"),
          outcome: errorCaseOutcome("boom", 10),
        },
      ],
      1,
    );

    expect(metrics.escalationRecall).toBe(0);
    expect(metrics.escalationPrecision).toBe(0);
    expect(metrics.escalationReasonAccuracy).toBe(0);
  });

  it("counts a missed missing-document item as a checklist failure", () => {
    const metrics = aggregateEvalMetrics(
      [
        {
          expected: expectedFor("missing-01"),
          outcome: errorCaseOutcome("boom", 10),
        },
      ],
      1,
    );

    expect(metrics.checklistEvaluatedCases).toBe(1);
    expect(metrics.checklistRecall).toBe(0);
    expect(metrics.checklistF1).toBe(0);
  });
});
