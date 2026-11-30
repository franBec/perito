import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";

import { escalations } from "@/db/coverage-schema";
import { approvals } from "@/db/domain-schema";

function columnNames(table: Parameters<typeof getTableConfig>[0]): string[] {
  return getTableConfig(table).columns.map((column) => column.name);
}

function indexedColumnName(value: unknown): string | null {
  if (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof (value as { name?: unknown }).name === "string"
  ) {
    return (value as { name: string }).name;
  }

  return null;
}

describe("handover schema", () => {
  it("stores the resolution on the escalation row", () => {
    const columns = columnNames(escalations);

    expect(columns).toContain("resolution");
    expect(columns).toContain("resolved_by");
    expect(columns).toContain("resolved_at");
    expect(columns).toContain("resolution_note");
    expect(columns).toContain("assigned_to");
  });

  it("indexes the handover queue by status and age", () => {
    const config = getTableConfig(escalations);
    const queueIndex = config.indexes.find(
      (index) => index.config.name === "escalations_status_created_idx",
    );

    expect(queueIndex).toBeDefined();
    expect(queueIndex?.config.columns.map(indexedColumnName)).toEqual([
      "status",
      "created_at",
    ]);
  });

  it("keeps one open escalation per claim", () => {
    const config = getTableConfig(escalations);
    const openIndex = config.indexes.find(
      (index) => index.config.name === "escalations_open_claim_uq",
    );

    expect(openIndex).toBeDefined();
    expect(openIndex?.config.unique).toBe(true);
    expect(openIndex?.config.where).toBeDefined();
  });

  it("indexes the approval queue by status and age", () => {
    const config = getTableConfig(approvals);
    const queueIndex = config.indexes.find(
      (index) => index.config.name === "approvals_status_created_at_idx",
    );

    expect(queueIndex).toBeDefined();
    expect(queueIndex?.config.columns.map(indexedColumnName)).toEqual([
      "status",
      "created_at",
    ]);
  });
});
