import { describe, expect, it } from "vitest";

import { agentRunStatusEnum } from "@/db/agent-schema";
import { AGENT_RUN_STATUSES } from "@/features/claims/domain/agent-trace";

describe("agent schema contract", () => {
  it("matches the domain agent run statuses", () => {
    expect(agentRunStatusEnum.enumValues).toEqual([...AGENT_RUN_STATUSES]);
  });
});
