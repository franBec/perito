import { describe, expect, it } from "vitest";

import {
  CASE_EVENT_HASH_VERSION,
  canonicalCaseEventJson,
  caseEventHash,
  normalizeCaseEventPayload,
  verifyCaseEventChain,
  type CaseEventChainRow,
} from "./audit-chain";

const CREATED_AT = new Date("2026-01-01T10:00:00.000Z");

function buildRow(input: {
  id: string;
  seq: number;
  prevHash: string | null;
  payload?: Record<string, unknown>;
  actor?: string;
  type?: string;
  createdAt?: Date;
}): CaseEventChainRow {
  const createdAt = input.createdAt ?? CREATED_AT;
  const payload = input.payload ?? { value: input.seq };
  const actor = input.actor ?? "worker";
  const type = input.type ?? "TEST_EVENT";
  const hash = caseEventHash({
    claimId: "claim-1",
    seq: input.seq,
    id: input.id,
    actor,
    type,
    payload,
    createdAt: createdAt.toISOString(),
    prevHash: input.prevHash,
  });

  return {
    id: input.id,
    claimId: "claim-1",
    seq: input.seq,
    actor,
    type,
    payload,
    createdAt,
    prevHash: input.prevHash,
    hash,
    hashVersion: CASE_EVENT_HASH_VERSION,
  };
}

function buildChain(count: number): CaseEventChainRow[] {
  const rows: CaseEventChainRow[] = [];
  let prevHash: string | null = null;

  for (let index = 1; index <= count; index += 1) {
    const row = buildRow({
      id: `event-${index}`,
      seq: index,
      prevHash,
    });

    rows.push(row);
    prevHash = row.hash;
  }

  return rows;
}

function verify(rows: CaseEventChainRow[], headCount = rows.length) {
  const last = rows[rows.length - 1];

  return verifyCaseEventChain({
    rows,
    headHash: last?.hash ?? null,
    headCount,
  });
}

describe("canonical case event JSON", () => {
  it("sorts object keys recursively", () => {
    expect(canonicalCaseEventJson({ b: 1, a: [{ d: 4, c: 3 }] })).toBe(
      '{"a":[{"c":3,"d":4}],"b":1}',
    );
  });

  it("normalizes payloads through JSON", () => {
    const payload = normalizeCaseEventPayload({
      drop: undefined,
      keep: "value",
      date: new Date("2026-01-01T00:00:00.000Z"),
    });

    expect(payload).toEqual({
      keep: "value",
      date: "2026-01-01T00:00:00.000Z",
    });
  });
});

describe("case event hash", () => {
  it("is stable and key-order independent", () => {
    const base = {
      claimId: "claim-1",
      seq: 1,
      id: "event-1",
      actor: "worker",
      type: "TEST_EVENT",
      createdAt: CREATED_AT.toISOString(),
      prevHash: null,
    };

    expect(caseEventHash({ ...base, payload: { b: 2, a: 1 } })).toBe(
      caseEventHash({ ...base, payload: { a: 1, b: 2 } }),
    );
  });

  it("changes when a hashed field changes", () => {
    const base = {
      claimId: "claim-1",
      seq: 1,
      id: "event-1",
      actor: "worker",
      type: "TEST_EVENT",
      createdAt: CREATED_AT.toISOString(),
      prevHash: null,
      payload: { value: 1 },
    };

    expect(caseEventHash(base)).not.toBe(
      caseEventHash({ ...base, payload: { value: 2 } }),
    );
    expect(caseEventHash(base)).not.toBe(
      caseEventHash({ ...base, actor: "advisor@example.pt" }),
    );
  });
});

describe("case event chain verification", () => {
  it("verifies a valid chain", () => {
    const result = verify(buildChain(3));

    expect(result.status).toBe("VERIFIED");
    expect(result.checked).toBe(3);
    expect(result.legacy).toBe(0);
    expect(result.rows.every((row) => row.status === "HASHED")).toBe(true);
  });

  it("treats an empty chain as verified", () => {
    const result = verifyCaseEventChain({
      rows: [],
      headHash: null,
      headCount: 0,
    });

    expect(result.status).toBe("VERIFIED");
    expect(result.checked).toBe(0);
  });

  it("fails when a payload is tampered", () => {
    const rows = buildChain(3);
    rows[1] = { ...rows[1], payload: { value: 99 } };

    const result = verify(rows);

    expect(result.status).toBe("BROKEN");
    expect(result.firstBrokenSeq).toBe(2);
    expect(result.detail).toBe("Event hash does not match.");
  });

  it("fails when a hash is tampered", () => {
    const rows = buildChain(3);
    rows[2] = { ...rows[2], hash: "0".repeat(64) };

    const result = verify(rows);

    expect(result.status).toBe("BROKEN");
    expect(result.firstBrokenSeq).toBe(3);
  });

  it("fails when the previous hash is broken", () => {
    const rows = buildChain(3);
    rows[2] = { ...rows[2], prevHash: "0".repeat(64) };

    const result = verify(rows);

    expect(result.status).toBe("BROKEN");
    expect(result.firstBrokenSeq).toBe(3);
  });

  it("fails on an unknown hash version", () => {
    const rows = buildChain(1);
    rows[0] = { ...rows[0], hashVersion: "sha256/v2" };

    const result = verify(rows);

    expect(result.status).toBe("BROKEN");
    expect(result.detail).toBe("Unknown hash version.");
  });

  it("fails on duplicate sequences", () => {
    const rows = buildChain(2);
    rows[1] = { ...rows[1], seq: 1 };

    const result = verify(rows, 2);

    expect(result.status).toBe("BROKEN");
    expect(result.firstBrokenSeq).toBe(1);
  });

  it("fails when the head count does not match", () => {
    const result = verify(buildChain(2), 3);

    expect(result.status).toBe("BROKEN");
    expect(result.detail).toContain("Event count mismatch");
  });

  it("fails when the head hash does not match", () => {
    const rows = buildChain(2);

    const result = verifyCaseEventChain({
      rows,
      headHash: "0".repeat(64),
      headCount: rows.length,
    });

    expect(result.status).toBe("BROKEN");
    expect(result.detail).toBe(
      "Claim audit head hash does not match the last event.",
    );
  });

  it("verifies a hashed suffix after a legacy prefix", () => {
    const legacy = {
      id: "legacy-1",
      claimId: "claim-1",
      seq: 1,
      actor: "worker",
      type: "TEST_EVENT",
      payload: {},
      createdAt: CREATED_AT,
      prevHash: null,
      hash: null,
      hashVersion: null,
    } satisfies CaseEventChainRow;
    const hashed = buildRow({
      id: "event-2",
      seq: 2,
      prevHash: null,
    });

    const result = verify([legacy, hashed]);

    expect(result.status).toBe("VERIFIED_WITH_LEGACY_PREFIX");
    expect(result.checked).toBe(1);
    expect(result.legacy).toBe(1);
  });

  it("reports a legacy-only chain", () => {
    const legacy = buildChain(1).map((row) => ({
      ...row,
      hash: null,
      prevHash: null,
      hashVersion: null,
    }));

    const result = verifyCaseEventChain({
      rows: legacy,
      headHash: null,
      headCount: 1,
    });

    expect(result.status).toBe("LEGACY");
    expect(result.checked).toBe(0);
    expect(result.legacy).toBe(1);
  });
});
