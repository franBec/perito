import { describe, expect, it } from "vitest";

import { sourceFiles, textOf } from "./files";

const PERSISTENCE = "src/features/claims/adapters/persistence";
const HELPER = `${PERSISTENCE}/case-event-log.ts`;

describe("case event append boundary", () => {
  it("routes every case event insert through the hash-chain helper", () => {
    const offenders = sourceFiles(PERSISTENCE)
      .filter((file) => file !== HELPER)
      .filter((file) => textOf(file).includes("insert(caseEvents)"));

    expect(offenders).toEqual([]);
  });

  it("keeps the helper inside the persistence layer", () => {
    const callers = sourceFiles("src/features/claims/adapters/persistence")
      .filter((file) => file !== HELPER)
      .filter((file) => textOf(file).includes("appendCaseEvents"));

    expect(callers.length).toBeGreaterThan(0);
  });
});
