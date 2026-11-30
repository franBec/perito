import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  EVAL_CASES,
  EVAL_DATASET_VERSION,
} from "../src/features/evals/domain/dataset";
import { buildEvalFixtures } from "./evals/generate";

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableValue);
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, stableValue(entry)]),
    );
  }

  return value;
}

export function groundTruthJson(): string {
  return `${JSON.stringify(
    stableValue({
      datasetVersion: EVAL_DATASET_VERSION,
      cases: EVAL_CASES,
    }),
    null,
    2,
  )}\n`;
}

export function groundTruthPath(): string {
  return path.resolve("assets", "evals", "ground-truth.json");
}

async function main() {
  const root = await buildEvalFixtures(EVAL_CASES);

  await mkdir(path.dirname(groundTruthPath()), { recursive: true });
  await writeFile(groundTruthPath(), groundTruthJson());

  console.log(`Wrote ${EVAL_CASES.length} eval cases to ${root}`);
  console.log(`Wrote ground truth to ${groundTruthPath()}`);
}

if (process.argv[1]?.endsWith("build-evals.ts")) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
