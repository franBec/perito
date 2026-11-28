import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

const attempts = 30;

for (let attempt = 1; attempt <= attempts; attempt += 1) {
  const client = postgres(databaseUrl, {
    max: 1,
    connect_timeout: 5,
  });

  try {
    await migrate(drizzle(client), {
      migrationsFolder: "./drizzle",
    });
    console.log("Migrations applied");
    await client.end();
    process.exit(0);
  } catch (error) {
    await client.end().catch(() => undefined);

    if (attempt === attempts) {
      throw error;
    }

    console.warn(
      `Migration attempt ${attempt}/${attempts} failed. Retrying in 2s.`,
    );
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
