import { describe, expect, it } from "vitest";

import { checklistItemStatusEnum } from "@/db/domain-schema";
import { CHECKLIST_ITEM_STATUSES } from "@/features/claims/domain/checklist";

describe("checklist schema contract", () => {
  it("matches the domain checklist item statuses", () => {
    expect(checklistItemStatusEnum.enumValues).toEqual([
      ...CHECKLIST_ITEM_STATUSES,
    ]);
  });
});
