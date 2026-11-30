import "dotenv/config";

import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";

import type { WorkerConfig } from "../src/worker/config";

const TEST_CLAIM_ID = "55555555-5555-4555-8555-555555555555";
const createdClaimIds: string[] = [];
const uploadRoot = path.resolve(process.env.UPLOAD_DIR ?? "./uploads");

function pickDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL;

  if (!url) {
    throw new Error("DATABASE_URL_TEST or DATABASE_URL must be set");
  }

  const database = new URL(url).pathname.replace(/^\//, "");

  if (!/(_test|_e2e)$/.test(database)) {
    throw new Error(
      `Refusing to run the worker smoke against ${database}: the name must end in _test or _e2e`,
    );
  }

  return url;
}

process.env.DATABASE_URL = pickDatabaseUrl();
process.env.LLM_MODE = "fixture";

const { db, client } = await import("../src/db");
const {
  agentRuns,
  approvals,
  caseEvents,
  checklistItems,
  claims,
  coverageAssessmentClauses,
  coverageAssessments,
  documents,
  escalations,
  extractions,
  formFields,
  jobs,
  llmCalls,
  outbox,
  policyClauses,
  submissions,
} = await import("../src/db/schema");
const { runEffect } = await import("../src/effect/runtime");
const { appendCaseEvents } =
  await import("../src/features/claims/adapters/persistence/case-event-log");
const { enqueueJob } = await import("../src/features/jobs");
const {
  approveClientEmail,
  approveSubmission,
  assignEscalation,
  createClaimFromPacket,
  getClaimAudit,
  getClaimDetail,
  getClaimFormFile,
  getDeskOverview,
  listClaims,
  listHandover,
  listPendingApprovals,
  rejectClientEmail,
  rejectSubmission,
  requestSubmissionApproval,
  resetDemoData,
  resolveEscalation,
  saveClaimFormInputs,
  simulateClientReply,
  transitionClaim,
} = await import("../src/features/claims");
const { runWorkerOnce } = await import("../src/worker/run");
const { workerHandlers } = await import("../src/worker/handlers");

function config(
  workerId: string,
  now: () => Date = () => new Date(),
): WorkerConfig {
  return {
    workerId,
    pollMs: 10,
    leaseMs: 1000,
    backoffBaseMs: 1,
    backoffMaxMs: 10,
    now,
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function getJob(id: string) {
  const [row] = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
  return row ?? null;
}

async function cleanup() {
  // Only this suite's claims. Seeded handover jobs must survive: the BDD
  // suite runs after this one on the same database and drains them.
  await db.delete(jobs).where(isNull(jobs.claimId));

  for (const claimId of createdClaimIds.splice(0)) {
    await db.delete(jobs).where(eq(jobs.claimId, claimId));
    await db.delete(claims).where(eq(claims.id, claimId));
    await rm(path.join(uploadRoot, claimId), { recursive: true, force: true });
  }

  await db.delete(jobs).where(eq(jobs.claimId, TEST_CLAIM_ID));
  await db.delete(caseEvents).where(eq(caseEvents.claimId, TEST_CLAIM_ID));
  await db.delete(claims).where(eq(claims.id, TEST_CLAIM_ID));
}

async function echoCompletes() {
  const job = await runEffect(
    enqueueJob({
      step: "echo",
      payload: { message: "hello" },
      idempotencyKey: `smoke-echo-${randomUUID()}`,
      now: new Date(),
    }),
  );

  const result = await runWorkerOnce(config("smoke-echo"), workerHandlers);

  assert(result.processed, "echo job was not processed");
  assert(
    result.outcome === "COMPLETED",
    `expected COMPLETED, got ${result.outcome}`,
  );

  const row = await getJob(job.id);
  assert(row !== null, "echo job row is missing");
  assert(row.status === "COMPLETED", `expected COMPLETED, got ${row.status}`);
  assert(row.attempts === 1, `expected attempts 1, got ${row.attempts}`);
  assert(
    JSON.stringify(row.result) === JSON.stringify({ message: "hello" }),
    "echo result did not match the payload",
  );
}

async function failRetriesThenDeadLetters() {
  const job = await runEffect(
    enqueueJob({
      step: "fail",
      maxAttempts: 2,
      idempotencyKey: `smoke-fail-${randomUUID()}`,
      now: new Date(),
    }),
  );

  const first = await runWorkerOnce(config("smoke-fail"), workerHandlers);
  assert(first.processed, "fail job was not processed");
  assert(first.outcome === "RETRY", `expected RETRY, got ${first.outcome}`);

  const later = new Date(Date.now() + 1000);
  const second = await runWorkerOnce(
    config("smoke-fail", () => later),
    workerHandlers,
  );

  assert(second.processed, "retried job was not processed");
  assert(second.outcome === "DEAD", `expected DEAD, got ${second.outcome}`);

  const row = await getJob(job.id);
  assert(row !== null, "fail job row is missing");
  assert(row.status === "DEAD", `expected DEAD, got ${row.status}`);
  assert(row.attempts === 2, `expected attempts 2, got ${row.attempts}`);
  assert(
    row.lastError === "Synthetic job failure",
    `unexpected last_error: ${row.lastError}`,
  );
}

async function terminalFailureDeadLetters() {
  const job = await runEffect(
    enqueueJob({
      step: "fail-terminal",
      idempotencyKey: `smoke-terminal-${randomUUID()}`,
      now: new Date(),
    }),
  );

  const result = await runWorkerOnce(config("smoke-terminal"), workerHandlers);

  assert(result.processed, "terminal job was not processed");
  assert(result.outcome === "DEAD", `expected DEAD, got ${result.outcome}`);

  const row = await getJob(job.id);
  assert(row !== null, "terminal job row is missing");
  assert(row.status === "DEAD", `expected DEAD, got ${row.status}`);
  assert(row.attempts === 1, `expected attempts 1, got ${row.attempts}`);
}

async function expiredLeaseIsReclaimed() {
  const id = randomUUID();
  const now = new Date();

  await db.insert(jobs).values({
    id,
    claimId: null,
    step: "echo",
    payload: { message: "lease" },
    status: "RUNNING",
    attempts: 1,
    maxAttempts: 5,
    runAfter: now,
    leaseUntil: new Date(now.getTime() - 60_000),
    lockedBy: "ghost-worker",
    idempotencyKey: `smoke-lease-${id}`,
    createdAt: now,
    updatedAt: now,
  });

  const result = await runWorkerOnce(config("smoke-lease"), workerHandlers);

  assert(result.processed, "expired lease job was not reclaimed");
  assert(
    result.outcome === "COMPLETED",
    `expected COMPLETED, got ${result.outcome}`,
  );

  const row = await getJob(id);
  assert(row !== null, "lease job row is missing");
  assert(row.status === "COMPLETED", `expected COMPLETED, got ${row.status}`);
  assert(row.attempts === 2, `expected attempts 2, got ${row.attempts}`);
}

async function restartResumesQueuedWork() {
  const job = await runEffect(
    enqueueJob({
      step: "echo",
      payload: { message: "restart" },
      idempotencyKey: `smoke-restart-${randomUUID()}`,
      now: new Date(),
    }),
  );

  const result = await runWorkerOnce(
    config(`smoke-restart-${randomUUID()}`),
    workerHandlers,
  );

  assert(result.processed, "queued job was not picked up after restart");
  assert(
    result.outcome === "COMPLETED",
    `expected COMPLETED, got ${result.outcome}`,
  );

  const row = await getJob(job.id);
  assert(row !== null, "restart job row is missing");
  assert(row.status === "COMPLETED", `expected COMPLETED, got ${row.status}`);
}

async function twoWorkersDoNotDuplicate() {
  const ids: string[] = [];

  for (let index = 0; index < 10; index += 1) {
    const job = await runEffect(
      enqueueJob({
        step: "echo",
        payload: { index },
        idempotencyKey: `smoke-two-workers-${index}-${randomUUID()}`,
        now: new Date(),
      }),
    );

    ids.push(job.id);
  }

  const drain = async (workerId: string) => {
    for (;;) {
      const result = await runWorkerOnce(config(workerId), workerHandlers);

      if (!result.processed) {
        return;
      }
    }
  };

  await Promise.all([drain("smoke-worker-a"), drain("smoke-worker-b")]);

  const rows = await db.select().from(jobs);
  const mine = rows.filter((row) => ids.includes(row.id));

  assert(mine.length === 10, `expected 10 jobs, got ${mine.length}`);

  for (const row of mine) {
    assert(row.status === "COMPLETED", `${row.id} is ${row.status}`);
    assert(row.attempts === 1, `${row.id} ran ${row.attempts} times`);
  }
}

async function claimTransitionWritesCaseEvent() {
  await db.insert(claims).values({
    id: TEST_CLAIM_ID,
    claimType: "OTHER",
    state: "RECEIVED",
  });

  const now = new Date();
  const first = await runEffect(
    transitionClaim(TEST_CLAIM_ID, "TRIAGED", "smoke", now),
  );

  assert(first.state === "TRIAGED", `expected TRIAGED, got ${first.state}`);
  assert(first.version === 2, `expected version 2, got ${first.version}`);

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, TEST_CLAIM_ID));

  assert(claimRow !== undefined, "smoke claim row is missing");
  assert(
    claimRow.state === "TRIAGED",
    `expected TRIAGED, got ${claimRow.state}`,
  );
  assert(claimRow.version === 2, `expected version 2, got ${claimRow.version}`);

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, TEST_CLAIM_ID));

  assert(events.length === 1, `expected 1 event, got ${events.length}`);
  assert(
    events[0].type === "CLAIM_STATE_CHANGED",
    `unexpected event type: ${events[0].type}`,
  );
  assert(events[0].payload.from === "RECEIVED", "event from mismatch");
  assert(events[0].payload.to === "TRIAGED", "event to mismatch");
  assert(events[0].payload.version === 2, "event version mismatch");
  assert(events[0].seq === 1, `expected seq 1, got ${events[0].seq}`);
  assert(
    events[0].hash !== null && events[0].hash.length === 64,
    "event hash is missing",
  );
  assert(events[0].prevHash === null, "first event prev hash must be null");

  const second = await runEffect(
    transitionClaim(
      TEST_CLAIM_ID,
      "NEEDS_HUMAN",
      "smoke",
      new Date(now.getTime() + 1000),
    ),
  );

  assert(
    second.state === "NEEDS_HUMAN",
    `expected NEEDS_HUMAN, got ${second.state}`,
  );

  const secondEvents = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, TEST_CLAIM_ID))
    .orderBy(asc(caseEvents.seq));

  assert(
    secondEvents.length === 2,
    `expected 2 events, got ${secondEvents.length}`,
  );
  assert(
    secondEvents[1].prevHash === events[0].hash,
    "prev hash chain mismatch",
  );
  assert(
    secondEvents[1].hash !== null && secondEvents[1].hash.length === 64,
    "second event hash is missing",
  );

  const audit = await runEffect(getClaimAudit(TEST_CLAIM_ID));
  assert(audit !== null, "claim audit is missing");
  assert(audit.status === "VERIFIED", `expected VERIFIED, got ${audit.status}`);
  assert(audit.checked === 2, `expected 2 checked, got ${audit.checked}`);
}

async function createAuditSmokeClaim(): Promise<string> {
  const claimId = randomUUID();
  const now = new Date();

  await db.insert(claims).values({
    id: claimId,
    claimType: "OTHER",
    state: "RECEIVED",
  });
  createdClaimIds.push(claimId);

  await runEffect(transitionClaim(claimId, "TRIAGED", "smoke", now));
  await runEffect(
    transitionClaim(
      claimId,
      "NEEDS_HUMAN",
      "smoke",
      new Date(now.getTime() + 1000),
    ),
  );

  return claimId;
}

async function auditChainDetectsTampering() {
  const claimId = await createAuditSmokeClaim();
  const audit = await runEffect(getClaimAudit(claimId));

  assert(audit !== null, "claim audit is missing");
  assert(audit.status === "VERIFIED", `expected VERIFIED, got ${audit.status}`);

  const [first] = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId))
    .orderBy(asc(caseEvents.seq))
    .limit(1);

  assert(first !== undefined, "first audit event is missing");

  await db.execute(
    sql`UPDATE case_events
        SET payload = jsonb_set(payload, '{tampered}', 'true'::jsonb)
        WHERE id = ${first.id}`,
  );

  const tampered = await runEffect(getClaimAudit(claimId));

  assert(tampered !== null, "tampered audit is missing");
  assert(
    tampered.status === "BROKEN",
    `expected BROKEN, got ${tampered.status}`,
  );
  assert(
    tampered.firstBrokenSeq === first.seq,
    `expected broken seq ${first.seq}, got ${tampered.firstBrokenSeq}`,
  );

  const truncatedClaimId = await createAuditSmokeClaim();
  const [last] = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, truncatedClaimId))
    .orderBy(desc(caseEvents.seq))
    .limit(1);

  assert(last !== undefined, "last audit event is missing");

  await db.delete(caseEvents).where(eq(caseEvents.id, last.id));

  const truncated = await runEffect(getClaimAudit(truncatedClaimId));

  assert(truncated !== null, "truncated audit is missing");
  assert(
    truncated.status === "BROKEN",
    `expected BROKEN after tail deletion, got ${truncated.status}`,
  );
  assert(
    truncated.detail !== null &&
      truncated.detail.includes("Event count mismatch"),
    "tail deletion did not report a count mismatch",
  );
}

async function enqueueIsIdempotent() {
  const key = `smoke-idempotency-${randomUUID()}`;

  const first = await runEffect(
    enqueueJob({ step: "echo", idempotencyKey: key, now: new Date() }),
  );
  const second = await runEffect(
    enqueueJob({ step: "echo", idempotencyKey: key, now: new Date() }),
  );

  assert(first.id === second.id, "idempotent enqueue returned a different job");

  const rows = await db.select().from(jobs).where(eq(jobs.idempotencyKey, key));

  assert(rows.length === 1, `expected 1 row, got ${rows.length}`);
  assert(
    rows[0].status === "PENDING",
    `expected PENDING, got ${rows[0].status}`,
  );
}

async function brokenPdfDeadLettersAndWorkerSurvives() {
  const created = await runEffect(
    createClaimFromPacket({
      emailSubject: "Smoke broken PDF",
      files: [
        {
          filename: "broken.pdf",
          data: new TextEncoder().encode("%PDF-1.7\n"),
          kind: "OTHER",
        },
      ],
      limits: { maxFileBytes: 1024, maxTotalBytes: 2048 },
      actor: "smoke",
      now: new Date(),
    }),
  );

  createdClaimIds.push(created.id);

  const [document] = await db
    .select()
    .from(documents)
    .where(eq(documents.claimId, created.id));

  assert(document !== undefined, "broken PDF document row is missing");

  const [job] = await db
    .select()
    .from(jobs)
    .where(eq(jobs.idempotencyKey, `extract-document-pages:${document.id}`));

  assert(job !== undefined, "extraction job row is missing");
  assert(job.status === "PENDING", `expected PENDING, got ${job.status}`);

  const result = await runWorkerOnce(
    config("smoke-broken-pdf"),
    workerHandlers,
  );

  assert(result.processed, "broken PDF job was not processed");
  assert(result.outcome === "DEAD", `expected DEAD, got ${result.outcome}`);

  const row = await getJob(job.id);
  assert(row !== null, "broken PDF job row is missing");
  assert(row.status === "DEAD", `expected DEAD, got ${row.status}`);
  assert(row.attempts === 1, `expected attempts 1, got ${row.attempts}`);
  assert(
    row.lastError === "The PDF is broken or unreadable.",
    `unexpected last_error: ${row.lastError}`,
  );

  const [documentRow] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, document.id));

  assert(documentRow !== undefined, "broken PDF document row disappeared");
  assert(
    documentRow.extractionStatus === "FAILED",
    `expected FAILED, got ${documentRow.extractionStatus}`,
  );
  assert(
    documentRow.extractionError === "The PDF is broken or unreadable.",
    `unexpected extraction_error: ${documentRow.extractionError}`,
  );
  assert(documentRow.pageCount === null, "failed document kept a page count");

  const events = await db
    .select()
    .from(caseEvents)
    .where(
      and(
        eq(caseEvents.claimId, created.id),
        eq(caseEvents.type, "DOCUMENT_EXTRACTION_FAILED"),
      ),
    );

  assert(
    events.length === 1,
    `expected 1 extraction event, got ${events.length}`,
  );
  assert(events[0].actor === "worker", `unexpected actor: ${events[0].actor}`);
  assert(events[0].payload.reason === "BROKEN", "event reason mismatch");

  const echo = await runEffect(
    enqueueJob({
      step: "echo",
      payload: { after: "broken-pdf" },
      idempotencyKey: `smoke-after-broken-pdf-${randomUUID()}`,
      now: new Date(),
    }),
  );

  const after = await runWorkerOnce(
    config("smoke-after-broken-pdf"),
    workerHandlers,
  );

  assert(after.processed, "worker stopped after the broken PDF");
  assert(
    after.outcome === "COMPLETED",
    `expected COMPLETED, got ${after.outcome}`,
  );

  const echoRow = await getJob(echo.id);
  assert(echoRow !== null, "echo job row is missing");
  assert(
    echoRow.status === "COMPLETED",
    `expected COMPLETED, got ${echoRow.status}`,
  );
}

async function demoPacketMatchesAndCitesClauses() {
  const directory = path.resolve("assets", "demo-packet");
  const packet = [
    { filename: "policy.pdf", kind: "POLICY" as const },
    { filename: "damage-front.png", kind: "PHOTO" as const },
    { filename: "damage-rear.png", kind: "PHOTO" as const },
    { filename: "invoice.pdf", kind: "INVOICE" as const },
  ];
  const files = await Promise.all(
    packet.map(async (file) => ({
      ...file,
      data: new Uint8Array(await readFile(path.join(directory, file.filename))),
    })),
  );

  const created = await runEffect(
    createClaimFromPacket({
      emailSubject: "Smoke policy match",
      policyNumber: "AP-2024-88421",
      files,
      limits: { maxFileBytes: 1024 * 1024, maxTotalBytes: 4 * 1024 * 1024 },
      actor: "smoke",
      now: new Date(),
    }),
  );

  createdClaimIds.push(created.id);

  for (;;) {
    const result = await runWorkerOnce(
      config(`smoke-policy-${randomUUID()}`),
      workerHandlers,
    );

    if (!result.processed) {
      break;
    }
  }

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, created.id));

  assert(claimRow !== undefined, "matched claim row is missing");
  assert(
    claimRow.state === "DOCS_PENDING",
    `expected DOCS_PENDING, got ${claimRow.state}`,
  );
  assert(
    claimRow.policyId === "22222222-2222-4222-8222-222222222222",
    `unexpected policy id: ${claimRow.policyId}`,
  );
  assert(
    claimRow.policyMatchMethod === "POLICY_NUMBER",
    `unexpected match method: ${claimRow.policyMatchMethod}`,
  );

  const checklist = await db
    .select()
    .from(checklistItems)
    .where(eq(checklistItems.claimId, created.id));
  const checklistByKey = new Map(checklist.map((item) => [item.itemKey, item]));

  assert(
    checklist.length === 7,
    `expected 7 checklist items, got ${checklist.length}`,
  );

  const friendlyStatement = checklistByKey.get("FRIENDLY_STATEMENT");

  assert(friendlyStatement !== undefined, "friendly statement item is missing");
  assert(
    friendlyStatement.status === "MISSING",
    `expected friendly statement MISSING, got ${friendlyStatement.status}`,
  );
  assert(friendlyStatement.required, "friendly statement is not required");

  const claimDocuments = await db
    .select()
    .from(documents)
    .where(eq(documents.claimId, created.id));
  const documentsById = new Map(
    claimDocuments.map((document) => [document.id, document]),
  );

  const policyItem = checklistByKey.get("POLICY");
  const photosItem = checklistByKey.get("PHOTOS");
  const estimateItem = checklistByKey.get("ESTIMATE");

  assert(policyItem?.status === "PRESENT", "policy item is not present");
  assert(policyItem.evidenceDocumentId !== null, "policy item has no evidence");
  assert(
    documentsById.get(policyItem.evidenceDocumentId)?.filename === "policy.pdf",
    "policy evidence is not policy.pdf",
  );
  assert(photosItem?.status === "PRESENT", "photos item is not present");
  assert(
    photosItem.evidenceDocumentId !== null &&
      documentsById.get(photosItem.evidenceDocumentId)?.kind === "PHOTO",
    "photos evidence is not a photo",
  );
  assert(estimateItem?.status === "PRESENT", "estimate item is not present");
  assert(
    estimateItem.evidenceDocumentId !== null &&
      documentsById.get(estimateItem.evidenceDocumentId)?.filename ===
        "invoice.pdf",
    "estimate evidence is not invoice.pdf",
  );

  for (const key of ["CLAIM_FORM", "DRIVING_LICENSE", "VEHICLE_REGISTRATION"]) {
    const item = checklistByKey.get(key);

    assert(item !== undefined, `${key} item is missing`);
    assert(!item.required, `${key} should be optional`);
    assert(item.status === "MISSING", `${key} should be MISSING`);
  }

  for (const item of checklist) {
    if (item.evidenceDocumentId !== null) {
      assert(
        documentsById.has(item.evidenceDocumentId),
        `checklist evidence ${item.evidenceDocumentId} is outside the claim`,
      );
    }
  }

  const clauses = await db
    .select()
    .from(policyClauses)
    .where(eq(policyClauses.claimId, created.id));

  assert(clauses.length === 5, `expected 5 clauses, got ${clauses.length}`);

  const franchise = clauses.find((clause) => clause.clauseRef === "4.2");

  assert(franchise !== undefined, "clause 4.2 is missing");
  assert(
    franchise.quote ===
      "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
    `unexpected clause quote: ${franchise.quote}`,
  );
  assert(franchise.pageNumber === 1, "clause 4.2 is not on page 1");

  const territorial = clauses.find((clause) => clause.clauseRef === "8.1");

  assert(territorial !== undefined, "clause 8.1 is missing");
  assert(territorial.pageNumber === 2, "clause 8.1 is not on page 2");

  const runs = await db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.claimId, created.id));

  assert(
    runs.some((run) => run.kind === "POLICY_CLAUSES"),
    "missing policy clauses run",
  );

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, created.id));

  assert(
    events.some((event) => event.type === "POLICY_MATCHED"),
    "missing POLICY_MATCHED event",
  );
  assert(
    events.some((event) => event.type === "POLICY_CLAUSES_EXTRACTED"),
    "missing POLICY_CLAUSES_EXTRACTED event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "DOCUMENTS_CHECKED" &&
        event.payload.targetState === "DOCS_PENDING",
    ),
    "missing DOCUMENTS_CHECKED event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "MATCHED" &&
        event.payload.to === "DOCS_CHECKED",
    ),
    "missing MATCHED -> DOCS_CHECKED event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "DOCS_CHECKED" &&
        event.payload.to === "DOCS_PENDING",
    ),
    "missing DOCS_CHECKED -> DOCS_PENDING event",
  );
}

async function completePacketMovesChecklistToCoverageChecked() {
  const directory = path.resolve("assets", "demo-packet");
  const [policyBytes, photoBytes, invoiceBytes] = await Promise.all([
    readFile(path.join(directory, "policy.pdf")),
    readFile(path.join(directory, "damage-front.png")),
    readFile(path.join(directory, "invoice.pdf")),
  ]);

  const created = await runEffect(
    createClaimFromPacket({
      emailSubject: "Smoke complete checklist",
      policyNumber: "AP-2024-88421",
      files: [
        {
          filename: "policy.pdf",
          kind: "POLICY",
          data: new Uint8Array(policyBytes),
        },
        {
          filename: "damage-front.png",
          kind: "PHOTO",
          data: new Uint8Array(photoBytes),
        },
        {
          filename: "invoice.pdf",
          kind: "INVOICE",
          data: new Uint8Array(invoiceBytes),
        },
        {
          filename: "declaracao-amigavel.pdf",
          kind: "FRIENDLY_STATEMENT",
          data: new Uint8Array(invoiceBytes),
        },
      ],
      limits: { maxFileBytes: 1024 * 1024, maxTotalBytes: 4 * 1024 * 1024 },
      actor: "smoke",
      now: new Date(),
    }),
  );

  createdClaimIds.push(created.id);

  for (;;) {
    const result = await runWorkerOnce(
      config(`smoke-complete-${randomUUID()}`),
      workerHandlers,
    );

    if (!result.processed) {
      break;
    }
  }

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, created.id));

  assert(claimRow !== undefined, "complete claim row is missing");
  assert(
    claimRow.state === "COVERAGE_CHECKED",
    `expected COVERAGE_CHECKED, got ${claimRow.state}`,
  );

  const [assessment] = await db
    .select()
    .from(coverageAssessments)
    .where(eq(coverageAssessments.claimId, created.id));

  assert(assessment !== undefined, "coverage assessment is missing");
  assert(
    assessment.verdict === "COVERED",
    `unexpected verdict: ${assessment.verdict}`,
  );
  assert(
    assessment.confidence >= 70,
    `unexpected confidence: ${assessment.confidence}`,
  );
  assert(
    assessment.notificationDeadline !== null,
    "coverage assessment has no notification deadline",
  );

  const assessmentClauses = await db
    .select()
    .from(coverageAssessmentClauses)
    .where(eq(coverageAssessmentClauses.assessmentId, assessment.id));

  assert(
    assessmentClauses.some(
      (row) => row.clauseRef === "4.2" && row.role === "FRANCHISE",
    ),
    "coverage assessment is missing the franchise clause",
  );
  assert(
    assessmentClauses.some(
      (row) => row.clauseRef === "5.1" && row.role === "DEADLINE",
    ),
    "coverage assessment is missing the deadline clause",
  );

  const openEscalations = await db
    .select()
    .from(escalations)
    .where(eq(escalations.claimId, created.id));

  assert(openEscalations.length === 0, "the clean coverage case escalated");

  const checklist = await db
    .select()
    .from(checklistItems)
    .where(eq(checklistItems.claimId, created.id));

  assert(
    checklist.length === 7,
    `expected 7 checklist items, got ${checklist.length}`,
  );

  const required = checklist.filter((item) => item.required);

  assert(
    required.length === 4,
    `expected 4 required items, got ${required.length}`,
  );
  assert(
    required.every((item) => item.status === "PRESENT"),
    "a required checklist item is not present",
  );

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, created.id));

  assert(
    events.some(
      (event) =>
        event.type === "DOCUMENTS_CHECKED" &&
        event.payload.targetState === "READY",
    ),
    "missing READY DOCUMENTS_CHECKED event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "DOCS_CHECKED" &&
        event.payload.to === "READY",
    ),
    "missing DOCS_CHECKED -> READY event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "READY" &&
        event.payload.to === "COVERAGE_CHECKED",
    ),
    "missing READY -> COVERAGE_CHECKED event",
  );
  assert(
    events.some((event) => event.type === "COVERAGE_ASSESSED"),
    "missing COVERAGE_ASSESSED event",
  );

  const coverageRuns = await db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.claimId, created.id));

  assert(
    coverageRuns.filter((run) => run.kind === "COVERAGE").length === 1,
    "expected exactly one coverage run",
  );

  const repeat = await runEffect(
    enqueueJob({
      step: "assess-coverage",
      payload: { claimId: created.id },
      idempotencyKey: `smoke-coverage-repeat-${randomUUID()}`,
      now: new Date(),
    }),
  );

  await drainWorker("smoke-coverage-repeat");

  const [repeatRow] = await db
    .select()
    .from(jobs)
    .where(eq(jobs.id, repeat.id));

  assert(
    repeatRow?.status === "COMPLETED",
    `expected COMPLETED, got ${repeatRow?.status}`,
  );

  const repeatAssessments = await db
    .select()
    .from(coverageAssessments)
    .where(eq(coverageAssessments.claimId, created.id));
  const repeatRuns = await db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.claimId, created.id));

  assert(
    repeatAssessments.length === 1,
    "a repeated coverage job added an assessment",
  );
  assert(
    repeatRuns.filter((run) => run.kind === "COVERAGE").length === 1,
    "a repeated coverage job added a coverage run",
  );
}

async function createDemoClaimForSmoke(
  emailSubject: string,
  options: { isEval?: boolean } = {},
): Promise<string> {
  const directory = path.resolve("assets", "demo-packet");
  const packet = [
    { filename: "policy.pdf", kind: "POLICY" as const },
    { filename: "damage-front.png", kind: "PHOTO" as const },
    { filename: "damage-rear.png", kind: "PHOTO" as const },
    { filename: "invoice.pdf", kind: "INVOICE" as const },
  ];
  const files = await Promise.all(
    packet.map(async (file) => ({
      ...file,
      data: new Uint8Array(await readFile(path.join(directory, file.filename))),
    })),
  );

  const created = await runEffect(
    createClaimFromPacket({
      emailSubject,
      policyNumber: "AP-2024-88421",
      files,
      limits: { maxFileBytes: 1024 * 1024, maxTotalBytes: 4 * 1024 * 1024 },
      actor: "smoke",
      now: new Date(),
      isEval: options.isEval,
    }),
  );

  createdClaimIds.push(created.id);

  return created.id;
}

async function drainWorker(prefix: string) {
  for (;;) {
    const result = await runWorkerOnce(
      config(`${prefix}-${randomUUID()}`),
      workerHandlers,
    );

    if (!result.processed) {
      return;
    }
  }
}

async function createCompletePacketForSmoke(
  emailSubject: string,
): Promise<string> {
  const directory = path.resolve("assets", "demo-packet");
  const [policyBytes, photoBytes, invoiceBytes, friendlyBytes] =
    await Promise.all([
      readFile(path.join(directory, "policy.pdf")),
      readFile(path.join(directory, "damage-front.png")),
      readFile(path.join(directory, "invoice.pdf")),
      readFile(path.join(directory, "declaracao-amigavel.pdf")),
    ]);

  const created = await runEffect(
    createClaimFromPacket({
      emailSubject,
      policyNumber: "AP-2024-88421",
      files: [
        {
          filename: "policy.pdf",
          kind: "POLICY",
          data: new Uint8Array(policyBytes),
        },
        {
          filename: "damage-front.png",
          kind: "PHOTO",
          data: new Uint8Array(photoBytes),
        },
        {
          filename: "invoice.pdf",
          kind: "INVOICE",
          data: new Uint8Array(invoiceBytes),
        },
        {
          filename: "declaracao-amigavel.pdf",
          kind: "FRIENDLY_STATEMENT",
          data: new Uint8Array(friendlyBytes),
        },
      ],
      limits: { maxFileBytes: 1024 * 1024, maxTotalBytes: 4 * 1024 * 1024 },
      actor: "smoke",
      now: new Date(),
    }),
  );

  createdClaimIds.push(created.id);

  return created.id;
}

let formSmokeClaimId: string | null = null;

function storedClaimFormPath(claimId: string): string {
  return path.join(uploadRoot, claimId, "claim-form.pdf");
}

async function assertPdf(pathname: string): Promise<void> {
  const bytes = await readFile(pathname);

  assert(bytes.byteLength > 0, "the claim form PDF is empty");
  assert(
    bytes.subarray(0, 5).toString("latin1") === "%PDF-",
    "the claim form file is not a PDF",
  );
}

async function claimFormFillsFromTheRecord() {
  const claimId = await createCompletePacketForSmoke("Smoke claim form fill");

  formSmokeClaimId = claimId;

  await drainWorker("smoke-form-fill");

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    claimRow?.state === "COVERAGE_CHECKED",
    `expected COVERAGE_CHECKED with missing form inputs, got ${claimRow?.state}`,
  );

  const claimDocuments = await db
    .select()
    .from(documents)
    .where(eq(documents.claimId, claimId));
  const formDocuments = claimDocuments.filter(
    (document) => document.kind === "CLAIM_FORM",
  );

  assert(
    formDocuments.length === 1,
    `expected 1 claim form, got ${formDocuments.length}`,
  );

  const formDocument = formDocuments[0];

  assert(formDocument !== undefined, "the generated claim form is missing");
  assert(
    formDocument.storageKey === `${claimId}/claim-form.pdf`,
    `unexpected claim form storage key: ${formDocument.storageKey}`,
  );
  assert(
    formDocument.extractionStatus === "READY",
    "the claim form is not READY",
  );
  assert(
    formDocument.pageCount === 1,
    `unexpected page count: ${formDocument.pageCount}`,
  );

  const fields = await db
    .select()
    .from(formFields)
    .where(eq(formFields.claimId, claimId));
  const fieldsByKey = new Map(fields.map((field) => [field.fieldKey, field]));

  assert(fields.length === 10, `expected 10 form fields, got ${fields.length}`);
  assert(
    fieldsByKey.get("policyNumber")?.source === "FACTS",
    "the policy number is not cited from the facts",
  );
  assert(
    fieldsByKey.get("nif")?.source === "CLIENT",
    "the NIF did not come from the client record",
  );
  assert(
    fieldsByKey.get("franquia")?.value === "300,00 EUR",
    `unexpected franquia: ${fieldsByKey.get("franquia")?.value}`,
  );
  assert(
    fieldsByKey.get("eventDateTime")?.value === null,
    "the event date/time was invented",
  );
  assert(
    fieldsByKey.get("eventDateTime")?.source === "ADVISOR_INPUT",
    "the missing event date/time is not an advisor input",
  );
  assert(
    fieldsByKey.get("eventPlace")?.source === "ADVISOR_INPUT",
    "the missing event place is not an advisor input",
  );

  const checklist = await db
    .select()
    .from(checklistItems)
    .where(eq(checklistItems.claimId, claimId));
  const claimFormItem = checklist.find((item) => item.itemKey === "CLAIM_FORM");

  assert(
    claimFormItem?.status === "PRESENT",
    `expected CLAIM_FORM PRESENT, got ${claimFormItem?.status}`,
  );
  assert(
    claimFormItem.evidenceDocumentId === formDocument.id,
    "the checklist evidence is not the generated form",
  );

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_FORM_FILLED" &&
        event.payload.missingRequiredKeys instanceof Array,
    ),
    "missing CLAIM_FORM_FILLED event",
  );

  const runs = await db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.claimId, claimId));

  assert(
    runs.every((run) => run.kind !== "COVERAGE" || run.status !== "RUNNING"),
    "a coverage run is still running",
  );

  await assertPdf(storedClaimFormPath(claimId));
}

async function claimFormAdvisorInputCompletesTheForm() {
  assert(formSmokeClaimId !== null, "the claim form smoke claim is missing");

  const claimId = formSmokeClaimId;
  const actor = "smoke-advisor@perito.pt";
  const saved = await runEffect(
    saveClaimFormInputs({
      claimId,
      values: {
        eventDateTime: "2026-01-12 14:30",
        eventPlace: "Avenida da Liberdade, Lisboa",
      },
      actor,
      now: new Date(),
    }),
  );

  assert(saved.status === "QUEUED", `expected QUEUED, got ${saved.status}`);

  await drainWorker("smoke-form-inputs");

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    claimRow?.state === "FORM_FILLED",
    `expected FORM_FILLED, got ${claimRow?.state}`,
  );

  const fields = await db
    .select()
    .from(formFields)
    .where(eq(formFields.claimId, claimId));
  const fieldsByKey = new Map(fields.map((field) => [field.fieldKey, field]));

  assert(fields.length === 10, `expected 10 form fields, got ${fields.length}`);
  assert(
    fieldsByKey.get("eventPlace")?.value === "Avenida da Liberdade, Lisboa",
    "the advisor event place was not stored",
  );
  assert(
    fieldsByKey.get("eventPlace")?.source === "ADVISOR_INPUT",
    "the advisor event place lost its source",
  );
  assert(
    fieldsByKey.get("eventPlace")?.updatedBy === actor,
    "the advisor edit actor was not recorded",
  );
  assert(
    fields.every((field) => !field.required || field.value !== null),
    "a required form field is still empty",
  );

  const claimFormDocuments = await db
    .select()
    .from(documents)
    .where(
      and(eq(documents.claimId, claimId), eq(documents.kind, "CLAIM_FORM")),
    );

  assert(
    claimFormDocuments.length === 1,
    "regeneration duplicated the claim form",
  );

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    events.some((event) => event.type === "CLAIM_FORM_INPUT_SAVED"),
    "missing CLAIM_FORM_INPUT_SAVED event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "COVERAGE_CHECKED" &&
        event.payload.to === "FORM_FILLED",
    ),
    "missing COVERAGE_CHECKED -> FORM_FILLED event",
  );

  await assertPdf(storedClaimFormPath(claimId));
}

async function claimFormFillIsIdempotent() {
  assert(formSmokeClaimId !== null, "the claim form smoke claim is missing");

  const claimId = formSmokeClaimId;

  await runEffect(
    enqueueJob({
      step: "fill-claim-form",
      payload: { claimId },
      idempotencyKey: `smoke-form-repeat-${randomUUID()}`,
      now: new Date(),
    }),
  );

  await drainWorker("smoke-form-repeat");

  const claimFormDocuments = await db
    .select()
    .from(documents)
    .where(
      and(eq(documents.claimId, claimId), eq(documents.kind, "CLAIM_FORM")),
    );
  const fields = await db
    .select()
    .from(formFields)
    .where(eq(formFields.claimId, claimId));
  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(claimFormDocuments.length === 1, "a repeated fill added a document");
  assert(fields.length === 10, `expected 10 form fields, got ${fields.length}`);
  assert(
    claimRow?.state === "FORM_FILLED",
    `expected FORM_FILLED, got ${claimRow?.state}`,
  );
}

async function claimFormFileIsClaimScoped() {
  assert(formSmokeClaimId !== null, "the claim form smoke claim is missing");

  const [formDocument] = await db
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.claimId, formSmokeClaimId),
        eq(documents.kind, "CLAIM_FORM"),
      ),
    );

  assert(formDocument !== undefined, "the generated claim form is missing");

  const file = await runEffect(
    getClaimFormFile({
      claimId: formSmokeClaimId,
      documentId: formDocument.id,
    }),
  );

  assert(file.mime === "application/pdf", `unexpected mime: ${file.mime}`);
  assert(file.bytes.byteLength > 0, "the served claim form is empty");

  const otherClaimId = await createCompletePacketForSmoke(
    "Smoke form ownership",
  );

  let rejected = false;

  try {
    await runEffect(
      getClaimFormFile({
        claimId: otherClaimId,
        documentId: formDocument.id,
      }),
    );
  } catch {
    rejected = true;
  }

  assert(rejected, "the claim form file route served another claim's document");
}

async function clientEmailApprovalAndReplyFlow() {
  const claimId = await createDemoClaimForSmoke("Smoke client email");

  await drainWorker("smoke-email");

  const [claimAfterChecklist] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    claimAfterChecklist?.state === "DOCS_PENDING",
    `expected DOCS_PENDING after the checklist, got ${claimAfterChecklist?.state}`,
  );

  const approvalRows = await db
    .select()
    .from(approvals)
    .where(eq(approvals.claimId, claimId));
  const approval = approvalRows[0];

  assert(
    approvalRows.length === 1,
    `expected 1 approval, got ${approvalRows.length}`,
  );
  assert(approval !== undefined, "client email approval is missing");
  assert(
    approval.type === "EMAIL_SEND",
    `unexpected approval type: ${approval.type}`,
  );
  assert(
    approval.status === "PENDING",
    `expected PENDING, got ${approval.status}`,
  );
  assert(
    typeof approval.payload.subject === "string" &&
      approval.payload.subject.startsWith("Pedido de documentos"),
    `unexpected draft subject: ${String(approval.payload.subject)}`,
  );
  assert(
    typeof approval.payload.body === "string" &&
      approval.payload.body.includes("declaração amigável"),
    "the draft does not request the declaração amigável",
  );

  const outboxBefore = await db
    .select()
    .from(outbox)
    .where(eq(outbox.claimId, claimId));

  assert(outboxBefore.length === 0, "an outbox row exists before approval");

  const actor = "smoke-advisor@perito.pt";
  const editedSubject = "Documentos em falta";
  const editedBody =
    "Bom dia,\n\nFalta a declaração amigável assinada por ambos os condutores.\n\nObrigado.";

  const approved = await runEffect(
    approveClientEmail({
      claimId,
      approvalId: approval.id,
      subject: editedSubject,
      body: editedBody,
      actor,
      now: new Date(),
    }),
  );

  assert(
    approved.status === "APPROVED",
    `expected APPROVED, got ${approved.status}`,
  );

  const outboxRows = await db
    .select()
    .from(outbox)
    .where(eq(outbox.claimId, claimId));

  assert(
    outboxRows.length === 1,
    `expected 1 outbox row, got ${outboxRows.length}`,
  );

  const outboxRow = outboxRows[0];

  assert(outboxRow !== undefined, "outbox row is missing");
  assert(
    outboxRow.subject === editedSubject,
    "the edited subject was not preserved",
  );
  assert(outboxRow.body === editedBody, "the edited body was not preserved");
  assert(outboxRow.status === "SENT", `expected SENT, got ${outboxRow.status}`);
  assert(
    outboxRow.providerMessageId?.startsWith("mock-") === true,
    "the mock provider id is missing",
  );

  const [approvalAfter] = await db
    .select()
    .from(approvals)
    .where(eq(approvals.id, approval.id));

  assert(
    approvalAfter?.status === "APPROVED",
    "the approval was not marked APPROVED",
  );
  assert(
    approvalAfter?.decidedBy === actor,
    "the approval actor was not recorded",
  );
  assert(
    approvalAfter?.payload.body === editedBody,
    "the approval payload was not updated",
  );

  const approvedEvents = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    approvedEvents.some(
      (event) => event.type === "CLIENT_EMAIL_SENT" && event.actor === actor,
    ),
    "missing CLIENT_EMAIL_SENT event with the advisor actor",
  );

  const approvedAgain = await runEffect(
    approveClientEmail({
      claimId,
      approvalId: approval.id,
      subject: editedSubject,
      body: editedBody,
      actor,
      now: new Date(),
    }),
  );

  assert(
    approvedAgain.status === "ALREADY_DECIDED",
    `expected ALREADY_DECIDED, got ${approvedAgain.status}`,
  );

  const outboxAfterDoubleApprove = await db
    .select()
    .from(outbox)
    .where(eq(outbox.claimId, claimId));

  assert(
    outboxAfterDoubleApprove.length === 1,
    `double approve wrote ${outboxAfterDoubleApprove.length} outbox rows`,
  );

  const reply = await runEffect(
    simulateClientReply({
      claimId,
      actor,
      now: new Date(),
      limits: { maxFileBytes: 1024 * 1024, maxTotalBytes: 4 * 1024 * 1024 },
    }),
  );

  assert(reply.status === "ADDED", `expected ADDED, got ${reply.status}`);

  await drainWorker("smoke-email-reply");

  const [claimAfterReply] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    claimAfterReply?.state === "COVERAGE_CHECKED",
    `expected COVERAGE_CHECKED after the reply, got ${claimAfterReply?.state}`,
  );

  const [replyCoverage] = await db
    .select()
    .from(coverageAssessments)
    .where(eq(coverageAssessments.claimId, claimId));

  assert(
    replyCoverage !== undefined,
    "coverage assessment is missing after the reply",
  );
  assert(
    replyCoverage.verdict === "COVERED",
    `unexpected coverage verdict: ${replyCoverage.verdict}`,
  );

  const replyDocuments = await db
    .select()
    .from(documents)
    .where(eq(documents.claimId, claimId));

  assert(
    replyDocuments.filter((document) => document.kind === "FRIENDLY_STATEMENT")
      .length === 1,
    "the client reply document was not stored exactly once",
  );

  const checklistAfterReply = await db
    .select()
    .from(checklistItems)
    .where(eq(checklistItems.claimId, claimId));
  const friendlyStatement = checklistAfterReply.find(
    (item) => item.itemKey === "FRIENDLY_STATEMENT",
  );

  assert(
    friendlyStatement?.status === "PRESENT",
    `expected friendly statement PRESENT, got ${friendlyStatement?.status}`,
  );
  assert(
    checklistAfterReply.every(
      (item) => !item.required || item.status === "PRESENT",
    ),
    "a required checklist item is still not present",
  );

  const replyEvents = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    replyEvents.some(
      (event) =>
        event.type === "CLIENT_REPLY_RECEIVED" && event.actor === actor,
    ),
    "missing CLIENT_REPLY_RECEIVED event with the advisor actor",
  );

  const replyAgain = await runEffect(
    simulateClientReply({
      claimId,
      actor,
      now: new Date(),
      limits: { maxFileBytes: 1024 * 1024, maxTotalBytes: 4 * 1024 * 1024 },
    }),
  );

  assert(
    replyAgain.status === "SKIPPED",
    `expected SKIPPED for a repeated reply, got ${replyAgain.status}`,
  );

  const replyDocumentsAgain = await db
    .select()
    .from(documents)
    .where(eq(documents.claimId, claimId));

  assert(
    replyDocumentsAgain.filter(
      (document) => document.kind === "FRIENDLY_STATEMENT",
    ).length === 1,
    "a repeated reply stored a second friendly statement",
  );
}

async function clientEmailRejectFlow() {
  const claimId = await createDemoClaimForSmoke("Smoke client email reject");

  await drainWorker("smoke-email-reject");

  const [approval] = await db
    .select()
    .from(approvals)
    .where(eq(approvals.claimId, claimId));

  assert(approval !== undefined, "client email approval is missing");

  const actor = "smoke-advisor@perito.pt";
  const reason = "Pedido ao cliente desnecessário para este caso.";

  const rejected = await runEffect(
    rejectClientEmail({
      claimId,
      approvalId: approval.id,
      reason,
      actor,
      now: new Date(),
    }),
  );

  assert(
    rejected.status === "REJECTED",
    `expected REJECTED, got ${rejected.status}`,
  );

  const [claimAfterReject] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    claimAfterReject?.state === "NEEDS_HUMAN",
    `expected NEEDS_HUMAN, got ${claimAfterReject?.state}`,
  );

  const [approvalAfter] = await db
    .select()
    .from(approvals)
    .where(eq(approvals.id, approval.id));

  assert(
    approvalAfter?.status === "REJECTED",
    "the approval was not marked REJECTED",
  );
  assert(
    approvalAfter?.reason === reason,
    "the rejection reason was not stored",
  );
  assert(
    approvalAfter?.decidedBy === actor,
    "the rejection actor was not recorded",
  );

  const outboxRows = await db
    .select()
    .from(outbox)
    .where(eq(outbox.claimId, claimId));

  assert(outboxRows.length === 0, "a rejected email wrote an outbox row");

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    events.some(
      (event) =>
        event.type === "CLIENT_EMAIL_REJECTED" && event.actor === actor,
    ),
    "missing CLIENT_EMAIL_REJECTED event with the advisor actor",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "DOCS_PENDING" &&
        event.payload.to === "NEEDS_HUMAN",
    ),
    "missing DOCS_PENDING -> NEEDS_HUMAN event",
  );

  const [escalation] = await db
    .select()
    .from(escalations)
    .where(eq(escalations.claimId, claimId));

  assert(
    escalation?.reason === "CLIENT_EMAIL_REJECTED",
    `unexpected escalation reason: ${escalation?.reason}`,
  );
  assert(escalation?.status === "OPEN", "the escalation is not open");

  const handoverBefore = await runEffect(listHandover(actor));
  assert(
    handoverBefore.open.some((item) => item.claimId === claimId),
    "the rejected email is missing from the handover queue",
  );

  const assigned = await runEffect(
    assignEscalation({
      claimId,
      escalationId: escalation.id,
      assignee: actor,
      actor,
      now: new Date(),
    }),
  );

  assert(assigned.status === "ASSIGNED", "the escalation was not assigned");

  const resumed = await runEffect(
    resolveEscalation({
      claimId,
      escalationId: escalation.id,
      action: "REDRAFT_EMAIL",
      note: "The client called the desk. Draft a shorter email.",
      actor,
      now: new Date(),
    }),
  );

  assert(
    resumed.status === "RESOLVED" && resumed.state === "DOCS_PENDING",
    `expected RESOLVED to DOCS_PENDING, got ${resumed.status}`,
  );

  const duplicate = await runEffect(
    resolveEscalation({
      claimId,
      escalationId: escalation.id,
      action: "REDRAFT_EMAIL",
      note: "A second click must not resume twice.",
      actor,
      now: new Date(),
    }),
  );

  assert(
    duplicate.status === "ALREADY_RESOLVED",
    `expected ALREADY_RESOLVED, got ${duplicate.status}`,
  );

  const [escalationAfter] = await db
    .select()
    .from(escalations)
    .where(eq(escalations.id, escalation.id));

  assert(
    escalationAfter?.status === "RESOLVED" &&
      escalationAfter.resolution === "REDRAFT_EMAIL",
    "the escalation resolution was not stored",
  );
  assert(escalationAfter?.resolvedBy === actor, "the resolver was not stored");

  await drainWorker("smoke-email-redraft");

  const redraftApprovals = await db
    .select()
    .from(approvals)
    .where(eq(approvals.claimId, claimId));

  assert(
    redraftApprovals.length === 2,
    `expected two email approvals, got ${redraftApprovals.length}`,
  );

  const pending = redraftApprovals.filter((row) => row.status === "PENDING");

  assert(
    pending.length === 1,
    "the redraft did not create one pending approval",
  );

  const keys = new Set(redraftApprovals.map((row) => row.idempotencyKey));
  assert(
    keys.has(`approval:EMAIL_SEND:${claimId}:1`),
    "the redraft did not use the numbered approval key",
  );

  const queue = await runEffect(listPendingApprovals());
  assert(
    queue.pending.filter((item) => item.claimId === claimId).length === 1,
    "the redraft is missing from the approvals queue",
  );

  const resumedEvents = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));
  assert(
    resumedEvents.some((event) => event.type === "ESCALATION_RESOLVED"),
    "missing ESCALATION_RESOLVED event",
  );
  assert(
    resumedEvents.some((event) => event.type === "ESCALATION_ASSIGNED"),
    "missing ESCALATION_ASSIGNED event",
  );
}

const SEEDED_CLIENT_ID = "11111111-1111-4111-8111-111111111111";
const SEEDED_POLICY_ID = "22222222-2222-4222-8222-222222222222";

async function createReadyCoverageClaim(input: {
  description: string;
  injury: string | null;
  includeClauses: boolean;
  skipClauses?: boolean;
}): Promise<string> {
  const claimId = randomUUID();
  const documentId = randomUUID();
  const now = new Date();

  await db.insert(claims).values({
    id: claimId,
    clientId: SEEDED_CLIENT_ID,
    policyId: SEEDED_POLICY_ID,
    state: "READY",
    claimType: "AUTO_COLLISION",
    summary: "Coverage smoke claim",
    version: 1,
  });

  await db.insert(documents).values({
    id: documentId,
    claimId,
    kind: "POLICY",
    filename: "policy.pdf",
    mime: "application/pdf",
    sizeBytes: 1,
    storageKey: `${claimId}/${documentId}.pdf`,
    pageCount: 1,
    extractionStatus: "READY",
    createdAt: now,
  });

  if (input.includeClauses) {
    await db.insert(policyClauses).values([
      {
        id: randomUUID(),
        claimId,
        policyId: SEEDED_POLICY_ID,
        documentId,
        clauseRef: "4.2",
        title: "Franchise",
        coverageTopic: "FRANCHISE",
        pageNumber: 1,
        quote: "A franquia de 300 EUR aplica-se a cada sinistro de colisão.",
        confidence: 92,
        createdAt: now,
      },
      {
        id: randomUUID(),
        claimId,
        policyId: SEEDED_POLICY_ID,
        documentId,
        clauseRef: "5.1",
        title: "Notification deadline",
        coverageTopic: "NOTIFICATION_DEADLINE",
        pageNumber: 1,
        quote: "A segurada deve comunicar o sinistro no prazo de oito dias.",
        confidence: 92,
        createdAt: now,
      },
      {
        id: randomUUID(),
        claimId,
        policyId: SEEDED_POLICY_ID,
        documentId,
        clauseRef: "6.1",
        title: "Exclusion",
        coverageTopic: "EXCLUSION",
        pageNumber: 2,
        quote:
          "Excluem-se os danos causados por condutor sem carta de condução válida.",
        confidence: 92,
        createdAt: now,
      },
      {
        id: randomUUID(),
        claimId,
        policyId: SEEDED_POLICY_ID,
        documentId,
        clauseRef: "8.1",
        title: "Coverage",
        coverageTopic: "COVERAGE",
        pageNumber: 2,
        quote:
          "Cobertura territorial: o contrato cobre danos próprios em Portugal continental.",
        confidence: 92,
        createdAt: now,
      },
    ]);
  }

  const facts: Array<{ field: string; value: string | null }> = [
    { field: "description", value: input.description },
  ];

  if (input.injury !== null) {
    facts.push({ field: "injury", value: input.injury });
  }

  await db.insert(extractions).values(
    facts.map((fact) => ({
      id: randomUUID(),
      claimId,
      documentId: null,
      pageNumber: null,
      field: fact.field,
      value: fact.value,
      confidence: 95,
      quote: null,
      createdAt: now,
    })),
  );

  if (input.skipClauses === true) {
    await db.transaction(async (tx) => {
      await appendCaseEvents(tx, [
        {
          id: randomUUID(),
          claimId,
          actor: "worker",
          type: "POLICY_CLAUSES_SKIPPED",
          payload: { reason: "NO_POLICY_TEXT" },
          createdAt: now,
        },
      ]);
    });
  }

  createdClaimIds.push(claimId);

  return claimId;
}

async function enqueueCoverage(claimId: string): Promise<void> {
  await runEffect(
    enqueueJob({
      step: "assess-coverage",
      payload: { claimId },
      idempotencyKey: `assess-coverage:${claimId}:smoke:${randomUUID()}`,
      now: new Date(),
    }),
  );

  await drainWorker("smoke-coverage");
}

async function coverageEscalatesOnInjury() {
  const claimId = await createReadyCoverageClaim({
    description: "Colisão traseira com danos na frente do veículo.",
    injury: "true",
    includeClauses: true,
  });

  await enqueueCoverage(claimId);

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));
  const [escalation] = await db
    .select()
    .from(escalations)
    .where(eq(escalations.claimId, claimId));
  const [assessment] = await db
    .select()
    .from(coverageAssessments)
    .where(eq(coverageAssessments.claimId, claimId));
  const [run] = await db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.claimId, claimId));

  assert(
    claimRow?.state === "NEEDS_HUMAN",
    `expected NEEDS_HUMAN, got ${claimRow?.state}`,
  );
  assert(
    escalation?.reason === "INJURY",
    `unexpected reason: ${escalation?.reason}`,
  );
  assert(
    assessment === undefined,
    "the injury case wrote a coverage assessment",
  );
  assert(run?.kind === "COVERAGE", `unexpected run kind: ${run?.kind}`);
  assert(run?.status === "ESCALATED", `unexpected run status: ${run?.status}`);

  const calls = await db
    .select()
    .from(llmCalls)
    .where(eq(llmCalls.runId, run.id));

  assert(calls.length === 0, "the injury case called the model");

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    events.some((event) => event.type === "COVERAGE_ESCALATED"),
    "missing COVERAGE_ESCALATED event",
  );
}

async function coverageEscalatesOnExclusion() {
  const claimId = await createReadyCoverageClaim({
    description: "Colisão com condutor sem carta de condução.",
    injury: "false",
    includeClauses: true,
  });

  await enqueueCoverage(claimId);

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));
  const [escalation] = await db
    .select()
    .from(escalations)
    .where(eq(escalations.claimId, claimId));
  const [assessment] = await db
    .select()
    .from(coverageAssessments)
    .where(eq(coverageAssessments.claimId, claimId));

  assert(
    claimRow?.state === "NEEDS_HUMAN",
    `expected NEEDS_HUMAN, got ${claimRow?.state}`,
  );
  assert(
    escalation?.reason === "COVERAGE_EXCLUSION",
    `unexpected reason: ${escalation?.reason}`,
  );
  assert(
    assessment?.verdict === "NOT_COVERED",
    `unexpected verdict: ${assessment?.verdict}`,
  );

  const rows = await db
    .select()
    .from(coverageAssessmentClauses)
    .where(eq(coverageAssessmentClauses.assessmentId, assessment.id));

  assert(
    rows.some((row) => row.clauseRef === "6.1" && row.role === "EXCLUSION"),
    "the exclusion clause was not stored",
  );

  const [run] = await db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.claimId, claimId));
  const calls = await db
    .select()
    .from(llmCalls)
    .where(eq(llmCalls.runId, run.id));

  assert(run?.status === "ESCALATED", `unexpected run status: ${run?.status}`);
  assert(calls.length >= 1, "the exclusion case did not call the model");
}

async function coverageEscalatesWhenClausesAreMissing() {
  const claimId = await createReadyCoverageClaim({
    description: "Colisão traseira sem danos pessoais.",
    injury: "false",
    includeClauses: false,
    skipClauses: true,
  });

  await enqueueCoverage(claimId);

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));
  const [escalation] = await db
    .select()
    .from(escalations)
    .where(eq(escalations.claimId, claimId));
  const [assessment] = await db
    .select()
    .from(coverageAssessments)
    .where(eq(coverageAssessments.claimId, claimId));

  assert(
    claimRow?.state === "NEEDS_HUMAN",
    `expected NEEDS_HUMAN, got ${claimRow?.state}`,
  );
  assert(
    escalation?.reason === "COVERAGE_NO_CLAUSES",
    `unexpected reason: ${escalation?.reason}`,
  );
  assert(assessment === undefined, "the no-clause case wrote an assessment");
}

const CLAIM_FORM_TEMPLATE = path.resolve(
  "assets",
  "claim-form",
  "atlantica-auto-claim-form.pdf",
);

let submissionSmokeClaimId: string | null = null;

const SEEDED_HANDOVER_CASES = [
  {
    claimId: "55555555-5555-4555-8555-555555555551",
    reason: "INJURY",
  },
  {
    claimId: "55555555-5555-4555-8555-555555555552",
    reason: "COVERAGE_EXCLUSION",
  },
  {
    claimId: "55555555-5555-4555-8555-555555555553",
    reason: "UNMATCHED_POLICY",
  },
  {
    claimId: "55555555-5555-4555-8555-555555555554",
    reason: "PROMPT_INJECTION",
  },
] as const;

async function handoverQueueListsSeededCases() {
  await drainWorker("smoke-handover-seed");

  const queue = await runEffect(listHandover("smoke-advisor@perito.pt"));

  for (const seeded of SEEDED_HANDOVER_CASES) {
    const item = queue.open.find((entry) => entry.claimId === seeded.claimId);

    assert(
      item !== undefined,
      `seeded case ${seeded.claimId} is missing from the handover queue`,
    );
    assert(
      item.reason === seeded.reason,
      `expected ${seeded.reason}, got ${item.reason}`,
    );
    assert(
      item.recommendedAction.length > 10,
      "the seeded case has no recommended action",
    );
    assert(item.evidence.length > 0, "the seeded case has no evidence links");
  }

  const overview = await runEffect(getDeskOverview());

  assert(
    overview.openEscalations >= SEEDED_HANDOVER_CASES.length,
    `expected at least ${SEEDED_HANDOVER_CASES.length} open escalations, got ${overview.openEscalations}`,
  );
}

async function assignPolicyResumesUnmatchedClaim() {
  const claimId = await createReadyCoverageClaim({
    description: "Colisão num parque de estacionamento.",
    injury: "false",
    includeClauses: false,
  });
  const actor = "smoke-advisor@perito.pt";

  await db
    .update(claims)
    .set({ policyId: null, clientId: null })
    .where(eq(claims.id, claimId));
  await runEffect(
    transitionClaim(claimId, "NEEDS_HUMAN", "worker", new Date()),
  );

  const escalationId = randomUUID();
  const now = new Date();

  await db.insert(escalations).values({
    id: escalationId,
    claimId,
    reason: "UNMATCHED_POLICY",
    detail: "The policy number is not in the policy book.",
    status: "OPEN",
    assignedTo: null,
    createdAt: now,
    updatedAt: now,
  });

  const result = await runEffect(
    resolveEscalation({
      claimId,
      escalationId,
      action: "ASSIGN_POLICY",
      policyId: SEEDED_POLICY_ID,
      note: "The client confirmed the policy over the phone.",
      actor,
      now: new Date(),
    }),
  );

  assert(
    result.status === "RESOLVED" && result.state === "MATCHED",
    `expected RESOLVED to MATCHED, got ${result.status}`,
  );

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    claimRow?.policyId === SEEDED_POLICY_ID,
    "the assigned policy was not stored",
  );
  assert(
    claimRow?.policyMatchMethod === "ADVISOR",
    `expected ADVISOR, got ${claimRow?.policyMatchMethod}`,
  );

  const followUp = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.claimId, claimId), eq(jobs.status, "PENDING")));
  const keys = followUp.map((job) => job.idempotencyKey);

  assert(
    keys.includes(`extract-policy-clauses:${claimId}:resume:${escalationId}`),
    "missing the resumed clause job",
  );
  assert(
    keys.includes(`check-documents:${claimId}:resume:${escalationId}`),
    "missing the resumed checklist job",
  );

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    events.some((event) => event.type === "ESCALATION_RESOLVED"),
    "missing ESCALATION_RESOLVED event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "NEEDS_HUMAN" &&
        event.payload.to === "MATCHED",
    ),
    "missing NEEDS_HUMAN -> MATCHED event",
  );

  const detail = await runEffect(getClaimDetail(claimId));
  assert(
    detail?.policyMatch.matchedBy === "ADVISOR",
    "the policy card lost the advisor match",
  );
}

async function coverageOverrideResumesAndFillsTheForm() {
  const claimId = await createReadyCoverageClaim({
    description: "Colisão com condutor sem carta de condução válida.",
    injury: "false",
    includeClauses: true,
  });
  const actor = "smoke-advisor@perito.pt";
  const escalationId = randomUUID();
  const now = new Date();

  await runEffect(transitionClaim(claimId, "NEEDS_HUMAN", "worker", now));

  await db.insert(escalations).values({
    id: escalationId,
    claimId,
    reason: "COVERAGE_EXCLUSION",
    detail: "The claim matches exclusion clause 6.1.",
    status: "OPEN",
    assignedTo: null,
    createdAt: now,
    updatedAt: now,
  });

  const result = await runEffect(
    resolveEscalation({
      claimId,
      escalationId,
      action: "OVERRIDE_COVERAGE",
      note: "The exclusion clause does not apply. The driver held a licence.",
      actor,
      now: new Date(),
    }),
  );

  assert(
    result.status === "RESOLVED" && result.state === "COVERAGE_CHECKED",
    `expected RESOLVED to COVERAGE_CHECKED, got ${result.status}`,
  );

  await drainWorker("smoke-handover-override");

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    claimRow?.state === "COVERAGE_CHECKED" || claimRow?.state === "FORM_FILLED",
    `expected the form step to run, got ${claimRow?.state}`,
  );

  const assessments = await db
    .select()
    .from(coverageAssessments)
    .where(eq(coverageAssessments.claimId, claimId));

  assert(assessments.length === 0, "the override wrote a coverage assessment");

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    events.some((event) => event.type === "COVERAGE_OVERRIDDEN"),
    "missing COVERAGE_OVERRIDDEN event",
  );
  assert(
    events.some((event) => event.type === "CLAIM_FORM_FILLED"),
    "the form step did not run after the override",
  );

  const detail = await runEffect(getClaimDetail(claimId));

  assert(
    detail?.coverage.status === "OVERRIDDEN",
    `expected OVERRIDDEN, got ${detail?.coverage.status}`,
  );
  assert(
    detail?.form.document !== null,
    "the override did not produce a claim form",
  );
  assert(
    detail?.escalation?.status === "RESOLVED",
    "the resolved escalation is not visible on the claim",
  );
}

async function createFormFilledClaimForSmoke(
  emailSubject: string,
): Promise<string> {
  const claimId = await createCompletePacketForSmoke(emailSubject);

  await drainWorker("smoke-submission-form");

  const saved = await runEffect(
    saveClaimFormInputs({
      claimId,
      values: {
        eventDateTime: "2026-01-12 14:30",
        eventPlace: "Avenida da Liberdade, Lisboa",
      },
      actor: "smoke-advisor@perito.pt",
      now: new Date(),
    }),
  );

  assert(saved.status === "QUEUED", `expected QUEUED, got ${saved.status}`);

  await drainWorker("smoke-submission-form-inputs");

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    claimRow?.state === "FORM_FILLED",
    `expected FORM_FILLED, got ${claimRow?.state}`,
  );

  return claimId;
}

async function createAwaitingSubmissionClaim(input: {
  policyId: string | null;
  writeForm: boolean;
}): Promise<{ claimId: string; approvalId: string; submissionId: string }> {
  const claimId = randomUUID();
  const approvalId = randomUUID();
  const submissionId = randomUUID();
  const documentId = randomUUID();
  const now = new Date();
  const bytes = await readFile(CLAIM_FORM_TEMPLATE);
  const storageKey = `${claimId}/claim-form.pdf`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  await db.insert(claims).values({
    id: claimId,
    state: "AWAITING_APPROVAL",
    claimType: "AUTO_COLLISION",
    policyId: input.policyId,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  createdClaimIds.push(claimId);

  if (input.writeForm) {
    await mkdir(path.join(uploadRoot, claimId), { recursive: true });
    await writeFile(path.join(uploadRoot, claimId, "claim-form.pdf"), bytes);
  }

  await db.insert(documents).values({
    id: documentId,
    claimId,
    kind: "CLAIM_FORM",
    filename: "atlantica-claim-form.pdf",
    mime: "application/pdf",
    sizeBytes: bytes.byteLength,
    storageKey,
    pageCount: 1,
    extractionStatus: "READY",
    createdAt: now,
  });

  await db.insert(approvals).values({
    id: approvalId,
    claimId,
    type: "CLAIM_SUBMIT",
    status: "APPROVED",
    payload: {
      documentId,
      storageKey,
      sha256,
      templateVersion: "atlantica-auto-claim-form/v1",
      fieldCount: 10,
    },
    idempotencyKey: `approval:CLAIM_SUBMIT:${claimId}`,
    decidedBy: "smoke-advisor@perito.pt",
    decidedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(submissions).values({
    id: submissionId,
    claimId,
    approvalId,
    gateway: "mock",
    status: "PENDING",
    idempotencyKey: `insurer-submit:${claimId}`,
    formDocumentId: documentId,
    formSha256: sha256,
    simulateOutage: false,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  });

  await runEffect(
    enqueueJob({
      step: "submit-claim",
      claimId,
      payload: { claimId },
      idempotencyKey: `submit-claim:${claimId}`,
      maxAttempts: 3,
      now,
    }),
  );

  return { claimId, approvalId, submissionId };
}

async function submissionApprovalGatesTheRow() {
  const claimId = await createFormFilledClaimForSmoke("Smoke submission gate");
  const actor = "smoke-advisor@perito.pt";

  const before = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));
  const jobsBefore = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.claimId, claimId), eq(jobs.step, "submit-claim")));

  assert(before.length === 0, "a submission row exists before approval");
  assert(jobsBefore.length === 0, "a submission job exists before approval");

  const requested = await runEffect(
    requestSubmissionApproval({ claimId, actor, now: new Date() }),
  );

  assert(
    requested.status === "REQUESTED",
    `expected REQUESTED, got ${requested.status}`,
  );

  const afterRequest = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));
  const jobsAfterRequest = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.claimId, claimId), eq(jobs.step, "submit-claim")));
  const [claimAfterRequest] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));

  assert(
    afterRequest.length === 0,
    "the request created a submission row before approval",
  );
  assert(
    jobsAfterRequest.length === 0,
    "the request created a submission job before approval",
  );
  assert(
    claimAfterRequest?.state === "AWAITING_APPROVAL",
    `expected AWAITING_APPROVAL, got ${claimAfterRequest?.state}`,
  );

  const [approval] = await db
    .select()
    .from(approvals)
    .where(
      and(eq(approvals.claimId, claimId), eq(approvals.type, "CLAIM_SUBMIT")),
    );

  assert(approval !== undefined, "the submission approval is missing");
  assert(
    approval.status === "PENDING",
    `expected PENDING, got ${approval.status}`,
  );
  assert(
    typeof approval.payload.sha256 === "string" &&
      approval.payload.sha256.length === 64,
    "the approval payload has no form hash",
  );

  let rejected = false;

  try {
    await runEffect(
      approveSubmission({
        claimId: randomUUID(),
        approvalId: approval.id,
        simulateOutage: false,
        actor,
        now: new Date(),
      }),
    );
  } catch {
    rejected = true;
  }

  assert(rejected, "the approval decision accepted a mismatched claim");

  const approved = await runEffect(
    approveSubmission({
      claimId,
      approvalId: approval.id,
      simulateOutage: false,
      actor,
      now: new Date(),
    }),
  );

  assert(
    approved.status === "APPROVED",
    `expected APPROVED, got ${approved.status}`,
  );

  const rows = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));
  const submissionJobs = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.claimId, claimId), eq(jobs.step, "submit-claim")));

  assert(rows.length === 1, `expected 1 submission, got ${rows.length}`);
  assert(
    rows[0]?.status === "PENDING",
    `expected PENDING, got ${rows[0]?.status}`,
  );
  assert(
    rows[0]?.attempts === 0,
    `expected 0 attempts, got ${rows[0]?.attempts}`,
  );
  assert(
    submissionJobs.length === 1,
    `expected 1 job, got ${submissionJobs.length}`,
  );
  assert(
    submissionJobs[0]?.maxAttempts === 3,
    "the job has the wrong max attempts",
  );
  assert(submissionJobs[0]?.status === "PENDING", "the job is not pending");

  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    events.some((event) => event.type === "CLAIM_SUBMIT_REQUESTED"),
    "missing CLAIM_SUBMIT_REQUESTED event",
  );
  assert(
    events.some((event) => event.type === "CLAIM_SUBMIT_APPROVED"),
    "missing CLAIM_SUBMIT_APPROVED event",
  );
  assert(
    !events.some((event) => event.type === "SUBMISSION_SUCCEEDED"),
    "the approval submitted the claim without the worker",
  );
}

async function submissionForcedOutageRetriesOnce() {
  const claimId = await createFormFilledClaimForSmoke(
    "Smoke submission outage",
  );
  const actor = "smoke-advisor@perito.pt";

  submissionSmokeClaimId = claimId;

  const requested = await runEffect(
    requestSubmissionApproval({ claimId, actor, now: new Date() }),
  );

  assert(
    requested.status === "REQUESTED",
    `expected REQUESTED, got ${requested.status}`,
  );

  const approved = await runEffect(
    approveSubmission({
      claimId,
      approvalId: requested.approvalId,
      simulateOutage: true,
      actor,
      now: new Date(),
    }),
  );

  assert(
    approved.status === "APPROVED",
    `expected APPROVED, got ${approved.status}`,
  );

  await drainWorker("smoke-submission-outage");

  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));
  const [row] = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.claimId, claimId), eq(jobs.step, "submit-claim")));
  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    claimRow?.state === "SUBMITTED",
    `expected SUBMITTED, got ${claimRow?.state}`,
  );
  assert(row?.status === "SUBMITTED", `expected SUBMITTED, got ${row?.status}`);
  assert(row?.attempts === 2, `expected 2 attempts, got ${row?.attempts}`);
  assert(
    row?.reference?.startsWith("ATL-") === true,
    `unexpected reference: ${row?.reference}`,
  );
  assert(row?.submittedAt !== null, "the receipt has no submitted_at");
  assert(row?.gateway === "mock", `unexpected gateway: ${row?.gateway}`);
  assert(job?.status === "COMPLETED", `expected COMPLETED, got ${job?.status}`);
  assert(job?.attempts === 2, `expected 2 job attempts, got ${job?.attempts}`);
  assert(
    events.filter((event) => event.type === "SUBMISSION_ATTEMPT").length === 2,
    "expected 2 SUBMISSION_ATTEMPT events",
  );
  assert(
    events.filter((event) => event.type === "SUBMISSION_RETRY").length === 1,
    "expected 1 SUBMISSION_RETRY event",
  );
  assert(
    events.filter((event) => event.type === "SUBMISSION_SUCCEEDED").length ===
      1,
    "expected 1 SUBMISSION_SUCCEEDED event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "AWAITING_APPROVAL" &&
        event.payload.to === "SUBMITTED",
    ),
    "missing AWAITING_APPROVAL -> SUBMITTED event",
  );

  const audit = await runEffect(getClaimAudit(claimId));

  assert(audit !== null, "submission claim audit is missing");
  assert(
    audit.status === "VERIFIED",
    `expected a verified audit chain, got ${audit.status}`,
  );
}

async function submissionDuplicateJobIsNoOp() {
  assert(
    submissionSmokeClaimId !== null,
    "the submission smoke claim is missing",
  );

  const claimId = submissionSmokeClaimId;
  const [before] = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));

  assert(before !== undefined, "the submission row is missing");

  const duplicateKey = `smoke-submission-duplicate-${randomUUID()}`;

  await runEffect(
    enqueueJob({
      step: "submit-claim",
      claimId,
      payload: { claimId },
      idempotencyKey: duplicateKey,
      maxAttempts: 3,
      now: new Date(),
    }),
  );

  await drainWorker("smoke-submission-duplicate");

  const [duplicateJob] = await db
    .select()
    .from(jobs)
    .where(eq(jobs.idempotencyKey, duplicateKey));
  const rows = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));
  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(
    duplicateJob?.status === "COMPLETED",
    `expected COMPLETED, got ${duplicateJob?.status}`,
  );
  assert(rows.length === 1, `expected 1 submission, got ${rows.length}`);
  assert(
    rows[0]?.reference === before.reference,
    "the duplicate changed the receipt reference",
  );
  assert(
    rows[0]?.attempts === before.attempts,
    "the duplicate added a submission attempt",
  );
  assert(
    events.filter((event) => event.type === "SUBMISSION_SUCCEEDED").length ===
      1,
    "the duplicate wrote a second success event",
  );
}

async function submissionRejectsNonRetryable() {
  const { claimId } = await createAwaitingSubmissionClaim({
    policyId: null,
    writeForm: true,
  });

  await drainWorker("smoke-submission-400");

  const [row] = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));
  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.claimId, claimId), eq(jobs.step, "submit-claim")));
  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(row?.status === "FAILED", `expected FAILED, got ${row?.status}`);
  assert(row?.attempts === 1, `expected 1 attempt, got ${row?.attempts}`);
  assert(
    row?.lastError?.includes("400") === true,
    `unexpected last error: ${row?.lastError}`,
  );
  assert(
    claimRow?.state === "NEEDS_HUMAN",
    `expected NEEDS_HUMAN, got ${claimRow?.state}`,
  );
  assert(job?.status === "DEAD", `expected DEAD, got ${job?.status}`);
  assert(job?.attempts === 1, `expected 1 job attempt, got ${job?.attempts}`);
  assert(
    events.some(
      (event) =>
        event.type === "SUBMISSION_FAILED" &&
        event.payload.reason === "INSURER_REJECTED",
    ),
    "missing INSURER_REJECTED failure event",
  );

  const [failureEscalation] = await db
    .select()
    .from(escalations)
    .where(eq(escalations.claimId, claimId));

  assert(
    failureEscalation?.reason === "SUBMISSION_FAILED",
    `unexpected escalation: ${failureEscalation?.reason}`,
  );

  const actor = "smoke-advisor@perito.pt";
  const resolved = await runEffect(
    resolveEscalation({
      claimId,
      escalationId: failureEscalation.id,
      action: "REVISE_SUBMISSION",
      note: "The policy number was missing. It is now on the claim.",
      actor,
      now: new Date(),
    }),
  );

  assert(
    resolved.status === "RESOLVED" && resolved.state === "FORM_FILLED",
    `expected RESOLVED to FORM_FILLED, got ${resolved.status}`,
  );

  await db
    .update(claims)
    .set({ policyId: SEEDED_POLICY_ID })
    .where(eq(claims.id, claimId));

  const requestedAgain = await runEffect(
    requestSubmissionApproval({ claimId, actor, now: new Date() }),
  );

  assert(
    requestedAgain.status === "REQUESTED",
    `expected REQUESTED, got ${requestedAgain.status}`,
  );

  const approvalRows = await db
    .select()
    .from(approvals)
    .where(
      and(eq(approvals.claimId, claimId), eq(approvals.type, "CLAIM_SUBMIT")),
    );
  const pendingApproval = approvalRows.find(
    (approval) => approval.status === "PENDING",
  );

  assert(approvalRows.length === 2, "the resubmission did not add an approval");
  assert(
    pendingApproval?.idempotencyKey === `approval:CLAIM_SUBMIT:${claimId}:1`,
    `unexpected approval key: ${pendingApproval?.idempotencyKey}`,
  );

  const approvedAgain = await runEffect(
    approveSubmission({
      claimId,
      approvalId: pendingApproval.id,
      simulateOutage: false,
      actor,
      now: new Date(),
    }),
  );

  assert(
    approvedAgain.status === "APPROVED",
    `expected APPROVED, got ${approvedAgain.status}`,
  );
  assert(
    approvedAgain.submissionId === row.id,
    "the resubmission created a second submission row",
  );

  await drainWorker("smoke-submission-resubmit");

  const [resubmitted] = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));

  assert(
    resubmitted?.id === row.id,
    "the resubmission replaced the submission row",
  );
  assert(
    resubmitted?.status === "SUBMITTED",
    `expected SUBMITTED, got ${resubmitted?.status}`,
  );
  assert(
    resubmitted?.idempotencyKey ===
      `insurer-submit:${claimId}:${pendingApproval.id}`,
    `unexpected resubmission key: ${resubmitted?.idempotencyKey}`,
  );
  assert(
    typeof resubmitted?.reference === "string" &&
      resubmitted.reference.length > 0,
    "the resubmission has no receipt",
  );
}

async function submissionMissingFormFailsTerminal() {
  const { claimId } = await createAwaitingSubmissionClaim({
    policyId: SEEDED_POLICY_ID,
    writeForm: false,
  });

  await drainWorker("smoke-submission-missing-form");

  const [row] = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));
  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.claimId, claimId), eq(jobs.step, "submit-claim")));
  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(row?.status === "FAILED", `expected FAILED, got ${row?.status}`);
  assert(
    claimRow?.state === "NEEDS_HUMAN",
    `expected NEEDS_HUMAN, got ${claimRow?.state}`,
  );
  assert(job?.status === "DEAD", `expected DEAD, got ${job?.status}`);
  assert(
    events.some(
      (event) =>
        event.type === "SUBMISSION_FAILED" &&
        event.payload.reason === "FORM_READ_FAILED",
    ),
    "missing FORM_READ_FAILED event",
  );
}

async function submissionRejectWritesNoRow() {
  const claimId = await createFormFilledClaimForSmoke(
    "Smoke submission reject",
  );
  const actor = "smoke-advisor@perito.pt";
  const reason = "Franquia por confirmar com o cliente.";

  const requested = await runEffect(
    requestSubmissionApproval({ claimId, actor, now: new Date() }),
  );

  assert(
    requested.status === "REQUESTED",
    `expected REQUESTED, got ${requested.status}`,
  );

  const rejected = await runEffect(
    rejectSubmission({
      claimId,
      approvalId: requested.approvalId,
      reason,
      actor,
      now: new Date(),
    }),
  );

  assert(
    rejected.status === "REJECTED",
    `expected REJECTED, got ${rejected.status}`,
  );

  const rows = await db
    .select()
    .from(submissions)
    .where(eq(submissions.claimId, claimId));
  const submissionJobs = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.claimId, claimId), eq(jobs.step, "submit-claim")));
  const [claimRow] = await db
    .select()
    .from(claims)
    .where(eq(claims.id, claimId));
  const [approval] = await db
    .select()
    .from(approvals)
    .where(eq(approvals.id, requested.approvalId));
  const events = await db
    .select()
    .from(caseEvents)
    .where(eq(caseEvents.claimId, claimId));

  assert(rows.length === 0, "a rejected submission wrote a row");
  assert(submissionJobs.length === 0, "a rejected submission wrote a job");
  assert(
    claimRow?.state === "NEEDS_HUMAN",
    `expected NEEDS_HUMAN, got ${claimRow?.state}`,
  );
  assert(approval?.status === "REJECTED", "the approval was not rejected");
  assert(approval?.reason === reason, "the rejection reason was not stored");
  assert(
    events.some((event) => event.type === "CLAIM_SUBMIT_REJECTED"),
    "missing CLAIM_SUBMIT_REJECTED event",
  );
  assert(
    events.some(
      (event) =>
        event.type === "CLAIM_STATE_CHANGED" &&
        event.payload.from === "AWAITING_APPROVAL" &&
        event.payload.to === "NEEDS_HUMAN",
    ),
    "missing AWAITING_APPROVAL -> NEEDS_HUMAN event",
  );
}

async function evalClaimIsHiddenFromTheClaimsList() {
  const claimId = await createDemoClaimForSmoke("Smoke eval claim", {
    isEval: true,
  });

  const summaries = await runEffect(listClaims());

  assert(
    !summaries.some((summary) => summary.id === claimId),
    "the eval claim leaked into the claims list",
  );

  const detail = await runEffect(getClaimDetail(claimId));

  assert(detail !== null, "the eval claim detail is missing");
  assert(detail.isEval === true, "the eval claim detail lost isEval");

  await db.delete(jobs).where(eq(jobs.claimId, claimId));
}

const SEEDED_DEMO_CLAIM_ID = "33333333-3333-4333-8333-333333333333";

async function demoResetRestoresTheWorkspace() {
  const nonEvalBefore = await db
    .select({ id: claims.id })
    .from(claims)
    .where(eq(claims.isEval, false));
  const evalBefore = await db
    .select({ id: claims.id })
    .from(claims)
    .where(eq(claims.isEval, true));

  const first = await runEffect(
    resetDemoData({
      actor: "smoke",
      now: new Date("2026-11-30T09:00:00.000Z"),
    }),
  );

  assert(
    first.claimsDeleted === nonEvalBefore.length,
    `expected ${nonEvalBefore.length} deleted claims, got ${first.claimsDeleted}`,
  );
  assert(
    first.evalClaimsKept === evalBefore.length,
    `expected ${evalBefore.length} kept eval claims, got ${first.evalClaimsKept}`,
  );

  const nonEvalAfter = await db
    .select({ id: claims.id, state: claims.state })
    .from(claims)
    .where(eq(claims.isEval, false));

  assert(
    nonEvalAfter.length === 5,
    `expected the 5 seeded claims, got ${nonEvalAfter.length}`,
  );

  const seededClaim = nonEvalAfter.find(
    (claim) => claim.id === SEEDED_DEMO_CLAIM_ID,
  );

  assert(seededClaim !== undefined, "the seeded demo claim is missing");
  assert(
    seededClaim.state === "RECEIVED",
    `expected RECEIVED, got ${seededClaim.state}`,
  );

  const evalAfter = await db
    .select({ id: claims.id })
    .from(claims)
    .where(eq(claims.isEval, true));

  assert(
    evalAfter.length === evalBefore.length,
    "the reset deleted an eval claim",
  );

  const leftoverOutbox = await db
    .select({ id: outbox.id })
    .from(outbox)
    .innerJoin(claims, eq(outbox.claimId, claims.id))
    .where(eq(claims.isEval, false));

  assert(leftoverOutbox.length === 0, "an outbox row survived the reset");

  const seedDefinition = JSON.parse(
    readFileSync("scripts/demo-seed.json", "utf8"),
  ) as { claims: Array<{ claimId: string }> };
  const seededClaimIds = new Set(
    seedDefinition.claims.map((event) => event.claimId),
  );

  const leftoverDocuments = await db
    .select({
      id: documents.id,
      claimId: documents.claimId,
      kind: documents.kind,
    })
    .from(documents)
    .innerJoin(claims, eq(documents.claimId, claims.id))
    .where(eq(claims.isEval, false));
  const strayDocuments = leftoverDocuments.filter(
    (document) => !seededClaimIds.has(document.claimId),
  );

  assert(
    strayDocuments.length === 0,
    `a document from a deleted claim survived the reset: ${strayDocuments
      .map((document) => document.id)
      .join(", ")}`,
  );
  assert(
    leftoverDocuments.every(
      (document) =>
        document.kind !== "CLAIM_FORM" &&
        document.kind !== "FRIENDLY_STATEMENT",
    ),
    "a generated document survived the reset",
  );

  const leftoverSubmissions = await db
    .select({ id: submissions.id })
    .from(submissions)
    .innerJoin(claims, eq(submissions.claimId, claims.id))
    .where(eq(claims.isEval, false));

  assert(leftoverSubmissions.length === 0, "a submission survived the reset");

  const audit = await runEffect(getClaimAudit(SEEDED_DEMO_CLAIM_ID));

  assert(audit !== null, "the seeded claim audit is missing");
  assert(audit.status === "VERIFIED", `expected VERIFIED, got ${audit.status}`);

  const evalIds = new Set(evalAfter.map((claim) => claim.id));
  const uploadEntries = await readdir(uploadRoot).catch(() => [] as string[]);

  for (const entry of uploadEntries) {
    assert(
      evalIds.has(entry),
      `leftover upload directory after the reset: ${entry}`,
    );
  }

  const second = await runEffect(
    resetDemoData({
      actor: "smoke",
      now: new Date("2026-11-30T09:00:00.000Z"),
    }),
  );

  assert(
    second.claimsDeleted === 5,
    `second reset deleted ${second.claimsDeleted} claims`,
  );

  const seededAgain = await db
    .select({ id: claims.id })
    .from(claims)
    .where(eq(claims.id, SEEDED_DEMO_CLAIM_ID));

  assert(seededAgain.length === 1, "the second reset did not restore the seed");
}

const cases: readonly [string, () => Promise<void>][] = [
  [
    "broken PDF dead-letters and the worker survives",
    brokenPdfDeadLettersAndWorkerSurvives,
  ],
  ["echo completes", echoCompletes],
  ["fail retries then dead-letters", failRetriesThenDeadLetters],
  ["terminal failure dead-letters immediately", terminalFailureDeadLetters],
  ["expired lease is reclaimed", expiredLeaseIsReclaimed],
  ["restart resumes queued work", restartResumesQueuedWork],
  ["two workers do not duplicate", twoWorkersDoNotDuplicate],
  ["claim transition writes a case event", claimTransitionWritesCaseEvent],
  [
    "audit chain detects tampering and tail deletion",
    auditChainDetectsTampering,
  ],
  ["enqueue is idempotent", enqueueIsIdempotent],
  [
    "demo packet matches, cites clauses and flags missing documents",
    demoPacketMatchesAndCitesClauses,
  ],
  [
    "complete packet moves the checklist to coverage checked",
    completePacketMovesChecklistToCoverageChecked,
  ],
  [
    "client email approval sends exactly one outbox row and the reply resumes to coverage",
    clientEmailApprovalAndReplyFlow,
  ],
  ["client email rejection hands the claim to a human", clientEmailRejectFlow],
  [
    "claim form fills from the case record and asks for advisor input",
    claimFormFillsFromTheRecord,
  ],
  [
    "claim form advisor input completes the form and moves to form filled",
    claimFormAdvisorInputCompletesTheForm,
  ],
  ["claim form fill is idempotent", claimFormFillIsIdempotent],
  ["claim form file is claim scoped", claimFormFileIsClaimScoped],
  [
    "eval claims stay out of the claims list but keep drill-down",
    evalClaimIsHiddenFromTheClaimsList,
  ],
  ["coverage escalates on an injury", coverageEscalatesOnInjury],
  ["coverage escalates on an exclusion match", coverageEscalatesOnExclusion],
  [
    "coverage escalates when no policy clauses can be cited",
    coverageEscalatesWhenClausesAreMissing,
  ],
  [
    "handover queue lists the seeded adversarial cases",
    handoverQueueListsSeededCases,
  ],
  [
    "assigning a policy resumes an unmatched claim",
    assignPolicyResumesUnmatchedClaim,
  ],
  [
    "a coverage override resumes the claim and fills the form",
    coverageOverrideResumesAndFillsTheForm,
  ],
  [
    "submission approval gates the row and the job",
    submissionApprovalGatesTheRow,
  ],
  [
    "submission forced outage retries once and writes one receipt",
    submissionForcedOutageRetriesOnce,
  ],
  ["submission duplicate job is a no-op", submissionDuplicateJobIsNoOp],
  [
    "submission non-retryable 400 dead-letters, then a revised submission reuses the row",
    submissionRejectsNonRetryable,
  ],
  [
    "submission missing form fails terminal",
    submissionMissingFormFailsTerminal,
  ],
  [
    "submission rejection writes no row and hands the claim to a human",
    submissionRejectWritesNoRow,
  ],
  ["demo reset restores the seeded workspace", demoResetRestoresTheWorkspace],
];

async function main() {
  let passed = 0;

  await cleanup();

  try {
    // Drain the seeded handover jobs first so the single-run cases below see a
    // queue that only contains their own work. The seeded claims stay escalated
    // for the BDD suite that runs after this one.
    await drainWorker("smoke-seed-drain");

    for (const [name, run] of cases) {
      await run();
      passed += 1;
      console.log(`ok - ${name}`);
    }
  } finally {
    await cleanup();
    await client.end();
  }

  console.log(`worker smoke: ${passed}/${cases.length} passed`);
}

main().catch((error: unknown) => {
  console.error(
    `worker smoke failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
