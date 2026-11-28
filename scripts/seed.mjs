import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { hashPassword } from "better-auth/crypto";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const email = process.env.DEMO_EMAIL ?? "demo@perito.pt";
const name = process.env.DEMO_NAME ?? "Franco Becvort";
const password = process.env.DEMO_PASSWORD;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

if (!password) {
  throw new Error("DEMO_PASSWORD is not set");
}

const demoClaimSql = readFileSync(
  new URL("./demo-claim.sql", import.meta.url),
  "utf8",
);

const sql = postgres(databaseUrl, { max: 1 });

try {
  const passwordHash = await hashPassword(password);

  await sql.begin(async (tx) => {
    const [existing] = await tx`
      select id from "user" where email = ${email} limit 1
    `;

    const userId = existing?.id ?? randomUUID();

    if (existing) {
      await tx`
        update "user"
        set name = ${name}, email_verified = true, updated_at = now()
        where id = ${userId}
      `;
    } else {
      await tx`
        insert into "user" (id, name, email, email_verified)
        values (${userId}, ${name}, ${email}, true)
      `;
    }

    const [account] = await tx`
      select id from "account"
      where user_id = ${userId} and provider_id = 'credential'
      limit 1
    `;

    if (account) {
      await tx`
        update "account"
        set password = ${passwordHash}, updated_at = now()
        where id = ${account.id}
      `;
    } else {
      await tx`
        insert into "account"
          (id, account_id, provider_id, user_id, password, created_at, updated_at)
        values
          (${randomUUID()}, ${userId}, 'credential', ${userId}, ${passwordHash}, now(), now())
      `;
    }
  });

  await sql.unsafe(demoClaimSql);

  console.log(`Seeded demo advisor ${email}`);
  console.log("Seeded demo claim 33333333-3333-4333-8333-333333333333");
} finally {
  await sql.end();
}
