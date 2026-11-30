import { describe, expect, it } from "vitest";

import { sourceFiles, textOf } from "./files";

const ENV_ALLOWLIST = new Set(["src/lib/env.ts"]);

describe("environment access", () => {
  it("keeps process.env behind src/lib/env.ts", () => {
    const offenders = sourceFiles().filter(
      (file) =>
        !ENV_ALLOWLIST.has(file) && /\bprocess\.env\b/.test(textOf(file)),
    );

    expect(offenders).toEqual([]);
  });
});
