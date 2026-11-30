import "dotenv/config";

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { eq, inArray } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";

import { client, db } from "../src/db";
import { account, caseEvents, user } from "../src/db/schema";
import { appendCaseEvents } from "../src/features/claims/adapters/persistence/case-event-log";

const SEEDED_CLAIM_ID = "33333333-3333-4333-8333-333333333333";
const SEEDED_EVENT_ID = "44444444-4444-4444-8444-444444444444";

const HANDOVER_SEEDS = [
  {
    claimId: "55555555-5555-4555-8555-555555555551",
    eventId: "44444444-4444-4444-8444-444444444441",
    state: "READY",
    label: "INJURY",
  },
  {
    claimId: "55555555-5555-4555-8555-555555555552",
    eventId: "44444444-4444-4444-8444-444444444442",
    state: "READY",
    label: "EXCLUSION",
  },
  {
    claimId: "55555555-5555-4555-8555-555555555553",
    eventId: "44444444-4444-4444-8444-444444444443",
    state: "TRIAGED",
    label: "UNMATCHED_POLICY",
  },
  {
    claimId: "55555555-5555-4555-8555-555555555554",
    eventId: "44444444-4444-4444-8444-444444444445",
    state: "READY",
    label: "PROMPT_INJECTION",
  },
] as const;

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

async function main() {
  const email = process.env.DEMO_EMAIL ?? "demo@perito.pt";
  const password = process.env.DEMO_PASSWORD;

  if (!password) {
    throw new Error("DEMO_PASSWORD is not set");
  }

  await seedAdvisor(email, password);
  await client.unsafe(demoClaimSql);
  await client.unsafe(demoHandoverSql);

  const [existingEvent] = await db
    .select({ id: caseEvents.id })
    .from(caseEvents)
    .where(eq(caseEvents.id, SEEDED_EVENT_ID))
    .limit(1);

  if (existingEvent === undefined) {
    const now = new Date();

    await db.transaction(async (tx) => {
      await appendCaseEvents(tx, [
        {
          id: SEEDED_EVENT_ID,
          claimId: SEEDED_CLAIM_ID,
          actor: "seed",
          type: "CLAIM_RECEIVED",
          payload: { state: "RECEIVED" },
          createdAt: now,
        },
      ]);
    });
  }

  const seededEventIds = await db
    .select({ id: caseEvents.id })
    .from(caseEvents)
    .where(
      inArray(
        caseEvents.id,
        HANDOVER_SEEDS.map((seed) => seed.eventId),
      ),
    );
  const existingEventIds = new Set(seededEventIds.map((row) => row.id));
  const missingSeeds = HANDOVER_SEEDS.filter(
    (seed) => !existingEventIds.has(seed.eventId),
  );

  if (missingSeeds.length > 0) {
    const now = new Date();

    await db.transaction(async (tx) => {
      for (const seed of missingSeeds) {
        await appendCaseEvents(tx, [
          {
            id: seed.eventId,
            claimId: seed.claimId,
            actor: "seed",
            type: "CLAIM_RECEIVED",
            payload: { state: seed.state, seededCase: seed.label },
            createdAt: now,
          },
        ]);
      }
    });
  }

  console.log("Seeded demo claim 33333333-3333-4333-8333-333333333333");
  console.log(
    `Seeded ${HANDOVER_SEEDS.length} handover cases (injury, exclusion, unmatched policy, prompt injection)`,
  );
}

main()
  .then(() => client.end())
  .catch(async (error) => {
    console.error(error);
    await client.end();
    process.exit(1);
  });
