import { createHash } from "node:crypto";

export const CASE_EVENT_HASH_VERSION = "sha256/v1";

export type CaseEventHashInput = {
  claimId: string;
  seq: number;
  id: string;
  actor: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  prevHash: string | null;
  hashVersion?: string;
};

export type CaseEventChainRow = {
  id: string;
  claimId: string;
  seq: number;
  actor: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: Date;
  prevHash: string | null;
  hash: string | null;
  hashVersion: string | null;
};

export type CaseEventChainStatus =
  | "VERIFIED"
  | "VERIFIED_WITH_LEGACY_PREFIX"
  | "LEGACY"
  | "BROKEN";

export type CaseEventChainRowStatus = "HASHED" | "LEGACY" | "BROKEN";

export type CaseEventChainRowResult = {
  id: string;
  seq: number;
  status: CaseEventChainRowStatus;
  detail: string | null;
};

export type CaseEventChainVerification = {
  status: CaseEventChainStatus;
  checked: number;
  legacy: number;
  firstBrokenSeq: number | null;
  detail: string | null;
  rows: CaseEventChainRowResult[];
};

function canonicalize(value: unknown): unknown {
  if (value === null) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (
    typeof value === "string" ||
    typeof value === "boolean" ||
    typeof value === "number"
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => canonicalize(entry));
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};

    for (const key of Object.keys(record).sort()) {
      const entry = record[key];

      if (entry !== undefined) {
        sorted[key] = canonicalize(entry);
      }
    }

    return sorted;
  }

  throw new Error("Case event payload contains a non-JSON value.");
}

export function canonicalCaseEventJson(value: unknown): string {
  const serialized = JSON.stringify(canonicalize(value));

  if (serialized === undefined) {
    throw new Error("Case event payload is not JSON-serializable.");
  }

  return serialized;
}

export function normalizeCaseEventPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const serialized = JSON.stringify(payload);

  if (serialized === undefined) {
    throw new Error("Case event payload is not JSON-serializable.");
  }

  return JSON.parse(serialized) as Record<string, unknown>;
}

export function caseEventHash(input: CaseEventHashInput): string {
  const hashVersion = input.hashVersion ?? CASE_EVENT_HASH_VERSION;

  return createHash("sha256")
    .update(
      canonicalCaseEventJson({
        v: hashVersion,
        claimId: input.claimId,
        seq: input.seq,
        id: input.id,
        actor: input.actor,
        type: input.type,
        payload: input.payload,
        createdAt: input.createdAt,
        prevHash: input.prevHash,
      }),
      "utf8",
    )
    .digest("hex");
}

export function verifyCaseEventChain(
  input: {
    rows: CaseEventChainRow[];
    headHash: string | null;
    headCount: number;
  },
): CaseEventChainVerification {
  const rows = [...input.rows].sort((left, right) => left.seq - right.seq);
  const results: CaseEventChainRowResult[] = [];

  let expectedPrev: string | null = null;
  let seenHashed = false;
  let checked = 0;
  let legacy = 0;
  let broken: { seq: number | null; detail: string } | null = null;

  const markBroken = (
    current: { seq: number | null; detail: string } | null,
    seq: number | null,
    detail: string,
  ): { seq: number | null; detail: string } => current ?? { seq, detail };

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];

    if (index > 0 && rows[index - 1].seq === row.seq) {
      broken = markBroken(broken, row.seq, "Duplicate event sequence.");
    }

    if (broken !== null) {
      results.push({
        id: row.id,
        seq: row.seq,
        status: "BROKEN",
        detail: "Chain is already broken.",
      });
      continue;
    }

    if (row.hash === null) {
      if (seenHashed) {
        broken = markBroken(
          broken,
          row.seq,
          "A legacy event appears after a hashed event.",
        );
      } else {
        legacy += 1;
        expectedPrev = null;
        results.push({
          id: row.id,
          seq: row.seq,
          status: "LEGACY",
          detail: "Predates the hash chain.",
        });
        continue;
      }
    }

    if (broken !== null) {
      results.push({
        id: row.id,
        seq: row.seq,
        status: "BROKEN",
        detail: "Chain is already broken.",
      });
      continue;
    }

    seenHashed = true;

    if (row.hashVersion !== CASE_EVENT_HASH_VERSION) {
      broken = markBroken(broken, row.seq, "Unknown hash version.");
    } else if (row.prevHash !== expectedPrev) {
      broken = markBroken(broken, row.seq, "Previous hash does not match.");
    } else {
      const expected = caseEventHash({
        claimId: row.claimId,
        seq: row.seq,
        id: row.id,
        actor: row.actor,
        type: row.type,
        payload: row.payload,
        createdAt: row.createdAt.toISOString(),
        prevHash: row.prevHash,
        hashVersion: row.hashVersion,
      });

      if (expected !== row.hash) {
        broken = markBroken(broken, row.seq, "Event hash does not match.");
      }
    }

    if (broken !== null) {
      results.push({
        id: row.id,
        seq: row.seq,
        status: "BROKEN",
        detail: broken.detail,
      });
      continue;
    }

    expectedPrev = row.hash;
    checked += 1;
    results.push({
      id: row.id,
      seq: row.seq,
      status: "HASHED",
      detail: null,
    });
  }

  if (broken === null && input.headCount !== rows.length) {
    broken = markBroken(
      broken,
      null,
      `Event count mismatch: claim head says ${input.headCount}, found ${rows.length}.`,
    );
  }

  if (broken === null && input.headHash === null && checked > 0) {
    broken = markBroken(broken, null, "Claim audit head hash is missing.");
  }

  if (
    broken === null &&
    input.headHash !== null &&
    input.headHash !== expectedPrev
  ) {
    broken = markBroken(
      broken,
      null,
      "Claim audit head hash does not match the last event.",
    );
  }

  if (broken !== null) {
    return {
      status: "BROKEN",
      checked,
      legacy,
      firstBrokenSeq: broken.seq,
      detail: broken.detail,
      rows: results,
    };
  }

  if (checked === 0 && legacy > 0) {
    return {
      status: "LEGACY",
      checked,
      legacy,
      firstBrokenSeq: null,
      detail: "All events predate the hash chain.",
      rows: results,
    };
  }

  if (legacy > 0) {
    return {
      status: "VERIFIED_WITH_LEGACY_PREFIX",
      checked,
      legacy,
      firstBrokenSeq: null,
      detail: "The hashed suffix is valid; earlier events predate the chain.",
      rows: results,
    };
  }

  return {
    status: "VERIFIED",
    checked,
    legacy,
    firstBrokenSeq: null,
    detail: null,
    rows: results,
  };
}
