import { describe, expect, it } from "vitest";

import {
  choosePolicyMatch,
  type PolicyCandidate,
  type PolicyMatchKeys,
} from "./policy-match";

const MARTA: PolicyCandidate = {
  policyId: "policy-1",
  clientId: "client-1",
  policyNumber: "AP-2024-88421",
  plate: "AA-12-BB",
  clientName: "Marta Silva",
  clientNif: "999999990",
};

const OTHER: PolicyCandidate = {
  policyId: "policy-2",
  clientId: "client-2",
  policyNumber: "AP-2024-11111",
  plate: "BB-34-CC",
  clientName: "Rui Costa",
  clientNif: "888888880",
};

function keys(overrides: Partial<PolicyMatchKeys> = {}): PolicyMatchKeys {
  return {
    policyNumber: null,
    nif: null,
    insuredName: null,
    plate: null,
    ...overrides,
  };
}

describe("policy match precedence", () => {
  it("matches an exact policy number regardless of case and spaces", () => {
    const result = choosePolicyMatch({
      keys: keys({ policyNumber: " ap-2024-88421 " }),
      candidates: [MARTA, OTHER],
    });

    expect(result).toEqual({
      status: "MATCHED",
      method: "POLICY_NUMBER",
      candidate: MARTA,
    });
  });

  it("does not fall back when a present policy number is wrong", () => {
    const result = choosePolicyMatch({
      keys: keys({
        policyNumber: "AP-2024-99999",
        insuredName: "Marta Silva",
        plate: "AA-12-BB",
      }),
      candidates: [MARTA, OTHER],
    });

    expect(result).toEqual({
      status: "UNMATCHED",
      reason: "UNMATCHED_POLICY",
      detail: "POLICY_NUMBER_MISMATCH",
    });
  });

  it("escalates an ambiguous policy number", () => {
    const duplicate: PolicyCandidate = {
      ...OTHER,
      policyNumber: "AP-2024-88421",
    };

    const result = choosePolicyMatch({
      keys: keys({ policyNumber: "AP-2024-88421" }),
      candidates: [MARTA, duplicate],
    });

    expect(result.status).toBe("UNMATCHED");

    if (result.status === "UNMATCHED") {
      expect(result.detail).toBe("AMBIGUOUS");
    }
  });

  it("matches by NIF when the policy number is absent", () => {
    const result = choosePolicyMatch({
      keys: keys({ nif: "999 999 990" }),
      candidates: [MARTA, OTHER],
    });

    expect(result).toEqual({
      status: "MATCHED",
      method: "NIF",
      candidate: MARTA,
    });
  });

  it("does not fall back when a present NIF is unknown", () => {
    const result = choosePolicyMatch({
      keys: keys({
        nif: "123456789",
        insuredName: "Marta Silva",
        plate: "AA-12-BB",
      }),
      candidates: [MARTA, OTHER],
    });

    expect(result).toEqual({
      status: "UNMATCHED",
      reason: "UNMATCHED_POLICY",
      detail: "NIF_MISMATCH",
    });
  });

  it("narrows an ambiguous NIF with the plate", () => {
    const sharedNif: PolicyCandidate = {
      ...OTHER,
      clientNif: "999999990",
    };

    const result = choosePolicyMatch({
      keys: keys({ nif: "999999990", plate: "AA 12 BB" }),
      candidates: [MARTA, sharedNif],
    });

    expect(result.status).toBe("MATCHED");

    if (result.status === "MATCHED") {
      expect(result.candidate.policyId).toBe("policy-1");
    }
  });

  it("matches name and plate with diacritics and separators", () => {
    const result = choosePolicyMatch({
      keys: keys({ insuredName: "MÁRTA SILVA", plate: "aa 12 bb" }),
      candidates: [MARTA, OTHER],
    });

    expect(result).toEqual({
      status: "MATCHED",
      method: "NAME_PLATE",
      candidate: MARTA,
    });
  });

  it("needs both the name and the plate", () => {
    const result = choosePolicyMatch({
      keys: keys({ insuredName: "Marta Silva" }),
      candidates: [MARTA, OTHER],
    });

    expect(result).toEqual({
      status: "UNMATCHED",
      reason: "UNMATCHED_POLICY",
      detail: "NO_KEYS",
    });
  });

  it("reports an empty policy book", () => {
    const result = choosePolicyMatch({
      keys: keys({ policyNumber: "AP-2024-88421" }),
      candidates: [],
    });

    expect(result).toEqual({
      status: "UNMATCHED",
      reason: "UNMATCHED_POLICY",
      detail: "NO_CANDIDATES",
    });
  });

  it("reports no keys when every fact is null", () => {
    const result = choosePolicyMatch({
      keys: keys(),
      candidates: [MARTA],
    });

    expect(result.status).toBe("UNMATCHED");

    if (result.status === "UNMATCHED") {
      expect(result.detail).toBe("NO_KEYS");
    }
  });
});
