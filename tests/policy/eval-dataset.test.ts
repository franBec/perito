import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  EVAL_CASES,
  EVAL_DATASET_VERSION,
} from "@/features/evals/domain/dataset";

describe("eval ground truth", () => {
  it("matches the committed ground truth JSON", () => {
    const file = path.resolve("assets", "evals", "ground-truth.json");
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;

    expect(parsed).toEqual({
      datasetVersion: EVAL_DATASET_VERSION,
      cases: EVAL_CASES,
    });
  });
});
