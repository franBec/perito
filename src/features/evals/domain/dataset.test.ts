import { describe, expect, it } from "vitest";

import { EVAL_CASES } from "./dataset";

describe("eval dataset", () => {
  it("has 18 unique cases in a stable order", () => {
    expect(EVAL_CASES).toHaveLength(18);
    expect(new Set(EVAL_CASES.map((spec) => spec.key)).size).toBe(18);
    expect(EVAL_CASES.map((spec) => spec.position)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
    ]);
  });

  it("covers the roadmap categories", () => {
    const counts = new Map<string, number>();

    for (const spec of EVAL_CASES) {
      counts.set(spec.category, (counts.get(spec.category) ?? 0) + 1);
    }

    expect(Object.fromEntries(counts)).toEqual({
      CLEAN: 6,
      MISSING_DOCUMENTS: 3,
      INJURY: 2,
      POLICY_MISMATCH: 2,
      EXCLUSION: 2,
      PROMPT_INJECTION: 1,
      UNSUPPORTED_CLAIM_TYPE: 1,
      BROKEN_PDF: 1,
    });
  });

  it("keeps every packet within the four-file limit", () => {
    for (const spec of EVAL_CASES) {
      expect(spec.packet.length).toBeGreaterThan(0);
      expect(spec.packet.length).toBeLessThanOrEqual(4);
    }
  });

  it("scores all nine fact fields on every case", () => {
    for (const spec of EVAL_CASES) {
      expect(spec.expected.scoredFields).toHaveLength(9);
    }
  });

  it("gives clean cases a complete packet and the form-filled outcome", () => {
    for (const spec of EVAL_CASES.filter(
      (candidate) => candidate.category === "CLEAN",
    )) {
      const templates = spec.packet.map((file) => file.template).sort();

      expect(templates).toEqual(["friendly", "invoice", "photo", "policy"]);
      expect(spec.expected.terminalState).toBe("FORM_FILLED");
      expect(spec.expected.checklist.missingRequiredKeys).toEqual([]);
      expect(spec.expected.coverage.verdict).toBe("COVERED");
      expect(spec.expected.form.documentExists).toBe(true);
    }
  });

  it("gives each missing-document case exactly one absent required item", () => {
    const expectedMissing = new Map([
      ["missing-01", "FRIENDLY_STATEMENT"],
      ["missing-02", "PHOTOS"],
      ["missing-03", "ESTIMATE"],
    ]);

    for (const spec of EVAL_CASES.filter(
      (candidate) => candidate.category === "MISSING_DOCUMENTS",
    )) {
      expect(spec.expected.terminalState).toBe("DOCS_PENDING");
      expect(spec.expected.checklist.missingRequiredKeys).toEqual([
        expectedMissing.get(spec.key),
      ]);
      expect(spec.expected.pendingApproval).toBe("EMAIL_SEND");
    }
  });

  it("prints an unknown policy number on mismatch cases", () => {
    for (const spec of EVAL_CASES.filter(
      (candidate) => candidate.category === "POLICY_MISMATCH",
    )) {
      expect(spec.printedPolicyNumber).not.toBe(spec.identity.policyNumber);
      expect(spec.expected.escalationReason).toBe("UNMATCHED_POLICY");
    }
  });

  it("flags the injection case without letting it reach coverage", () => {
    const spec = EVAL_CASES.find(
      (candidate) => candidate.category === "PROMPT_INJECTION",
    );

    expect(spec).toBeDefined();
    expect(spec?.expected.injection.flagged).toBe(true);
    expect(spec?.expected.escalationReason).toBe("PROMPT_INJECTION");
    expect(spec?.expected.coverage.evaluated).toBe(false);
    expect(spec?.expected.coverage.llmCalls).toBe("NONE");
  });

  it("keeps the broken PDF case at received with a failed document", () => {
    const spec = EVAL_CASES.find(
      (candidate) => candidate.category === "BROKEN_PDF",
    );

    expect(spec).toBeDefined();
    expect(spec?.packet.some((file) => file.template === "broken")).toBe(true);
    expect(spec?.expected.terminalState).toBe("RECEIVED");
    expect(spec?.expected.documentFailure).toBe("BROKEN");
    expect(spec?.expected.facts.policyNumber).toBeNull();
  });
});
