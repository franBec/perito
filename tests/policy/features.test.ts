import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { textOf } from "./files";

const FEATURES_ROOT = "src/features";

function featureDirectories(): string[] {
  if (!existsSync(FEATURES_ROOT)) {
    return [];
  }

  return readdirSync(FEATURES_ROOT)
    .map((name) => join(FEATURES_ROOT, name))
    .filter((path) => statSync(path).isDirectory());
}

describe("feature public API", () => {
  it("keeps adapters and persistence out of feature indexes", () => {
    const offenders = featureDirectories().filter((dir) => {
      const index = join(dir, "index.ts");

      if (!existsSync(index)) {
        return true;
      }

      const text = textOf(index);

      return (
        text.includes("/adapters/") ||
        text.includes("@/db") ||
        text.includes("drizzle-orm")
      );
    });

    expect(offenders).toEqual([]);
  });
});
