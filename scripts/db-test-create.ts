import "dotenv/config";

import postgres from "postgres";

import { env } from "../src/lib/env";

const testUrl = env.DATABASE_URL_TEST;

if (!testUrl) {
  throw new Error("DATABASE_URL_TEST is not set");
}

const url = new URL(testUrl);
const database = url.pathname.replace(/^\//, "");

if (!/^[a-z0-9_]+$/.test(database)) {
  throw new Error(`Unsafe test database name: ${database}`);
}

const adminUrl = new URL(testUrl);
adminUrl.pathname = "/postgres";

const sql = postgres(adminUrl.toString(), { max: 1 });

try {
  const existing = await sql`
    select 1 from pg_database where datname = ${database}
  `;

  if (existing.length === 0) {
    await sql.unsafe(`CREATE DATABASE "${database}"`);
    console.log(`Created database ${database}`);
  } else {
    console.log(`Database ${database} already exists`);
  }
} finally {
  await sql.end();
}
