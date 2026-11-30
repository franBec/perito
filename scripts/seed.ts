import "dotenv/config";

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { eq, inArray } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";

import { client, db } from "../src/db";
import { account, caseEvents, user } from "../src/db/schema";
import { appendCaseEvents } from "../src/features/claims/adapters/persistence/case-event-log";
import {
  DEMO_SEED_ACTOR,
  demoSeedSchema,
  seedNow,
} from "../src/features/claims/domain/demo-seed";

const seedDefinition = demoSeedSchema.parse(
  JSON.parse(
    readFileSync(new URL("./demo-seed.json", import.meta.url), "utf8"),
  ),
);

const demoClaimSql = readFileSync(
  new URL("./demo-claim.sql", import.meta.url),
  "utf8",
);

const demoHandoverSql = readFileSync(
  new URL("./demo-handover.sql", import.meta.url),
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

async function seedCaseEvents() {
  const now = seedNow(process.env.DEMO_NOW);
  const existingEvents = await db
    .select({ id: caseEvents.id })
    .from(caseEvents)
    .where(
      inArray(
        caseEvents.id,
        seedDefinition.claims.map((event) => event.eventId),
      ),
    );
  const existingIds = new Set(existingEvents.map((row) => row.id));
  const missing = seedDefinition.claims.filter(
    (event) => !existingIds.has(event.eventId),
  );

  if (missing.length === 0) {
    return;
  }

  await db.transaction(async (tx) => {
    for (const event of missing) {
      await appendCaseEvents(tx, [
        {
          id: event.eventId,
          claimId: event.claimId,
          actor: DEMO_SEED_ACTOR,
          type: "CLAIM_RECEIVED",
          payload: event.payload,
          createdAt: now,
        },
      ]);
    }
  });
}

async function main() {
  const email = process.env.DEMO_EMAIL ?? "demo@perito.pt";
  const password = process.env.DEMO_PASSWORD;

  if (!password) {
    throw new Error("DEMO_PASSWORD is not set");
  }

  await seedAdvisor(email, password);
  await client.unsafe(demoClaimSql);
  await client.unsafe(demoHandoverSql);
  await seedCaseEvents();

  console.log(`Seeded demo claim ${seedDefinition.claims[0].claimId}`);
  console.log(
    `Seeded ${seedDefinition.claims.length - 1} handover cases (injury, exclusion, unmatched policy, prompt injection)`,
  );
}

main()
  .then(() => client.end())
  .catch(async (error) => {
    console.error(error);
    await client.end();
    process.exit(1);
  });
