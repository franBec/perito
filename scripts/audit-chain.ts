import "dotenv/config";

import { asc, eq } from "drizzle-orm";

const { db, client } = await import("../src/db");
const { claims } = await import("../src/db/schema");
const { runEffect } = await import("../src/effect/runtime");
const { getClaimAudit } = await import("../src/features/claims");

function requestedClaimId(): string | null {
  const index = process.argv.indexOf("--claim");

  return index === -1 ? null : (process.argv[index + 1] ?? null);
}

async function main() {
  const claimId = requestedClaimId();
  const rows = await db
    .select({ id: claims.id })
    .from(claims)
    .where(claimId === null ? undefined : eq(claims.id, claimId))
    .orderBy(asc(claims.createdAt));

  if (rows.length === 0) {
    console.log("audit chain: no claims found");
    return;
  }

  let broken = 0;

  for (const row of rows) {
    const audit = await runEffect(getClaimAudit(row.id));

    if (audit === null) {
      console.log(`claim ${row.id}: missing`);
      broken += 1;
      continue;
    }

    const head =
      audit.headHash === null ? "no head" : audit.headHash.slice(0, 12);
    const detail = audit.detail === null ? "" : ` (${audit.detail})`;

    console.log(
      `claim ${row.id}: ${audit.status} · ${audit.checked} verified · ${audit.legacy} legacy · head ${head}${detail}`,
    );

    if (audit.status === "BROKEN") {
      broken += 1;
    }
  }

  console.log(
    `audit chain: ${rows.length - broken}/${rows.length} claims ok (${broken} broken; legacy chains are not hashed)`,
  );

  if (broken > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      `audit chain failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end();
  });
