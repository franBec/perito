import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { caseEventHash as mjsCaseEventHash } from "../../../../scripts/case-event-hash.mjs";
import { caseEventHash } from "./audit-chain";
import { demoSeedSchema, seedNow, splitSeedStatements } from "./demo-seed";

const definitionText = readFileSync("scripts/demo-seed.json", "utf8");
const demoClaimSql = readFileSync("scripts/demo-claim.sql", "utf8");
const demoHandoverSql = readFileSync("scripts/demo-handover.sql", "utf8");
const definition = demoSeedSchema.parse(JSON.parse(definitionText));

describe("demo seed definition", () => {
  it("keeps every id in the SQL files", () => {
    const sql = `${demoClaimSql}\n${demoHandoverSql}`;

    for (const event of definition.claims) {
      expect(sql).toContain(event.claimId);
    }

    for (const clientId of definition.clients) {
      expect(sql).toContain(clientId);
    }

    for (const policyId of definition.policies) {
      expect(sql).toContain(policyId);
    }
  });

  it("splits the SQL files into one statement per marker", () => {
    expect(splitSeedStatements(demoClaimSql)).toHaveLength(3);
    expect(splitSeedStatements(demoHandoverSql)).toHaveLength(8);
  });

  it("uses the fixed demo clock when it is set", () => {
    expect(seedNow("2026-11-30T09:00:00.000Z").toISOString()).toBe(
      "2026-11-30T09:00:00.000Z",
    );
  });

  it("matches the production seed hash implementation", () => {
    const input = {
      claimId: definition.claims[0].claimId,
      seq: 1,
      id: definition.claims[0].eventId,
      actor: "seed",
      type: "CLAIM_RECEIVED",
      payload: { state: "RECEIVED" },
      createdAt: "2026-11-30T09:00:00.000Z",
      prevHash: null,
    };

    expect(mjsCaseEventHash(input)).toBe(caseEventHash(input));
    expect(caseEventHash(input)).toHaveLength(64);
  });
});
