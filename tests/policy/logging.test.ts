import { describe, expect, it } from "vitest";

import { sourceFiles, textOf } from "./files";

const LOGGER_ALLOWLIST = new Set(["src/lib/logger.ts"]);

describe("logging", () => {
  it("keeps console behind the logger", () => {
    const offenders = sourceFiles().filter(
      (file) => !LOGGER_ALLOWLIST.has(file) && /\bconsole\./.test(textOf(file)),
    );

    expect(offenders).toEqual([]);
  });
});
