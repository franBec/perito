import { z } from "zod";

export const DEMO_SEED_ACTOR = "seed";

export const DEMO_SEED_STATEMENT_MARKER = "-- @@statement";

const demoSeedEventSchema = z.object({
  claimId: z.string().min(1),
  eventId: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

export const demoSeedSchema = z.object({
  claims: z.array(demoSeedEventSchema).min(1),
  clients: z.array(z.string().min(1)).min(1),
  policies: z.array(z.string().min(1)).min(1),
});

export type DemoSeedDefinition = z.infer<typeof demoSeedSchema>;
export type DemoSeedEvent = z.infer<typeof demoSeedEventSchema>;

/**
 * The SQL files carry one comment marker per statement so the app can execute
 * them one by one inside a transaction. `seed.ts` and `seed.mjs` still send the
 * whole file through the driver's unsafe executor; the markers are comments.
 */
export function splitSeedStatements(sql: string): string[] {
  return sql
    .split(/^-- @@statement\s*$/m)
    .map((statement) => statement.trim())
    .filter((statement) => {
      const lines = statement
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

      return lines.length > 0 && lines.some((line) => !line.startsWith("--"));
    });
}

/** The seeded date. Unset in production, where real time is correct. */
export function seedNow(value: string | undefined): Date {
  return value === undefined ? new Date() : new Date(value);
}
