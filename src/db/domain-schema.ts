import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const claimStateValues = [
  "RECEIVED",
  "TRIAGED",
  "MATCHED",
  "DOCS_CHECKED",
  "DOCS_PENDING",
  "READY",
  "COVERAGE_CHECKED",
  "FORM_FILLED",
  "AWAITING_APPROVAL",
  "SUBMITTED",
  "CLOSED",
  "NEEDS_HUMAN",
  "RETRYING",
  "DEAD",
] as const;

export const claimStateEnum = pgEnum("claim_state", claimStateValues);

export const claimTypeValues = ["AUTO_COLLISION", "OTHER"] as const;

export const claimTypeEnum = pgEnum("claim_type", claimTypeValues);

export const documentKindValues = [
  "EMAIL",
  "POLICY",
  "CLAIM_FORM",
  "FRIENDLY_STATEMENT",
  "PHOTO",
  "INVOICE",
  "ESTIMATE",
  "DRIVING_LICENSE",
  "VEHICLE_REGISTRATION",
  "OTHER",
] as const;

export const documentKindEnum = pgEnum("document_kind", documentKindValues);

export const documentExtractionStatusValues = [
  "PENDING",
  "READY",
  "FAILED",
] as const;

export const documentExtractionStatusEnum = pgEnum(
  "document_extraction_status",
  documentExtractionStatusValues,
);

export const checklistItemStatusValues = [
  "PRESENT",
  "MISSING",
  "INVALID",
  "NEEDS_REVIEW",
] as const;

export const checklistItemStatusEnum = pgEnum(
  "checklist_item_status",
  checklistItemStatusValues,
);

export const approvalTypeValues = ["EMAIL_SEND", "CLAIM_SUBMIT"] as const;

export const approvalTypeEnum = pgEnum("approval_type", approvalTypeValues);

export const approvalStatusValues = [
  "PENDING",
  "APPROVED",
  "REJECTED",
] as const;

export const approvalStatusEnum = pgEnum(
  "approval_status",
  approvalStatusValues,
);

export const outboxStatusValues = ["QUEUED", "SENT", "FAILED"] as const;

export const outboxStatusEnum = pgEnum("outbox_status", outboxStatusValues);

export const submissionStatusValues = [
  "PENDING",
  "RETRYING",
  "SUBMITTED",
  "FAILED",
] as const;

export const submissionStatusEnum = pgEnum(
  "submission_status",
  submissionStatusValues,
);

const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const clients = pgTable("clients", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  nif: text("nif"),
  notes: text("notes"),
  ...timestamps(),
});

export const policies = pgTable(
  "policies",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    insurer: text("insurer").notNull(),
    policyNumber: text("policy_number").notNull(),
    plate: text("plate").notNull(),
    franquiaCents: integer("franquia_cents").notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    coverage: jsonb("coverage")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    ...timestamps(),
  },
  (table) => [
    index("policies_client_id_idx").on(table.clientId),
    uniqueIndex("policies_insurer_policy_number_idx").on(
      table.insurer,
      table.policyNumber,
    ),
  ],
);

export const claims = pgTable(
  "claims",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").references(() => clients.id, {
      onDelete: "restrict",
    }),
    policyId: text("policy_id").references(() => policies.id, {
      onDelete: "restrict",
    }),
    state: claimStateEnum("state").default("RECEIVED").notNull(),
    claimType: claimTypeEnum("claim_type").notNull(),
    isEval: boolean("is_eval").default(false).notNull(),
    summary: text("summary"),
    policyMatchMethod: text("policy_match_method"),
    version: integer("version").default(1).notNull(),
    attempts: integer("attempts").default(0).notNull(),
    auditHeadHash: text("audit_head_hash"),
    auditEventCount: integer("audit_event_count").default(0).notNull(),
    ...timestamps(),
  },
  (table) => [
    index("claims_client_id_idx").on(table.clientId),
    index("claims_policy_id_idx").on(table.policyId),
    index("claims_state_idx").on(table.state),
    index("claims_is_eval_created_at_idx").on(table.isEval, table.createdAt),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    kind: documentKindEnum("kind").notNull(),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").default(0).notNull(),
    storageKey: text("storage_key").notNull(),
    pageCount: integer("page_count"),
    extractionStatus: documentExtractionStatusEnum("extraction_status")
      .default("PENDING")
      .notNull(),
    extractionError: text("extraction_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("documents_claim_id_idx").on(table.claimId),
    unique("documents_claim_id_id_unique").on(table.claimId, table.id),
    uniqueIndex("documents_claim_claim_form_uq")
      .on(table.claimId)
      .where(sql`kind = 'CLAIM_FORM'`),
  ],
);

export const documentPages = pgTable(
  "document_pages",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    text: text("text").notNull(),
    charCount: integer("char_count").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("document_pages_document_id_idx").on(table.documentId),
    uniqueIndex("document_pages_document_id_page_number_idx").on(
      table.documentId,
      table.pageNumber,
    ),
  ],
);

export const caseEvents = pgTable(
  "case_events",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    actor: text("actor").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    seq: integer("seq").notNull(),
    prevHash: text("prev_hash"),
    hash: text("hash"),
    hashVersion: text("hash_version"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("case_events_claim_id_created_at_idx").on(
      table.claimId,
      table.createdAt,
    ),
    uniqueIndex("case_events_claim_seq_uq").on(table.claimId, table.seq),
    uniqueIndex("case_events_claim_hash_uq")
      .on(table.claimId, table.hash)
      .where(sql`hash is not null`),
    uniqueIndex("case_events_claim_prev_hash_uq")
      .on(table.claimId, table.prevHash)
      .where(sql`prev_hash is not null`),
  ],
);

export const extractions = pgTable(
  "extractions",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    documentId: text("document_id").references(() => documents.id, {
      onDelete: "set null",
    }),
    pageNumber: integer("page_number"),
    field: text("field").notNull(),
    value: text("value"),
    confidence: integer("confidence").notNull(),
    quote: text("quote"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("extractions_claim_id_idx").on(table.claimId),
    uniqueIndex("extractions_claim_id_field_idx").on(
      table.claimId,
      table.field,
    ),
  ],
);

export const policyClauses = pgTable(
  "policy_clauses",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    policyId: text("policy_id")
      .notNull()
      .references(() => policies.id, { onDelete: "cascade" }),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    clauseRef: text("clause_ref").notNull(),
    title: text("title").notNull(),
    coverageTopic: text("coverage_topic").notNull(),
    pageNumber: integer("page_number").notNull(),
    quote: text("quote").notNull(),
    confidence: integer("confidence").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("policy_clauses_claim_id_idx").on(table.claimId),
    index("policy_clauses_policy_id_idx").on(table.policyId),
    uniqueIndex("policy_clauses_claim_id_clause_ref_idx").on(
      table.claimId,
      table.clauseRef,
    ),
  ],
);

export const checklistItems = pgTable(
  "checklist_items",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    label: text("label").notNull(),
    required: boolean("required").notNull(),
    status: checklistItemStatusEnum("status").notNull(),
    evidenceDocumentId: text("evidence_document_id"),
    detail: text("detail"),
    position: integer("position").notNull(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("checklist_items_claim_id_idx").on(table.claimId),
    index("checklist_items_claim_id_position_idx").on(
      table.claimId,
      table.position,
    ),
    uniqueIndex("checklist_items_claim_id_item_key_idx").on(
      table.claimId,
      table.itemKey,
    ),
    foreignKey({
      columns: [table.claimId, table.evidenceDocumentId],
      foreignColumns: [documents.claimId, documents.id],
      name: "checklist_items_claim_evidence_fk",
    }).onDelete("cascade"),
  ],
);

export const approvals = pgTable(
  "approvals",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    type: approvalTypeEnum("type").notNull(),
    status: approvalStatusEnum("status").default("PENDING").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    decidedBy: text("decided_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    reason: text("reason"),
    ...timestamps(),
  },
  (table) => [
    index("approvals_claim_id_created_at_idx").on(
      table.claimId,
      table.createdAt,
    ),
    index("approvals_status_created_at_idx").on(table.status, table.createdAt),
    uniqueIndex("approvals_idempotency_key_idx").on(table.idempotencyKey),
    uniqueIndex("approvals_pending_claim_type_idx")
      .on(table.claimId, table.type)
      .where(sql`status = 'PENDING'`),
  ],
);

export const outbox = pgTable(
  "outbox",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    approvalId: text("approval_id")
      .notNull()
      .references(() => approvals.id, { onDelete: "cascade" }),
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: outboxStatusEnum("status").default("QUEUED").notNull(),
    providerMessageId: text("provider_message_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    index("outbox_claim_id_created_at_idx").on(table.claimId, table.createdAt),
    uniqueIndex("outbox_approval_id_idx").on(table.approvalId),
    uniqueIndex("outbox_idempotency_key_idx").on(table.idempotencyKey),
  ],
);

export const submissions = pgTable(
  "submissions",
  {
    id: text("id").primaryKey(),
    claimId: text("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    approvalId: text("approval_id")
      .notNull()
      .references(() => approvals.id, { onDelete: "cascade" }),
    gateway: text("gateway").notNull(),
    status: submissionStatusEnum("status").default("PENDING").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    formDocumentId: text("form_document_id").notNull(),
    formSha256: text("form_sha256").notNull(),
    simulateOutage: boolean("simulate_outage").default(false).notNull(),
    attempts: integer("attempts").default(0).notNull(),
    reference: text("reference"),
    lastError: text("last_error"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("submissions_claim_id_uq").on(table.claimId),
    uniqueIndex("submissions_approval_id_uq").on(table.approvalId),
    uniqueIndex("submissions_idempotency_key_uq").on(table.idempotencyKey),
    uniqueIndex("submissions_reference_uq").on(table.reference),
    index("submissions_status_idx").on(table.status),
    foreignKey({
      columns: [table.claimId, table.formDocumentId],
      foreignColumns: [documents.claimId, documents.id],
      name: "submissions_claim_form_fk",
    }).onDelete("cascade"),
  ],
);
