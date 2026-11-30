import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { hashPassword } from "better-auth/crypto";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const email = process.env.DEMO_EMAIL ?? "demo@perito.pt";
const name = process.env.DEMO_NAME ?? "Franco Becvort";
const password = process.env.DEMO_PASSWORD;
const SEEDED_CLAIM_ID = "33333333-3333-4333-8333-333333333333";
const SEEDED_EVENT_ID = "44444444-4444-4444-8444-444444444444";
const CASE_EVENT_HASH_VERSION = "sha256/v1";

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

if (!password) {
  throw new Error("DEMO_PASSWORD is not set");
}

function canonicalJson(value) {
  const canonicalize = (entry) => {
    if (entry === null) {
      return null;
    }

    if (Array.isArray(entry)) {
      return entry.map(canonicalize);
    }

    if (typeof entry === "object") {
      const sorted = {};

      for (const key of Object.keys(entry).sort()) {
        if (entry[key] !== undefined) {
          sorted[key] = canonicalize(entry[key]);
        }
      }

      return sorted;
    }

    return entry;
  };

  return JSON.stringify(canonicalize(value));
}

function caseEventHash(input) {
  return createHash("sha256")
    .update(
      canonicalJson({
        v: CASE_EVENT_HASH_VERSION,
        claimId: input.claimId,
        seq: input.seq,
        id: input.id,
        actor: input.actor,
        type: input.type,
        payload: input.payload,
        createdAt: input.createdAt,
        prevHash: input.prevHash,
      }),
      "utf8",
    )
    .digest("hex");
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
       ${CASE_EVENT_HASH_VERSION}, ${createdAt})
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
];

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
    const now = new Date();

    await ensureSeedCaseEvent(tx, now, {
      claimId: SEEDED_CLAIM_ID,
      eventId: SEEDED_EVENT_ID,
      payload: { state: "RECEIVED" },
    });

    for (const seed of HANDOVER_SEEDS) {
      await ensureSeedCaseEvent(tx, now, {
        claimId: seed.claimId,
        eventId: seed.eventId,
        payload: { state: seed.state, seededCase: seed.label },
      });
    }
  });

  console.log(`Seeded demo advisor ${email}`);
  console.log("Seeded demo claim 33333333-3333-4333-8333-333333333333");
  console.log(
    `Seeded ${HANDOVER_SEEDS.length} handover cases (injury, exclusion, unmatched policy, prompt injection)`,
  );
} finally {
  await sql.end();
}
