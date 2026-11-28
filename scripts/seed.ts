import "dotenv/config";

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";

import { client, db } from "../src/db";
import { account, user } from "../src/db/schema";

const demoClaimSql = readFileSync(
  new URL("./demo-claim.sql", import.meta.url),
  "utf8",
);

async function seedAdvisor(email: string, password: string) {
  const passwordHash = await hashPassword(password);
  const existing = await db.query.user.findFirst({
    where: eq(user.email, email),
  });

  if (!existing) {
    const userId = randomUUID();

    await db.transaction(async (tx) => {
      await tx.insert(user).values({
        id: userId,
        name: "Franco Becvort",
        email,
        emailVerified: true,
      });

      await tx.insert(account).values({
        id: randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
      });
    });

    console.log(`Seeded demo advisor ${email}`);
    return;
  }

  await db
    .update(user)
    .set({ name: "Franco Becvort", emailVerified: true })
    .where(eq(user.id, existing.id));

  const existingAccount = await db.query.account.findFirst({
    where: eq(account.userId, existing.id),
  });

  if (existingAccount) {
    await db
      .update(account)
      .set({ password: passwordHash })
      .where(eq(account.id, existingAccount.id));
  } else {
    await db.insert(account).values({
      id: randomUUID(),
      accountId: existing.id,
      providerId: "credential",
      userId: existing.id,
      password: passwordHash,
    });
  }

  console.log(`Updated demo advisor ${email}`);
}

async function main() {
  const email = process.env.DEMO_EMAIL ?? "demo@perito.pt";
  const password = process.env.DEMO_PASSWORD;

  if (!password) {
    throw new Error("DEMO_PASSWORD is not set");
  }

  await seedAdvisor(email, password);
  await client.unsafe(demoClaimSql);
  console.log("Seeded demo claim 33333333-3333-4333-8333-333333333333");
}

main()
  .then(() => client.end())
  .catch(async (error) => {
    console.error(error);
    await client.end();
    process.exit(1);
  });
