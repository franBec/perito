import { Effect } from "effect";

import type { JobHandlers } from "@/features/jobs";
import { UpstreamError } from "@/lib/errors";

export const workerHandlers: JobHandlers = {
  echo: (job) => Effect.succeed(job.payload),

  fail: () =>
    Effect.fail(
      new UpstreamError({
        message: "Synthetic job failure",
        service: "worker",
        retryable: true,
      }),
    ),

  "fail-terminal": () =>
    Effect.fail(
      new UpstreamError({
        message: "Synthetic terminal failure",
        service: "worker",
        retryable: false,
      }),
    ),
};
