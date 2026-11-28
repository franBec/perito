import { logger } from "@/lib/logger";

import { loadWorkerConfig } from "./config";
import { workerHandlers } from "./handlers";
import { runWorkerLoop } from "./run";

let stopping = false;

function requestStop(signal: string) {
  if (stopping) {
    return;
  }

  stopping = true;
  logger.info("worker.stopping", { signal });
}

process.on("SIGINT", () => requestStop("SIGINT"));
process.on("SIGTERM", () => requestStop("SIGTERM"));

try {
  await runWorkerLoop(loadWorkerConfig(), workerHandlers, () => stopping);
  process.exit(0);
} catch (error) {
  logger.error("worker.fatal", {
    message: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
}
