export const POLICY_MATCH_METHODS = [
  "POLICY_NUMBER",
  "NIF",
  "NAME_PLATE",
  "ADVISOR",
] as const;

export type PolicyMatchMethod = (typeof POLICY_MATCH_METHODS)[number];

export const POLICY_MATCH_METHOD_LABELS = {
  POLICY_NUMBER: "Policy number",
  NIF: "NIF",
  NAME_PLATE: "Name + plate",
  ADVISOR: "Advisor",
} satisfies Record<PolicyMatchMethod, string>;

export function policyMatchMethodLabel(method: PolicyMatchMethod): string {
  return POLICY_MATCH_METHOD_LABELS[method];
}

export const POLICY_MATCH_DETAILS = [
  "POLICY_NUMBER_MISMATCH",
  "NIF_MISMATCH",
  "NAME_PLATE_MISMATCH",
  "AMBIGUOUS",
  "NO_KEYS",
  "NO_CANDIDATES",
] as const;

export type PolicyMatchDetail = (typeof POLICY_MATCH_DETAILS)[number];

export const POLICY_MATCH_DETAIL_LABELS = {
  POLICY_NUMBER_MISMATCH: "The policy number is not in the policy book.",
  NIF_MISMATCH: "The NIF is not linked to a policy.",
  NAME_PLATE_MISMATCH: "No policy matches the insured name and plate.",
  AMBIGUOUS: "More than one policy matches these keys.",
  NO_KEYS: "The claim has no policy number, NIF, name or plate to match.",
  NO_CANDIDATES: "The policy book is empty.",
} satisfies Record<PolicyMatchDetail, string>;

export function policyMatchDetailLabel(detail: PolicyMatchDetail): string {
  return POLICY_MATCH_DETAIL_LABELS[detail];
}

export const UNMATCHED_POLICY_REASON = "UNMATCHED_POLICY";

export type PolicyMatchKeys = {
  policyNumber: string | null;
  nif: string | null;
  insuredName: string | null;
  plate: string | null;
};

export type PolicyCandidate = {
  policyId: string;
  clientId: string;
  policyNumber: string;
  plate: string;
  clientName: string;
  clientNif: string | null;
};

export type PolicyMatchResult =
  | {
      status: "MATCHED";
      method: PolicyMatchMethod;
      candidate: PolicyCandidate;
    }
  | {
      status: "UNMATCHED";
      reason: typeof UNMATCHED_POLICY_REASON;
      detail: PolicyMatchDetail;
    };

export function normalizePolicyNumber(value: string): string {
  return value.replace(/\s+/g, "").trim().toUpperCase();
}

export function normalizePolicyNif(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  const digits = value.replace(/\D/g, "");

  return digits.length === 0 ? null : digits;
}

export function normalizePolicyPlate(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  const normalized = value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

  return normalized.length === 0 ? null : normalized;
}

export function normalizePolicyName(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  return normalized.length === 0 ? null : normalized;
}

function unmatched(detail: PolicyMatchDetail): PolicyMatchResult {
  return {
    status: "UNMATCHED",
    reason: UNMATCHED_POLICY_REASON,
    detail,
  };
}

function singleMatch(
  candidates: PolicyCandidate[],
  method: PolicyMatchMethod,
): PolicyMatchResult | null {
  if (candidates.length === 1) {
    return { status: "MATCHED", method, candidate: candidates[0] };
  }

  return null;
}

export function choosePolicyMatch(input: {
  keys: PolicyMatchKeys;
  candidates: readonly PolicyCandidate[];
}): PolicyMatchResult {
  const policyNumber =
    input.keys.policyNumber === null
      ? null
      : normalizePolicyNumber(input.keys.policyNumber) || null;
  const nif = normalizePolicyNif(input.keys.nif);
  const plate = normalizePolicyPlate(input.keys.plate);
  const name = normalizePolicyName(input.keys.insuredName);

  if (
    policyNumber === null &&
    nif === null &&
    (name === null || plate === null)
  ) {
    return unmatched("NO_KEYS");
  }

  if (input.candidates.length === 0) {
    return unmatched("NO_CANDIDATES");
  }

  if (policyNumber !== null) {
    const hits = input.candidates.filter(
      (candidate) =>
        normalizePolicyNumber(candidate.policyNumber) === policyNumber,
    );
    const matched = singleMatch(hits, "POLICY_NUMBER");

    if (matched !== null) {
      return matched;
    }

    return unmatched(
      hits.length === 0 ? "POLICY_NUMBER_MISMATCH" : "AMBIGUOUS",
    );
  }

  if (nif !== null) {
    const hits = input.candidates.filter(
      (candidate) => normalizePolicyNif(candidate.clientNif) === nif,
    );
    const matched = singleMatch(hits, "NIF");

    if (matched !== null) {
      return matched;
    }

    if (hits.length === 0) {
      return unmatched("NIF_MISMATCH");
    }

    if (plate !== null) {
      const narrowed = singleMatch(
        hits.filter(
          (candidate) => normalizePolicyPlate(candidate.plate) === plate,
        ),
        "NIF",
      );

      if (narrowed !== null) {
        return narrowed;
      }
    }

    return unmatched("AMBIGUOUS");
  }

  const hits = input.candidates.filter(
    (candidate) =>
      normalizePolicyPlate(candidate.plate) === plate &&
      normalizePolicyName(candidate.clientName) === name,
  );
  const matched = singleMatch(hits, "NAME_PLATE");

  if (matched !== null) {
    return matched;
  }

  return unmatched(hits.length === 0 ? "NAME_PLATE_MISMATCH" : "AMBIGUOUS");
}
