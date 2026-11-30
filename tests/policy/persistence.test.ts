import { describe, expect, it } from "vitest";

import { sourceFiles, textOf } from "./files";

const DB_IMPORT_ALLOWLIST = new Set([
  "src/db/index.ts",
  "src/db/schema.ts",
  "src/lib/auth.ts",
  "src/effect/services/db.ts",
]);

const FEATURE_ADAPTERS = /^src\/features\/[^/]+\/adapters\//;

const ROW_TYPE_ALLOWLIST = /^src\/(db|features\/[^/]+\/adapters)\//;

describe("persistence boundary", () => {
  it("keeps db imports out of delivery and feature code", () => {
    const offenders = sourceFiles().filter((file) => {
      if (
        file.startsWith("src/db/") ||
        FEATURE_ADAPTERS.test(file) ||
        DB_IMPORT_ALLOWLIST.has(file)
      ) {
        return false;
      }

      const text = textOf(file);

      return (
        /from\s+"@\/db(\/|")/.test(text) || /from\s+"drizzle-orm/.test(text)
      );
    });

    expect(offenders).toEqual([]);
  });

  it("keeps Drizzle row types inside persistence adapters", () => {
    const offenders = sourceFiles().filter((file) => {
      if (ROW_TYPE_ALLOWLIST.test(file) || DB_IMPORT_ALLOWLIST.has(file)) {
        return false;
      }

      const text = textOf(file);

      return text.includes("$inferSelect") || text.includes("InferSelectModel");
    });

    expect(offenders).toEqual([]);
  });
});
