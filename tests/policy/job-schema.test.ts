import { describe, expect, it } from "vitest";

import { jobStatusEnum } from "@/db/job-schema";
import { JOB_STATUSES } from "@/features/jobs/domain/job";

describe("job schema contract", () => {
  it("matches the domain job statuses", () => {
    expect(jobStatusEnum.enumValues).toEqual([...JOB_STATUSES]);
  });
});
