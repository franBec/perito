import "dotenv/config";

import { client } from "../src/db";
import { runEffect } from "../src/effect/runtime";
import { enqueueJob } from "../src/features/jobs";

function readArgs() {
  const [step, ...args] = process.argv.slice(2);

  if (!step) {
    throw new Error(
      "Usage: pnpm job:enqueue <step> [--payload <json>] [--max-attempts <n>] [--idempotency-key <key>]",
    );
  }

  let payload: Record<string, unknown> | undefined;
  let maxAttempts: number | undefined;
  let idempotencyKey: string | undefined;

  const valueAt = (index: number, flag: string): string => {
    const value = args[index];

    if (value === undefined) {
      throw new Error(`${flag} requires a value`);
    }

    return value;
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--payload") {
      const parsed: unknown = JSON.parse(valueAt(index + 1, arg));
      index += 1;

      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        throw new Error("--payload must be a JSON object");
      }

      payload = parsed as Record<string, unknown>;
      continue;
    }

    if (arg === "--max-attempts") {
      const parsed = Number(valueAt(index + 1, arg));
      index += 1;

      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error("--max-attempts must be a positive integer");
      }

      maxAttempts = parsed;
      continue;
    }

    if (arg === "--idempotency-key") {
      idempotencyKey = valueAt(index + 1, arg);
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return { step, payload, maxAttempts, idempotencyKey };
}

async function main() {
  const args = readArgs();
  const job = await runEffect(
    enqueueJob({
      step: args.step,
      payload: args.payload,
      maxAttempts: args.maxAttempts,
      idempotencyKey: args.idempotencyKey,
      now: new Date(),
    }),
  );

  console.log(
    JSON.stringify({
      id: job.id,
      step: job.step,
      idempotencyKey: job.idempotencyKey,
    }),
  );
}

main()
  .then(() => client.end())
  .catch(async (error) => {
    console.error(error);
    await client.end();
    process.exit(1);
  });
