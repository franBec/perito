import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { claims, documents } from "./domain-schema";

export const formFieldSourceValues = [
  "FACTS",
  "POLICY_RECORD",
  "CLIENT",
  "COMPUTED",
  "ADVISOR_INPUT",
] as const;

export const formFieldSourceEnum = pgEnum(
  "form_field_source",
  formFieldSourceValues,
);

export const formFields = pgTable(
  "form_fields",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    fieldKey: text("field_key").notNull(),
    label: text("label").notNull(),
    templateField: text("template_field").notNull(),
    value: text("value"),
    required: boolean("required").notNull(),
    source: formFieldSourceEnum("source").notNull(),
    sourceDocumentId: text("source_document_id").references(
      () => documents.id,
      {
        onDelete: "set null",
      },
    ),
    sourcePageNumber: integer("source_page_number"),
    sourceQuote: text("source_quote"),
    confidence: integer("confidence"),
    position: integer("position").notNull(),
    templateVersion: text("template_version").notNull(),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("form_fields_claim_position_idx").on(table.claimId, table.position),
    uniqueIndex("form_fields_claim_field_key_uq").on(
      table.claimId,
      table.fieldKey,
    ),
  ],
);
