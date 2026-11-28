import { randomUUID } from "node:crypto";
import { hostname } from "node:os";

import { env } from "@/lib/env";

export type WorkerConfig = {
  workerId: string;
  pollMs: number;
  leaseMs: number;
  backoffBaseMs: number;
  backoffMaxMs: number;
  now: () => Date;
};

export function loadWorkerConfig(): WorkerConfig {
  return {
    workerId: env.WORKER_ID ?? `${hostname()}:${process.pid}:${randomUUID()}`,
    pollMs: env.WORKER_POLL_MS,
    leaseMs: env.WORKER_LEASE_MS,
    backoffBaseMs: env.WORKER_BACKOFF_BASE_MS,
    backoffMaxMs: env.WORKER_BACKOFF_MAX_MS,
    now: () => new Date(),
  };
}
