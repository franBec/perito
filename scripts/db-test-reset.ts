import "dotenv/config";

import { execFileSync } from "node:child_process";

import postgres from "postgres";

import { env } from "../src/lib/env";

const testUrl = env.DATABASE_URL_TEST;

if (!testUrl) {
  throw new Error("DATABASE_URL_TEST is not set");
}

const url = new URL(testUrl);
const database = url.pathname.replace(/^\//, "");

if (!/(_test|_e2e)$/.test(database)) {
  throw new Error(
    `Refusing to reset ${database}: the name must end in _test or _e2e`,
  );
}

if (testUrl === env.DATABASE_URL) {
  throw new Error("Refusing to reset the development database");
}

const sql = postgres(testUrl, { max: 1 });

try {
  await sql.unsafe("DROP SCHEMA IF EXISTS public CASCADE");
  await sql.unsafe("CREATE SCHEMA public");
  console.log(`Reset schema in ${database}`);
} finally {
  await sql.end();
}

execFileSync("pnpm", ["exec", "drizzle-kit", "migrate"], {
  env: { ...process.env, DATABASE_URL: testUrl },
  stdio: "inherit",
});

execFileSync("pnpm", ["exec", "tsx", "scripts/seed.ts"], {
  env: { ...process.env, DATABASE_URL: testUrl },
  stdio: "inherit",
});

console.log(`Test database ${database} is ready`);
