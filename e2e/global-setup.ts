import { spawn, type ChildProcess } from "node:child_process";

function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL;

  if (!url) {
    throw new Error("DATABASE_URL_TEST or DATABASE_URL must be set");
  }

  const database = new URL(url).pathname.replace(/^\//, "");

  if (!/(_test|_e2e)$/.test(database)) {
    throw new Error(
      `Refusing to run the BDD worker against ${database}: the name must end in _test or _e2e`,
    );
  }

  return url;
}

function signalWorker(child: ChildProcess, signal: NodeJS.Signals) {
  if (child.pid === undefined) {
    return;
  }

  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // The worker already exited.
    }
  }
}

async function stopWorker(child: ChildProcess): Promise<void> {
  if (
    child.pid === undefined ||
    child.exitCode !== null ||
    child.signalCode !== null
  ) {
    return;
  }

  signalWorker(child, "SIGTERM");

  let timer: NodeJS.Timeout | undefined;
  const exited = await Promise.race([
    new Promise<boolean>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) {
        resolve(true);
        return;
      }

      child.once("exit", () => resolve(true));
    }),
    new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), 5000);
    }),
  ]);

  if (timer !== undefined) {
    clearTimeout(timer);
  }

  if (!exited) {
    signalWorker(child, "SIGKILL");
  }
}

export default async function globalSetup() {
  if (process.env.PW_BASE_URL) {
    return;
  }

  const databaseUrl = testDatabaseUrl();
  const worker = spawn("pnpm", ["worker"], {
    cwd: process.cwd(),
    detached: true,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      WORKER_POLL_MS: "200",
      WORKER_BACKOFF_BASE_MS: "100",
      WORKER_BACKOFF_MAX_MS: "500",
      LLM_MODE: "fixture",
    },
    stdio: "inherit",
  });

  try {
    await new Promise<void>((resolve, reject) => {
      worker.once("spawn", () => resolve());
      worker.once("error", reject);
    });
  } catch (error) {
    await stopWorker(worker);
    throw error;
  }

  return async () => {
    await stopWorker(worker);
  };
}
