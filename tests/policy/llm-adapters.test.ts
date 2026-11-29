import { describe, expect, it } from "vitest";

import { sourceFiles, textOf } from "./files";

const AI_SDK_IMPORT =
  /(?:from\s+|import\()\s*["'](?:ai|@openrouter\/ai-sdk-provider)["']/;

describe("llm adapter boundary", () => {
  it("keeps AI SDK imports inside the OpenRouter adapter", () => {
    const offenders = sourceFiles("src/features/llm")
      .filter((file) => !file.startsWith("src/features/llm/adapters/openrouter/"))
      .filter((file) => AI_SDK_IMPORT.test(textOf(file)));

    expect(offenders).toEqual([]);
  });

  it("keeps the fixture adapter free of the claims feature", () => {
    const fixture = textOf(
      "src/features/llm/adapters/fixture/fixture-llm.ts",
    );

    expect(fixture).not.toContain("@/features/claims");
  });
});
