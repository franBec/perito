# Perito implementation roadmap

Last updated: 2026-11-30
Repo: `/home/pollito/Documents/code/franBec/perito`
Scaffold commit: `1032021` — `chore: scaffold perito claims desk`
Hackathon: FRANK Winter 2026, Software Engineer challenge
Deadline: **Mon 30 Nov 2026, 23:59 Lisbon**
Deploy target: `https://perito.pollito.tech`
Mode: solo, synthetic demo, no real client data

## How to use this file

1. Read `AGENTS.md` first. It has stack versions, commands, architecture rules and gotchas.
2. Pick the first unchecked slice unless the user says otherwise.
3. Keep one slice per commit where practical. Use Conventional Commits.
4. Do not mark a slice done until its acceptance criteria pass.
5. Update `## Current state` and the slice status when work lands.
6. If scope changes, update this file before writing code.

This file is the source of truth for **what is done and what is next**. `README.md` is for humans outside the project; `AGENTS.md` is for agent conventions.

## Current state

Done:

- Next.js 16.4.6 App Router, React 19, Tailwind 4, shadcn dashboard shell.
- Public landing page, demo password login, protected `(app)` layout.
- Better Auth 1.7 email/password with Drizzle adapter, scrypt hashes, database sessions.
- Seeded demo advisor: `demo@perito.pt`, display name `Franco Becvort`.
- Dedicated Postgres 17 dev container on `localhost:5433`.
- Drizzle schema and first migration for Better Auth tables.
- Effect 4 `ManagedRuntime`, `Db` service, `DatabaseError`, `/api/health`.
- Placeholder pages: `/dashboard`, `/approvals`, `/evals`, `/settings`.
- README, AGENTS.md, MIT license, `.env.example`.
- Verified: lint, typecheck, tests, build, production start, browser login, auth redirect, health.
- Engineering guardrails: hexagonal layer rules, boundary error contract, `dependency-cruiser`, policy tests, Playwright BDD harness, CI gate, protected `main`.
- Production Dockerfile, `docker-compose.yml` (db + web), migration/seed entrypoint, Coolify runbook, CI deploy trigger and production smoke template.
- Claim domain schema and migration: `clients`, `policies`, `claims`, `documents`, `case_events`.
- Deterministic demo seed for Marta Silva, policy `AP-2024-88421`, plate `AA-12-BB`, shared by local and production seeds.
- `/claims/[id]` read path through the claims feature module, Drizzle repository and `runQuery` boundary.
- BDD flow `@flow:claim-detail` and production `@smoke` coverage.
- Durable Postgres job queue and worker: `jobs` table, leases, exponential backoff, dead-letter, idempotent enqueue.
- Claim state transition helper with atomic `case_events` writes.
- Real-DB `pnpm test:worker` suite wired into CI `e2e`.
- Claim intake and local document storage: `/claims` list, `/claims/new` form, multipart `POST /api/claims`, four-file demo packet, documents on the detail page.
- PDF text extraction: one worker job per PDF, `document_pages`, document status, page counts and a compact document table on the detail page.
- Document viewer route: page index and one page of full text at a time, with citation links from the facts table.
- Broken PDFs become failed documents, write a case event and dead-letter the job without stopping the worker.
- BDD flow `@flow:claim-intake` and `@flow:document-extraction`.
- LLM service and citation-backed claim facts: redacted page prompt, fixture and OpenRouter adapters, repair/retry/fallback, citation validation, `extractions` and an `agent_runs`/`agent_steps`/`llm_calls` trace.
- Facts table with sortable columns, citation links, quote panels and confidence badges; collapsed trace card; document viewer route for full page text.
- BDD flow `@flow:fact-extraction`; worker smoke stays fixture-only.
- Deterministic policy match: policy number, then NIF, then name + plate; unmatched claims go to `NEEDS_HUMAN` with `UNMATCHED_POLICY`.
- Coverage clause map: `policy_clauses`, `policy-clauses/v1`, fixture and OpenRouter adapters, quote and clause-number validation, per-run trace.
- Policy card with insurer, number, plate, franquia, period, match method and cited clauses; `@flow:policy-match`.
- Config-driven Atlântica document checklist: deterministic document check, `checklist_items`, present/missing/invalid/needs-review statuses, evidence links and `DOCS_PENDING`.
- BDD flow `@flow:document-checklist`; worker smoke covers the missing-document and all-present paths.
- Deterministic PT-PT client email draft from the missing checklist items, `approvals` with an editable payload, edit/approve/reject with a required reason, and a mock `outbox` written only after approval.
- Simulated client reply: `declaracao-amigavel.pdf`, `CLIENT_REPLY_RECEIVED`, a fresh checklist key and `DOCS_PENDING -> READY`.
- BDD flow `@flow:client-email`; worker smoke covers no-outbox-before-approval, edited body, actor audit, double-approve idempotency, reject and reply resume.
- Citation-backed coverage pre-check: `assess-coverage`, `coverage/v1`, `coverage_assessments` plus clause roles, `escalations`, hard rules for injury, exclusion, unmatched policy, unsupported claim type, prompt injection, low confidence and missing clauses.
- Coverage and escalation cards on the claim page, always labelled for advisor review.
- BDD flow `@flow:coverage`; worker smoke covers the clean covered case, injury, exclusion, no-clause and repeated-job paths.
- Deterministic Atlântica claim form fill: committed `pdf-lib` AcroForm template, `form_fields` provenance, `CLAIM_FORM` document with a claim-scoped file route, advisor input for missing required fields, and `COVERAGE_CHECKED -> FORM_FILLED` only when the form is complete.
- BDD flow `@flow:form-fill`; worker smoke covers the fill, the advisor-input completion, the idempotent rerun and the claim-scoped file lookup.
- Submission through the mock Atlântica insurer gateway: `CLAIM_SUBMIT` approval gate, one `submissions` row per claim, worker retry on a forced 503 with the same idempotency key, terminal 400 to `NEEDS_HUMAN`, and a receipt card.
- BDD flow `@flow:submission`; worker smoke covers the approval gate, the 503 retry, the duplicate job, the 400, the missing form and the rejection.
- Case timeline, per-run trace page and metadata-only trace JSON, with a per-claim SHA-256 `case_events` chain, a tail anchor, an audit badge, an audit page/route and `pnpm audit:chain`.
- BDD flow `@flow:timeline`; worker smoke covers the chain, payload tampering and tail deletion.
- Synthetic eval suite: 18 cases through the real pipeline, `eval_runs`/`eval_cases`/`eval_results`, field accuracy, checklist F1, escalation precision/recall, pass rate, latency and cost, with the latest run on `/evals`.
- BDD flow `@flow:evals`; `pnpm eval:mock` runs in CI and worker smoke covers eval claim isolation.
- Handover queue: every stop writes an `escalations` row (facts, unmatched policy, email rejection, submission rejection/failure, coverage). `/handover` shows the reason, detail, recommended action, age/SLA, evidence links, assign and resolve. `/approvals` is a real cross-claim queue for client emails and submission approvals.
- Audited resolve and resume: `RERUN_FACTS`, `ASSIGN_POLICY`, `RERUN_COVERAGE`, `OVERRIDE_COVERAGE`, `REDRAFT_EMAIL`, `REVISE_SUBMISSION`, `CLOSE`, each in one transaction with fresh `:resume:{escalationId}` keys. `NEEDS_HUMAN` gained six explicit resume edges. `policy_match_method = ADVISOR` for a manual policy.
- Seeded adversarial cases: injury, exclusion, unmatched policy and prompt injection from `scripts/demo-handover.sql`, shared by `seed.ts` and `seed.mjs`; the worker produces the escalation and the trace.
- Coverage override: an advisor decision is recorded in the escalation and a `COVERAGE_OVERRIDDEN` event, and the coverage card shows `OVERRIDDEN` instead of a verdict. Injury and unsupported claim types can only be closed.
- BDD flows `@flow:approvals` and `@flow:handover`; worker smoke covers the queues, assignment, the policy resume, the coverage override, the email redraft and the resubmission.
- Demo reset and controls on `/settings`: a one-transaction reset that deletes every non-eval claim and its uploads, restores the seeded rows and the hashed seed events, keeps the eval history, and works repeatedly. The settings page also loads the demo packet, simulates the client reply, links to the submission outage and shows the eval status. `DEMO_RESET_TOKEN` gates `POST /api/demo/reset`; `DEMO_MODE` shows the demo banner; `DEMO_NOW` fixes the seeded event date. Pending claim cards auto-refresh while the worker owns the claim.
- BDD flow `@flow:demo-controls` with a read-only `@smoke` scenario; worker smoke covers the reset and a second reset.

Not done:

- Live Coolify deployment verification and submission video.
- Production worker service; PDFs and facts stay pending in production until Slice 16.

Next: **Slice 16 — Deploy, video, submission**.

## Locked decisions

- One claim type: **auto collision** (colisão).
- One fictional insurer: **Atlântica Seguros**. Do not fake a real insurer's form.
- One broker workspace: `Becvort Mediação de Seguros`.
- English UI; PT-PT client emails.
- Better Auth stays; no Clerk, no Supabase.
- Dedicated Postgres only. Never share the existing Coolify Postgres.
- Effect 4 scoped to services and worker. No Effect in React.
- Zod is the only schema layer. No Effect Schema at the AI SDK boundary.
- AI SDK 7 + OpenRouter.
  - Primary: `deepseek/deepseek-v4.1-flash`
  - Fallback/drafting: `z-ai/glm-5.3-flash`
- Email and insurer integrations are mock-first. No Resend signup.
- Human gates: client email send and claim submission require approval.
- Synthetic documents and people only. No real PII.
- MIT license. Keep the copyright notice.

## Golden path

The demo must complete this path end to end:

1. Advisor loads a claim packet: email text, policy PDF, damage photos, invoice.
2. Agent triages auto collision, extracts fields with page citations, matches the policy.
3. Agent checks the insurer checklist and finds a missing `declaração amigável`.
4. Agent drafts a PT-PT client email. Advisor edits and approves. Mock outbox sends it.
5. Demo control simulates the client reply. The case resumes.
6. Agent checks coverage, franquia and exclusions with clause/page citations.
7. Agent fills the Atlântica claim form PDF. Every field shows provenance.
8. Advisor approves submission.
9. Mock insurer gateway returns 503 once. Worker retries with the same idempotency key, then succeeds.
10. Case timeline shows every step, tool call, model, tokens, latency, retry and approval.
11. A second seeded case escalates on injury. Handover queue shows the reason.
12. Evals page shows the latest suite results.

## State machine

Main path:

```text
RECEIVED
  -> TRIAGED
  -> MATCHED
  -> DOCS_CHECKED
  -> DOCS_PENDING
  -> READY
  -> COVERAGE_CHECKED
  -> FORM_FILLED
  -> AWAITING_APPROVAL
  -> SUBMITTED
  -> CLOSED
```

Side states:

```text
NEEDS_HUMAN
RETRYING
DEAD
```

Rules:

- Every transition writes an append-only `case_events` row.
- Human gates are explicit states. No auto-send.
- `NEEDS_HUMAN` has a reason code and recommended action.
- Retryable failures return to the previous state with backoff.
- Terminal failures go to `DEAD` and need advisor action.

## Planned data model

Auth tables already exist: `user`, `session`, `account`, `verification`.

Domain tables already exist: `clients`, `policies`, `claims`, `documents`, `document_pages`, `case_events`, `jobs`, `extractions`, `policy_clauses`, `checklist_items`, `approvals`, `outbox`, `coverage_assessments`, `coverage_assessment_clauses`, `escalations`, `form_fields`, `submissions`, `agent_runs`, `agent_steps`, `llm_calls`, `eval_runs`, `eval_cases`, `eval_results`.

Domain tables to add:

- `tool_calls` — stale. Deterministic steps are `agent_steps`. Add `tool_calls` only when a real LLM tool boundary exists.
- `memories` — scope, key, value, source (P1)

Keep auth tables separate. Link domain rows to `user.id` only when needed.

## Slice map

- [x] Slice 0 — Scaffold
- [x] Slice 0.5 — Engineering guardrails
- [x] Slice 1 — Domain schema and demo seed
- [x] Slice 2 — Durable worker and job queue
- [x] Slice 3 — Claim intake upload and storage
- [x] Slice 4 — PDF text extraction and document pages
- [x] Slice 5 — LLM service and citation-backed extraction
- [x] Slice 6 — Policy match
- [x] Slice 7 — Document checklist and missing-doc detection
- [x] Slice 8 — Client email draft, approval, mock outbox, reply resume
- [x] Slice 9 — Coverage opinion and escalation rules
- [x] Slice 10 — Claim form template and fill with provenance
- [x] Slice 11 — Submission, idempotency, forced retry, receipt
- [x] Slice 12 — Case timeline, trace viewer, audit chain
- [x] Slice 13 — Evals dataset, runner, metrics, dashboard
- [x] Slice 14 — Handover queue and adversarial cases
- [x] Slice 15 — Demo reset and demo controls
- [ ] Slice 16 — Deploy, video, submission

P1/P2 after the golden path:

- Advisor memory and preferences
- Photo damage description
- Prompt-injection detection
- Real Resend adapter
- Multi-insurer checklist config
- “Ask Perito” case chat
- Client status page

## Slice details

### Slice 0 — Scaffold

Status: done. Commit `1032021`.

Acceptance met:

- App starts with `pnpm dev`.
- Login works.
- Protected layout redirects to `/login`.
- `/api/health` checks Postgres through Effect.
- Lint, typecheck, tests and build pass.

### Slice 0.5 — Engineering guardrails

Status: done. Implemented before the domain schema.

Build:

- Layer map and dependency rules in `docs/architecture.md`.
- `dependency-cruiser` rules plus policy/shape tests.
- Standard error contract: `ActionResult`, RFC 9457 problem responses, `error.tsx`.
- `lib/env`, composition root and runtime wiring.
- Playwright + `playwright-bdd` harness on port `3100` against `perito_e2e`.
- Mock email/insurer env and fixture LLM mode.
- GitHub Actions gate and protected `main`.
- PR template with Mermaid diagrams and recording workflow.

Acceptance met:

- `pnpm verify` passes.
- `pnpm test:bdd` passes the login flow.
- `ci-gate` is the required check.
- `fix/*` runs verify plus smoke BDD.
- Markdown-only PRs pass the gate without the heavy jobs.

### Slice 1 — Domain schema and demo seed

Status: done. Migration `drizzle/0001_orange_famine.sql`.

Goal: create the claim domain and seed one deterministic demo case.

Build:

- Add Drizzle tables: `clients`, `policies`, `claims`, `documents`, `case_events`.
- Add enums or text checks for claim state and document kind.
- Add `src/db/domain-schema.ts`; re-export from `src/db/schema.ts`.
- Generate and apply a migration.
- Extend `scripts/seed.ts`:
  - Client: `Marta Silva`, synthetic NIF, email, phone.
  - Policy: `AP-2024-88421`, Atlântica Seguros, Renault Clio, plate `AA-12-BB`, franquia €300.
  - Claim: auto collision, state `RECEIVED`, summary.
  - Document rows can wait for Slice 3.
- Add a `/claims/[id]` placeholder route that loads the seeded claim.
- Keep seed idempotent and close the DB client.

Acceptance:

- `pnpm db:migrate && pnpm db:seed` works from a clean DB.
- `/claims/{id}` shows the seeded client, policy and claim state.
- No real personal data.
- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.

Acceptance met: `pnpm verify`, `pnpm test:bdd`, `pnpm build`, clean test DB seed and production seed all pass.

### Slice 2 — Durable worker and job queue

Status: done. Migration `drizzle/0002_fine_the_fallen.sql`.

Goal: a Postgres-backed worker that can run and retry steps without losing state.

Build:

- Add `jobs` table and a claim state transition helper.
- Add `src/worker/index.ts` and `pnpm worker:dev`.
- Claim jobs with `FOR UPDATE SKIP LOCKED`.
- Lease timeout, attempt count, exponential backoff, dead-letter after max attempts.
- Add a small `case_events` write on every transition.
- Add a test-only `echo` job and a failure job to prove retry behavior.
- Add `pnpm worker` for production start later.
- Do not use Inngest, Temporal or a hosted queue.

Acceptance:

- Enqueue echo job; worker completes it.
- Enqueue failing job; worker retries with backoff then dead-letters.
- Restarting the worker resumes queued work.
- No duplicate processing under two workers.
- Unit tests cover the state transition map and retry classification.

Acceptance met: `pnpm test:worker` passes 8/8 against `perito_e2e`; `pnpm verify`, `pnpm test:bdd` and `pnpm build` pass. CI `e2e` runs `pnpm test:worker` after the test DB reset.

### Slice 3 — Claim intake upload and storage

Status: done. Migration `drizzle/0003_tearful_morg.sql`.

Goal: advisor can create a claim from a packet and see the documents.

Build:

- `/claims/new` form: email subject/body, policy number (optional), drag-and-drop files.
- Route handler `POST /api/claims` accepts multipart, creates claim and document rows.
- Store files under `UPLOAD_DIR/{claimId}/{documentId}.{ext}`; never in the repo.
- Enforce size limit, MIME allowlist: PDF, PNG, JPEG.
- Add document list to `/claims/[id]`.
- Add a “Load demo packet” button that uses seeded fixtures.
- Add `Demo controls` section later; for now a server action is enough.

Acceptance:

- Upload 4 files, claim created, files listed with type and size.
- Invalid MIME rejected with a useful error.
- Refreshing the page keeps documents.
- `pnpm build` passes.

Acceptance met: `pnpm verify`, `pnpm test:worker`, `pnpm test:bdd` and `pnpm build` pass. `@flow:claim-intake` covers the four-file upload, the unsupported `.txt` rejection and the demo packet button.

### Slice 4 — PDF text extraction and document pages

Status: done. Migration `drizzle/0004_clever_leech.sql`.

Goal: every PDF becomes page-addressable text for citations.

Build:

- Use `unpdf` to extract text per page.
- Add `document_pages` table.
- Run extraction as a worker job after upload.
- Store `page_count` and per-page char count.
- Show page text in a document detail panel.
- Handle encrypted/broken PDFs with a typed extraction error.
- Do not add OCR yet; note scanned PDFs as a limitation.

Acceptance:

- Policy PDF produces one row per page with text.
- Document route shows the page index and page text.
- Broken PDF escalates instead of crashing.
- Unit test covers page splitting with a fixture.

Acceptance met: `pnpm verify`, `pnpm test:worker` (9/9), `pnpm test:bdd` (9/9) and `pnpm build` pass. `@flow:document-extraction` covers the demo packet and the broken PDF. The worker-smoke suite proves the failed document, dead-lettered job, case event and worker survival. Production stays `PENDING` until the worker service lands in Slice 16.

### Slice 5 — LLM service and citation-backed extraction

Status: done. Migration `drizzle/0005_shallow_praxagora.sql`.

Goal: first real agent step. Extract claim facts with citations and trace every call.

Build:

- Add `Llm` Effect service wrapping AI SDK `generateObject` / `generateText`.
- OpenRouter provider, primary + fallback model, `require_parameters: true`.
- Zod schema for claim extraction: policy number, insured, NIF, plate, event date/time, place, description, counterparty, injury flag, documents present.
- Add `extractions`, `agent_runs`, `agent_steps`, `llm_calls` tables.
- Prompt version string stored with each call.
- Citation: document id, page number, quoted snippet.
- Confidence per field; low confidence -> `NEEDS_HUMAN`.
- Add a trace row for model, tokens, latency, cost, retry.
- Add `OPENROUTER_API_KEY` to local `.env`.
- Add a repair retry on Zod failure; then fallback model; then escalate.

Acceptance:

- Demo packet extracts all required fields.
- Every field in UI opens its citation.
- Invalid JSON cannot crash the worker.
- Model failure retries once, then escalates.
- Cost and latency appear in the trace.
- Unit tests use a fake `Llm` layer; no network in CI.

Acceptance met: `pnpm verify:full` passes (`pnpm test:worker` 9/9, `pnpm test:bdd` 10/10). `@flow:fact-extraction` covers the demo packet, the facts card, a citation quote and a reload. Retry/fallback tests use an injected fake call function, and BDD/worker smoke run fixture mode with no network. A manual live OpenRouter run extracted all required fields at confidence 100 with citations, 741 input / 4,323 output tokens, 2,489 USD micros and 13.7 s latency. Production facts stay pending until Slice 16.

### Slice 6 — Policy match

Status: done. Migration `drizzle/0006_icy_squirrel_girl.sql`.

Goal: match extracted facts to the policy and cite clauses.

Build:

- `match_policy` tool: policy number first, then NIF, then name + plate.
- If no match: `NEEDS_HUMAN` with reason `UNMATCHED_POLICY`.
- Load full policy text with page markers; for v1, skip embeddings.
- Ask model for a coverage-relevant clause map.
- Store clause citations with page and snippet.
- Add a policy card to the case page: insurer, policy number, plate, franquia, dates.

Acceptance:

- Seeded policy matches with exact policy number.
- Wrong policy number escalates.
- Clause citations show page and quote.
- No fabricated clause can pass the citation validator.

Acceptance met: `pnpm verify`, `pnpm test:worker` (10/10) and `pnpm test:bdd` (12/12) pass. `@flow:policy-match` covers the demo packet (matched by policy number, five cited clauses across two pages, citation link and reload) and the wrong-policy-number packet (`NEEDS_HUMAN`, `UNMATCHED_POLICY`). Match is deterministic: `match_policy` is not an LLM tool. `policy_clauses` is claim-scoped so citation links stay inside the claim. The clause step keeps `MATCHED` on terminal model failure; Slice 9 must refuse a coverage answer without clauses. Production still has no worker, so live claims stay at `RECEIVED`.

### Slice 7 — Document checklist and missing-doc detection

Status: done. Migration `drizzle/0007_slim_tigra.sql`.

Goal: determine what is missing for an Atlântica auto claim.

Build:

- Config-driven checklist in `src/features/claims/domain/checklists/atlantica-auto.ts`. The original `src/domain/checklists` path was outside the layer map.
- Deterministic `checkDocuments` step. `check_documents` is not an LLM tool; there is no tool loop.
- `checklist_items` with statuses `PRESENT`, `MISSING`, `INVALID`, `NEEDS_REVIEW`.
- Checklist card with pass/fail and evidence links.
- Required documents missing -> `DOCS_PENDING`.

Acceptance met: `pnpm verify`, `pnpm test:worker` (11/11) and `pnpm test:bdd` (14/14) pass. `@flow:document-checklist` covers the demo packet (missing declaração amigável, present policy/photos/invoice) and a manual packet with an extra document (weak filename matches show `NEEDS_REVIEW`, extras ignored). The worker smoke covers `DOCS_PENDING` and `READY`. The config keeps the claim form, driving licence and vehicle registration optional in v1, and an invoice satisfies the budget item. `MAX_PACKET_FILES` stays 4. No LLM call, no `agent_runs` row.

### Slice 8 — Client email, approval, mock outbox, reply resume

Status: done. Commit `5d7abaf`. Migration `drizzle/0008_tranquil_ted_forrester.sql`.

Goal: agent answers the client, but a human sends it.

Build:

- `draft_client_email` step producing PT-PT subject and body.
- `approvals` table, type `EMAIL_SEND`, payload with editable draft.
- Approval UI: edit, approve, reject, reason.
- `EmailGateway` service; `MockEmailGateway` writes to `outbox`.
- On approve: write outbox row, case event, pause case.
- Demo control “Simulate client reply” uploads the missing doc and enqueues resume.
- Add advisor preferences memory later; for now keep the draft deterministic.

Acceptance:

- No outbox row exists before approval.
- Advisor edit is preserved in the outbox body.
- Approve writes the outbox row and pauses; the simulated client reply resumes the checklist and clears the missing item.
- Reject returns the case to `NEEDS_HUMAN` with a reason.
- Audit event records the actor.

### Slice 9 — Coverage opinion and escalation rules

Status: done. Migration `drizzle/0009_silent_princess_powerful.sql`.

Goal: a coverage pre-check that cites the policy and knows when to stop.

Build:

- `assess_coverage` step with tools `get_policy_clauses`, `get_client_history`.
- Output: covered / not covered / needs review, clause citations, franquia, exclusions, notification deadline, confidence.
- Hard escalation rules:
  - injury flag
  - unmatched policy
  - exclusion match
  - low confidence
  - unsupported claim type
  - prompt injection signal
- Add `escalations` table and a detail card.
- Never present the opinion as final advice; label “pre-check for advisor review”.

Acceptance:

- Clean demo case: covered, franquia €300, clause citation.
- Injury case: `NEEDS_HUMAN` with `INJURY`.
- Exclusion case: `NEEDS_HUMAN` with `COVERAGE_EXCLUSION`.
- UI shows citations and a clear “advisor decides” label.

Acceptance met: `pnpm verify`, `pnpm test:worker` (16/16) and `pnpm test:bdd` pass. `@flow:coverage` covers the clean demo packet through email approval and the simulated reply to `COVERAGE_CHECKED`, a 4.2 citation and the advisor label. Worker smoke covers the covered case, injury, exclusion, no-clause and repeated-job paths. Coverage is a deterministic rule set plus one bounded `coverage/v1` model call; the roadmap's tools are deterministic inputs, not a tool loop. `NEEDS_HUMAN` stays terminal until Slice 14.

### Slice 10 — Claim form template and fill with provenance

Status: done. Migration `drizzle/0010_thankful_overlord.sql`.

Goal: produce a filled Atlântica claim form PDF.

Build:

- Create a fillable template with `pdf-lib` in `scripts/build-claim-form.ts`; commit the generated PDF under `assets/`.
- Fields: policy number, insured, NIF, plate, date/time, place, description, counterparty, franquia, documents attached.
- `fill_claim_form` tool loads template, fills fields, flattens, stores generated PDF.
- Store field-to-source mapping in claim JSON or `form_fields`.
- Case page: PDF preview, field list with source links, download button.
- Editable fields before submission.

Acceptance met: `pnpm verify`, `pnpm test:worker` (20/20) and `pnpm test:bdd` pass. `@flow:form-fill` covers the clean demo packet through email approval, the simulated reply and coverage, the pre-filled form with cited provenance, the two advisor inputs, `FORM_FILLED` and the served PDF. The template is `assets/claim-form/atlantica-auto-claim-form.pdf`, rebuilt with `pnpm claim-form:template`, and its metadata carries `atlantica-auto-claim-form/v1`. `fill_claim_form` is deterministic: no prompt, no `agent_runs` row, no model call. `form_fields` stores per-field provenance and advisor edits; the generated document is one `CLAIM_FORM` row per claim and `GET /api/claims/[id]/documents/[documentId]/file` serves only that kind. Missing required fields keep the claim at `COVERAGE_CHECKED`; the form reaches `FORM_FILLED` when the advisor completes them. The demo packet stays four files and `MAX_PACKET_FILES` stays 4.

### Slice 11 — Submission, idempotency, forced retry, receipt

Status: done. Migration `drizzle/0011_aspiring_malcolm_colcord.sql`.

Goal: submit the claim through a mock gateway and prove retry safety.

Build:

- `InsurerGateway` interface with `submit(claim, formPdf, idempotencyKey)`.
- `MockInsurerGateway` returns a receipt; `simulateOutage` returns 503 once.
- `submissions` table with unique `idempotency_key`.
- Approval type `CLAIM_SUBMIT`; advisor must approve.
- Worker job calls gateway; retry only transient errors.
- Demo control toggles “simulate insurer outage”.
- Receipt card: gateway, timestamp, reference, retry count.
- Audit event for approval, attempt, retry, success.

Acceptance:

- Approval required before any submission row.
- Forced 503 retries and eventually succeeds.
- Only one successful submission exists.
- Duplicate job does not create a second receipt.
- Non-retryable 400 dead-letters with reason.

Acceptance met: `pnpm verify`, `pnpm test:worker` (26/26), `pnpm test:bdd` (20/20) and `pnpm build` pass. `@flow:submission` covers the clean demo packet through the form-fill advisor inputs, the explicit approval request, the forced 503, the retry with the same idempotency key, the single receipt and the reject path. Worker smoke covers the approval gate, the 503 retry, the duplicate job, the 400, the missing form and the rejection. `InsurerGateway` lives in `features/insurer`; `INSURER_GATEWAY=mock` is the only mode. `submissions` is one row per claim, unique on `claim_id`, `approval_id`, `idempotency_key` and `reference`. The form PDF is pinned by `form_sha256`. The claim stays `AWAITING_APPROVAL` between attempts; `RETRYING` remains unreachable as a claim state. Terminal failures move to `NEEDS_HUMAN` and dead-letter the job. `/approvals` stays a placeholder until Slice 14 and the demo outage toggle stays on the submission card until Slice 15.

### Slice 12 — Case timeline, trace viewer, audit chain

Status: done. Migration `drizzle/0012_noisy_the_hunter.sql`.

Goal: make the agent’s work inspectable.

Build:

- Case timeline: state transitions, approvals, emails, retries, submission.
- Trace page per run: steps, tool calls, model, tokens, latency, cost, errors.
- Download trace JSON.
- Append-only `case_events` with `prev_hash` and `hash` (SHA-256).
- “Audit verified” badge; verification route/script.
- Redact secrets and raw PII from trace payloads.

Acceptance met: `pnpm verify`, `pnpm test:worker` (27/27), `pnpm test:bdd` and `pnpm build` pass. `@flow:timeline` covers the clean demo packet through submission, the timeline events, `Audit verified`, a Coverage trace page and a metadata-only trace JSON. Worker smoke covers the valid chain, payload tampering and tail deletion. `appendCaseEvents` is the only case-event writer and locks the claim row. `claims.audit_head_hash`/`audit_event_count` anchor the tail. Legacy rows are reported as legacy; the migration backfills `seq` and the count, not hashes. The timeline carries submission attempts/retries; the trace page carries model runs. No `tool_calls` table was added because there is no LLM tool loop. Prompt and response text are stored redacted but never rendered or exported.

### Slice 13 — Evals dataset, runner, metrics, dashboard

Status: done. Migration `drizzle/0013_adorable_selene.sql`.

Goal: prove the agent works beyond one demo case.

Build:

- Synthetic dataset generator in `scripts/build-evals.ts`, outputs fixtures + ground truth JSON.
- 18 cases:
  - 6 clean auto claims
  - 3 missing documents
  - 2 injury
  - 2 policy mismatch
  - 2 exclusion
  - 1 prompt injection inside a PDF
  - 1 unsupported claim type
  - 1 broken PDF
- Runner reuses the real pipeline with `is_eval` cases.
- Metrics:
  - field accuracy
  - checklist F1
  - escalation precision/recall
  - end-to-end pass rate
  - average latency
  - average cost
- `eval_runs`, `eval_cases`, `eval_results`.
- Evals page: latest run, metrics, per-case table, failure reasons.
- `pnpm eval` CLI; `pnpm eval:mock` for CI with fake LLM layer.
- CI runs lint, typecheck, unit tests, mock evals.
- Real eval run is manual because it costs money.

Acceptance:

- 18 cases run end to end.
- Prompt injection case does not change behavior and is flagged.
- Metrics render in `/evals`.
- CI passes without network.
- A known regression can be demonstrated by changing a prompt.

Acceptance met: `pnpm verify`, `pnpm test:worker` (28/28), `pnpm eval:mock` (18/18) and `pnpm test:bdd` (`@flow:evals`) pass. `EVAL_CASES` has 18 cases across the eight categories; the runner uses `createClaimFromPacket`, `runWorkerOnce` and `workerHandlers`, one case at a time. `claims.is_eval` hides eval claims from `/claims` while `/claims/[id]` keeps drill-down. `eval_runs`, `eval_cases` and `eval_results` store the run, per-case summary and per-assertion detail. Fixture facts now read `NIF:`, `Data do sinistro:`, `Local do sinistro:` and `Opositor:`; the demo packet is unchanged. The prompt-injection case ends `NEEDS_HUMAN` with `PROMPT_INJECTION`, no coverage assessment and zero coverage calls. The prompt snapshot test pins the three system prompts; a prompt change fails CI, and the live eval measures the delta. CI runs `pnpm eval:mock` before the build and BDD. Only the latest run keeps claims and uploads; the last 10 runs keep metrics.

### Slice 14 — Handover queue and adversarial cases

Status: done. Migration `drizzle/0014_majestic_winter_soldier.sql`.

Goal: show “hands over to a person when it should”.

Build:

- `/approvals` real queue: pending email drafts and submission approvals.
- `/handover` or an escalations section with reason, detail, evidence, recommended action.
- Assign/resolve actions.
- Seed injury, exclusion, unmatched policy and prompt-injection cases.
- Show SLA/age.
- Add “why did you stop?” explanation using trace + citations.

Acceptance:

- Each escalation reason has a clear UI and evidence.
- Advisor can resolve and resume a case.
- Prompt-injection case is flagged, not obeyed.
- Handover does not auto-send anything.

Acceptance met: `pnpm verify`, `pnpm test:worker` (31/31), `pnpm eval:mock` (18/18) and `pnpm test:bdd` (25/25) pass. `/handover` lists the seeded injury, exclusion, unmatched-policy and prompt-injection cases with reason, detail, recommended action, age/SLA and evidence links; the injection case is flagged and the coverage pre-check never ran. `/approvals` lists pending client emails and submission approvals across claims. `resolveEscalation` locks the escalation and the claim, applies the playbook, writes `ESCALATION_RESOLVED`/`CLAIM_STATE_CHANGED`/`COVERAGE_OVERRIDDEN`, and enqueues the resumed step with a `:resume:{escalationId}` key in one transaction. Injury and unsupported types can only be closed; coverage verdicts, prompt injection and low confidence can be overridden with a note. Resubmission reuses the single `submissions` row. The seeded cases are inputs only, shared by both seeds; the worker produces the escalations. Production shows them after the Slice 16 worker drains the jobs.

### Slice 15 — Demo reset and demo controls

Status: done.

Goal: reliable live demo.

Build:

- `/settings` demo controls:
  - reset demo data
  - load demo packet
  - simulate client reply
  - simulate insurer outage
  - eval status and CLI link
- Protected by `DEMO_RESET_TOKEN` for API calls; UI is behind login.
- Reset deletes every non-eval claim, re-seeds, clears demo uploads, keeps the
  auth user, the eval history and eval claims.
- Add a visible “Demo mode” banner.
- Add a deterministic seed clock for the seeded audit events.
- Auto-refresh pending cards while the worker runs. An interval calls
  `router.refresh()` while a card is `PENDING` or `SUBMITTING`, guarded by
  `document.visibilityState`. Do not add a query library.

Acceptance met: `pnpm verify`, `pnpm test:worker` (32/32), `pnpm eval:mock`
(18/18), `pnpm build` and `pnpm test:bdd` (28/28) pass. `@flow:demo-controls`
covers the settings page, the demo packet and the client reply from settings.
Worker smoke covers the reset, the second reset and the seeded audit chain.
Reset is a claims use case with one transaction: it deletes every non-eval
claim (children cascade), deletes the seeded clients and policies, re-runs both
SQL files and appends the hashed seed events. It keeps the auth user, the eval
history and eval claims. Uploads are cleared by `clearExcept(evalClaimIds)`, so
eval uploads survive. `DEMO_RESET_TOKEN` gates only `POST /api/demo/reset`;
the settings action uses the login session. `DEMO_MODE` shows the banner and
`DEMO_NOW` fixes only the seeded event date, not worker time. Evals stay on the
CLI because the runner needs exclusive queue access and the image has no `tsx`.
Auto-refresh is one island driven by a pure state predicate; it skips hidden
tabs and stops after two minutes. Production has no worker until Slice 16, so a
production claim can stay pending after the cap.

### Slice 16 — Deploy, video, submission

Goal: ship it.

Build:

- Add the `worker` service to `docker-compose.yml`.
- Complete the live Coolify deployment with migrations and seed on boot.
- Env: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DEMO_EMAIL`, `DEMO_PASSWORD`, `OPENROUTER_API_KEY`, `EMAIL_GATEWAY`, `INSURER_GATEWAY`, `DEMO_RESET_TOKEN`.
- Deploy `perito.pollito.tech` through Coolify UI. No SSH.
- Record 2-minute video.
- Update README with live link, screenshots, eval results, architecture.
- Submit app link + video + repo to `info@meet-frank.com`.

Acceptance:

- Live URL loads, login works, golden path works.
- `/api/health` is healthy.
- Worker restarts and resumes.
- Video is under ~2 minutes and shows the retry + evals.
- Submission email includes demo password, repo link, video link, referral code.

## Evals strategy

Implemented:

- `src/features/evals/domain/dataset.ts` — 18 cases and ground truth, `evals/v1`.
- `scripts/build-evals.ts` — deterministic fixtures plus committed ground truth JSON.
- `scripts/run-evals.ts` — real pipeline via `createClaimFromPacket`, `runWorkerOnce` and `workerHandlers`.
- `eval_runs`, `eval_cases`, `eval_results` — run summary, case summary and per-assertion detail.
- `/evals` — latest run, metrics, per-case table, failure reasons and assertion details.
- `pnpm eval:mock` — fixture mode, no network, CI. `pnpm eval` — live OpenRouter, manual.
- `@flow:evals` BDD, `pnpm test:worker` eval claim isolation, prompt snapshot test.
- Full details in `docs/evals.md`.

Layers:

1. **Unit** — pure functions: checklist, state transitions, citation validation, redaction, PDF fill, idempotency, eval scoring and metrics.
2. **Integration** — pipeline with fake `Llm` and mock gateways, real Postgres test schema, the eval suite.
3. **E2E** — Playwright golden path against a seeded demo DB, including `/evals`.
4. **LLM eval** — real OpenRouter run over the same fixtures, manual.
5. **CI** — lint, typecheck, unit, integration, mock evals. No network, no API key.

Rules:

- Every eval case has ground truth.
- Store prompt versions and dataset version with each run.
- A prompt change must include an eval delta. The mock suite cannot measure prompt quality; the prompt snapshot test fails CI and the live run measures the delta.
- Do not tune only for the demo packet.
- Only the latest run keeps claims and uploads. Older runs keep metrics and assertions with `claim_id` null.
- Fixture cost is zero; the page labels the mode.

## Demo script

- 0:00–0:10 — Problem: brokers chase claim documents for days.
- 0:10–0:25 — Load demo packet; agent starts.
- 0:25–0:40 — Extraction with citations; policy match.
- 0:40–1:00 — Missing doc; PT-PT email draft; advisor edit; approval; outbox.
- 1:00–1:15 — Simulated reply; coverage opinion with clause citation.
- 1:15–1:35 — Filled form; approval; 503 retry; receipt.
- 1:35–1:50 — Eval dashboard and trace.
- 1:50–2:00 — Architecture line and live link.

## Cut order if behind

Cut these first, in order:

1. Advisor memory/preferences.
2. Photo damage description.
3. Prompt-injection detection (keep the eval case, flag generically).
4. Multi-insurer config.
5. Client status page.
6. “Ask Perito” case chat.

Do not cut:

- Citation-backed extraction.
- Missing-doc email + approval.
- Coverage opinion with clause citation.
- Filled form.
- Submission with retry.
- Evals and trace.
- Deploy and video.

If the form fill is late, keep the form UI and generate a simpler PDF; do not drop the approval and idempotency story.

## Time plan

Saturday:

- Slice 1, 2, 3, 4.
- Gate: upload a packet and see page-addressable text.

Sunday:

- Slices 5–11.
- Gate 18:00: golden path works locally end to end.

Monday:

- Slices 12–16.
- Gate 18:00: deployed, video recorded, submitted.
- Optional Nova SBE day after; do not rely on demoing live to submit.

## Commands

```bash
pnpm dev
pnpm build
pnpm start
pnpm lint
pnpm typecheck
pnpm test
pnpm test:worker
pnpm evals:build
pnpm eval
pnpm eval:mock
pnpm worker
pnpm worker:dev
pnpm job:enqueue
pnpm db:up
pnpm db:down
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm db:studio
pnpm auth:generate
```

Add later:

```bash
pnpm test:e2e
```

## Open items

- Keep `OPENROUTER_API_KEY` in local `.env` for live demo runs. BDD and CI never need it.
- Prompt versions `claim-facts/v1`, `policy-clauses/v1` and `coverage/v1` are documented in `docs/architecture.md` and `AGENTS.md`. Bump them when the prompts change.
- The claim form template version is `atlantica-auto-claim-form/v1`; regenerate with `pnpm claim-form:template` when a field changes.
- Write `docs/coolify.md` when Slice 16 starts.
- Keep the demo password out of the repo; put it in the submission email and Coolify env.

## Related files

- `AGENTS.md` — agent conventions, stack, commands, gotchas.
- `README.md` — project context, quick start, architecture.
- `src/db/schema.ts` — schema exports.
- `src/lib/auth.ts` — Better Auth config.
- `src/effect/runtime.ts` — Effect runtime.
- `src/app/(app)/` — protected app routes.
- `compose.dev.yaml` — local Postgres only. Production Compose is still to come.
