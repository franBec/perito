import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { hashPassword } from "better-auth/crypto";
import postgres from "postgres";

import { caseEventHash } from "./case-event-hash.mjs";

const databaseUrl = process.env.DATABASE_URL;
const email = process.env.DEMO_EMAIL ?? "demo@perito.pt";
const name = process.env.DEMO_NAME ?? "Franco Becvort";
const password = process.env.DEMO_PASSWORD;
const seedDefinition = JSON.parse(
  readFileSync(new URL("./demo-seed.json", import.meta.url), "utf8"),
);
const seedNow =
  process.env.DEMO_NOW === undefined
    ? new Date()
    : new Date(process.env.DEMO_NOW);

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

if (!password) {
  throw new Error("DEMO_PASSWORD is not set");
}

async function ensureSeedCaseEvent(tx, now, input) {
  const [existing] = await tx`
    select id from case_events where id = ${input.eventId} limit 1
  `;

  if (existing) {
    return;
  }

  const [claim] = await tx`
    select id from claims where id = ${input.claimId} for update
  `;

  if (!claim) {
    return;
  }

  const [last] = await tx`
    select seq, hash from case_events
    where claim_id = ${input.claimId}
    order by seq desc
    limit 1
  `;
  const seq = (last?.seq ?? 0) + 1;
  const prevHash = last?.hash ?? null;
  const payload = input.payload;
  const createdAt = now.toISOString();
  const hash = caseEventHash({
    claimId: input.claimId,
    seq,
    id: input.eventId,
    actor: "seed",
    type: "CLAIM_RECEIVED",
    payload,
    createdAt,
    prevHash,
  });

  await tx`
    insert into case_events
      (id, claim_id, actor, type, payload, seq, prev_hash, hash, hash_version, created_at)
    values
      (${input.eventId}, ${input.claimId}, 'seed', 'CLAIM_RECEIVED',
       ${tx.json(payload)}, ${seq}, ${prevHash}, ${hash},
       'sha256/v1', ${createdAt})
  `;

  await tx`
    update claims
    set audit_head_hash = ${hash},
        audit_event_count = (
          select count(*)::int from case_events
          where claim_id = ${input.claimId}
        )
    where id = ${input.claimId}
  `;
}

const demoClaimSql = readFileSync(
  new URL("./demo-claim.sql", import.meta.url),
  "utf8",
);

const demoHandoverSql = readFileSync(
  new URL("./demo-handover.sql", import.meta.url),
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
  await sql.unsafe(demoHandoverSql);

  await sql.begin(async (tx) => {
    for (const event of seedDefinition.claims) {
      await ensureSeedCaseEvent(tx, seedNow, event);
    }
  });

  console.log(`Seeded demo advisor ${email}`);
  console.log(`Seeded demo claim ${seedDefinition.claims[0].claimId}`);
  console.log(
    `Seeded ${seedDefinition.claims.length - 1} handover cases (injury, exclusion, unmatched policy, prompt injection)`,
  );
} finally {
  await sql.end();
}
