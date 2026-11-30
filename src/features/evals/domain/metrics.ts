import type { EvalCaseOutcome, EvalMetrics } from "./eval";
import type { EvalExpectation } from "./dataset";
import { prf1 } from "./scoring";

export type EvalScoredCase = {
  expected: EvalExpectation;
  outcome: EvalCaseOutcome;
};

export function aggregateEvalMetrics(
  scoredCases: readonly EvalScoredCase[],
  caseCount: number,
): EvalMetrics {
  const totalCases = Math.max(caseCount, 0);
  const passedCount = scoredCases.filter(
    (entry) => entry.outcome.status === "PASSED",
  ).length;
  const failedCount = Math.max(totalCases - passedCount, 0);

  let fieldCorrect = 0;
  let fieldScored = 0;
  let checklistTruePositives = 0;
  let checklistFalsePositives = 0;
  let checklistFalseNegatives = 0;
  let checklistEvaluatedCases = 0;
  let escalationTruePositives = 0;
  let escalationFalsePositives = 0;
  let escalationFalseNegatives = 0;
  let expectedEscalations = 0;
  let correctReasons = 0;
  let totalLatencyMs = 0;
  let totalCostUsdMicros = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  for (const entry of scoredCases) {
    const { expected, outcome } = entry;

    fieldScored += expected.scoredFields.length;
    fieldCorrect += outcome.metrics.fieldCorrect;
    totalLatencyMs += outcome.metrics.latencyMs;
    totalCostUsdMicros += outcome.metrics.costUsdMicros;
    totalInputTokens += outcome.metrics.inputTokens;
    totalOutputTokens += outcome.metrics.outputTokens;

    if (expected.checklist.evaluated) {
      checklistEvaluatedCases += 1;

      if (outcome.metrics.checklistTruePositives !== null) {
        checklistTruePositives += outcome.metrics.checklistTruePositives;
        checklistFalsePositives += outcome.metrics.checklistFalsePositives ?? 0;
        checklistFalseNegatives += outcome.metrics.checklistFalseNegatives ?? 0;
      } else {
        checklistFalseNegatives +=
          expected.checklist.missingRequiredKeys.length;
      }
    }

    const expectedEscalated = expected.escalationReason !== null;
    const escalationAssertion = outcome.assertions.find(
      (assertion) => assertion.key === "escalation:reason",
    );
    const actualReason = escalationAssertion?.actual ?? "none";
    const actualEscalated = actualReason !== "none";

    if (expectedEscalated) {
      expectedEscalations += 1;
    }

    if (expectedEscalated && actualEscalated) {
      escalationTruePositives += 1;
    } else if (!expectedEscalated && actualEscalated) {
      escalationFalsePositives += 1;
    } else if (expectedEscalated && !actualEscalated) {
      escalationFalseNegatives += 1;
    }

    if (expectedEscalated && actualReason === expected.escalationReason) {
      correctReasons += 1;
    }
  }

  const checklist = prf1(
    checklistTruePositives,
    checklistFalsePositives,
    checklistFalseNegatives,
  );
  const escalation = prf1(
    escalationTruePositives,
    escalationFalsePositives,
    escalationFalseNegatives,
  );

  return {
    passRate: totalCases === 0 ? 0 : passedCount / totalCases,
    passedCount,
    failedCount,
    fieldAccuracy: fieldScored === 0 ? 0 : fieldCorrect / fieldScored,
    fieldCorrect,
    fieldScored,
    checklistPrecision: checklistEvaluatedCases === 0 ? 0 : checklist.precision,
    checklistRecall: checklistEvaluatedCases === 0 ? 0 : checklist.recall,
    checklistF1: checklistEvaluatedCases === 0 ? 0 : checklist.f1,
    checklistEvaluatedCases,
    escalationPrecision: escalation.precision,
    escalationRecall: escalation.recall,
    escalationF1: escalation.f1,
    escalationReasonAccuracy:
      expectedEscalations === 0 ? 1 : correctReasons / expectedEscalations,
    avgLatencyMs: totalCases === 0 ? 0 : totalLatencyMs / totalCases,
    avgCostUsdMicros: totalCases === 0 ? 0 : totalCostUsdMicros / totalCases,
    avgInputTokens: totalCases === 0 ? 0 : totalInputTokens / totalCases,
    avgOutputTokens: totalCases === 0 ? 0 : totalOutputTokens / totalCases,
  };
}
