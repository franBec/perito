# Architecture

Perito is a modular monolith. Next.js owns delivery, Effect owns in-process
composition, Postgres owns durability. The claim domain does not know about
React, Next.js or Drizzle.

## Layers

```text
src/
  app/                         Next delivery: pages, layouts, actions, route handlers
  worker/                      Node process entry point: poll, run, retry, log
  features/
    <feature>/
      domain/                  Pure rules, value objects, state transitions
      application/
        ports/                 Repository and gateway interfaces
        use-cases/             Effect programs
        dto.ts                 Serializable read models for the UI
      adapters/                Drizzle repositories and third-party gateways
        persistence/
      ui/                      Feature components
      index.ts                 Public API: DTOs and use cases only
  effect/
    runtime.ts                 ManagedRuntime and runEffect
    services/                  Db, Clock, Logger shared infrastructure services
  composition/
    app-layer.ts               Selects adapters by environment
  db/
    schema.ts                  Drizzle schema only
    index.ts                   Postgres client and Drizzle instance only
  components/                  Shared UI primitives and shell
  lib/                         Auth, session, env, errors, boundary wrappers
```

`features/jobs/` owns the Postgres-backed queue: the `jobs` domain, retry
rules, enqueue and process use cases, and the Drizzle adapter. The `worker/`
process entry point polls that queue. Postgres is the queue; no Inngest,
Temporal or hosted broker.

Integrations that span features (LLM, email, insurer, storage) are their own
`features/<capability>` slices with their own domain, ports, use cases and
adapters. Do not create a global `src/adapters` ring.

## Dependency rules

| From                     | May depend on                                                           | Must not depend on                          |
| ------------------------ | ----------------------------------------------------------------------- | ------------------------------------------- |
| `features/*/domain`      | Zod, own domain                                                         | React, Next, Effect, Drizzle, DB, adapters  |
| `features/*/application` | domain, Effect, ports                                                   | React, Next, Drizzle, DB, adapters          |
| `features/*/adapters`    | own ports, domain, DTOs, Drizzle, SDKs, `src/db`, `src/effect/services` | React, Next, `app`, other feature internals |
| `features/*/ui`          | feature public API, shared UI, React                                    | DB, Drizzle, adapters                       |
| `app`                    | feature public API, boundary wrappers, shared UI                        | DB, Drizzle, adapters                       |
| `worker`                 | feature public API, `effect/runtime`, `lib`                             | `app`, DB, Drizzle, adapters                |
| `composition`            | everything                                                              | nothing above it                            |
| `db`                     | Drizzle, `lib/env`                                                      | features, app, components                   |
| `effect`                 | shared services                                                         | features, adapters                          |

`dependency-cruiser` enforces the rules. Run `pnpm test:arch`.

Cross-feature imports go through `features/<name>/index.ts`. Deep imports are
rejected.

## Composition

`src/composition/app-layer.ts` is the only file that binds ports to adapters,
including feature-local adapters. It reads `lib/env` and selects mock or live
layers. `src/effect/runtime.ts` builds the `ManagedRuntime` from that layer.

Next.js and the worker share the same `AppLayer` and `runEffect`. The layer is
not marked `server-only`; the policy test keeps `@/effect/runtime` out of
`.tsx` files under `src/app`, `src/components` and `src/features`.

Server actions call `runAction`, server components call `runQuery`, and route
handlers call `routeHandler`. Use cases return `Effect<A, AppError, ...>` and
never import Next.js. Each use case is built with `Effect.fn("name")`, so
failures carry a named stack frame and the call creates a tracing span.

The worker polls the `jobs` table with `FOR UPDATE SKIP LOCKED`, leases each
job, retries with exponential backoff and dead-letters exhausted or terminal
failures. Claim state transitions write an append-only `case_events` row in the
same transaction. Case events go through `appendCaseEvents`, which locks the
claim, assigns `seq`, computes `prev_hash`/`hash` and updates the claim audit
head. Delivery is at-least-once: a lease that expires mid-handler
allows another worker to retry the job, so handlers with outbound effects must
be idempotent.

```bash
pnpm worker:dev          # local worker with watch
pnpm worker              # local worker, one process
pnpm job:enqueue echo    # enqueue a test job
pnpm test:worker         # real-DB worker smoke suite
```

The worker is local-only until Slice 16 adds the Compose service.

## Errors

Expected failures are values, not throws.

- Server action returns `ActionResult<T>`.
- Route handler returns RFC 9457 `application/problem+json`.
- Render crash is caught by `src/app/error.tsx`.

Every failure implements `AppError` from `src/lib/errors.ts`. The boundary
mapper adds a trace id and strips causes. The UI receives only `AppErrorShape`.

Business state is not an error. `DOCS_PENDING`, `NEEDS_HUMAN`, a missing
document and an injury escalation are data in the view model. Errors are
operational: invalid input, forbidden, not found, conflict, upstream down,
internal.

Never put a Postgres message, prompt text or stack trace in `AppError.message`.
Log the cause with `lib/logger`.

## Client state and forms

Perito has no React Hook Form, no TanStack Query and no Zustand/Jotai. This is
deliberate.

- Server components read through `runQuery`. Data reaches islands as DTO props
  from `application/dto.ts`.
- Mutations are server actions returning `ActionResult<T>`. On success the
  action calls `revalidatePath` and the card calls `router.refresh()`.
- Zod validates at the boundary. Pure domain functions return field errors,
  such as `claimFormInputIssues`.
- One client `fetch` exists: `POST /api/claims`, for multipart upload.

### Forms

There are four forms and at most ten fields in one of them. Login uses
`useActionState` and works without JS. Intake uses an uncontrolled file input,
`FormData` and a route handler. The client email and claim form cards use local
`useState`. React Hook Form would add a second error channel next to
`ActionResult` for little gain. Revisit only for cross-field validation, a
multi-step form or field arrays.

### Server data

There is no client cache. The Next router cache plus `revalidatePath` is the
cache. TanStack Query would need client fetches, duplicate that cache and serve
stale cards after a worker write.

Claim cards poll while the worker owns the claim. `AutoRefresh` calls
`router.refresh()` on an interval, guarded by `document.visibilityState` and a
two-minute cap. A server-computed `claimWaitingForWorker` decides when to poll.
States that wait for a person never poll. The BDD steps still reload explicitly
where they assert a transition; the submission flow also proves the no-reload
path.

### Shared client state

There is no shared client store. Prop depth is one: page to card. Theme is
`next-themes`, sidebar open state is local plus a cookie, and the breakpoint is
`useSyncExternalStore`. Zustand/Jotai would duplicate server state that only the
worker changes. Revisit for a multi-step wizard, a bulk approvals queue with
optimistic updates, or offline drafts.

## Persistence

Drizzle is a query builder, not a repository. Each aggregate has a small
repository interface in `application/ports` and a Drizzle implementation in
`features/<feature>/adapters/persistence`.

Repositories map rows to domain objects or DTOs. `$inferSelect` and
`InferSelectModel` stay inside `src/db` and feature adapters.

Auth is the sanctioned exception: `src/lib/auth.ts` passes the Drizzle instance
to Better Auth.

## Claim intake and storage

Intake lives inside `features/claims` because documents belong to the claim
aggregate. The claim row, every document row and the `CLAIM_RECEIVED` case
event commit in one Postgres transaction.

```text
browser form -> POST /api/claims (nodejs, multipart)
             -> createClaimFromPacket
             -> DocumentStorage writes files
             -> claims repository transaction
             -> /claims/{id}
```

- `DocumentStorage` writes `{UPLOAD_DIR}/{claimId}/{documentId}.{ext}`. The
  original filename stays in Postgres; storage keys use UUIDs only.
- MIME is sniffed from magic bytes. PDF, PNG and JPEG are allowed. The browser
  `File.type` is ignored.
- `UPLOAD_MAX_FILE_BYTES` defaults to 10 MiB and `UPLOAD_MAX_TOTAL_BYTES` to
  25 MiB. A packet holds at most four files. The route rejects an oversized
  `content-length` before parsing, then the use case checks the real byte
  lengths.
- Files are written before the database transaction and removed when it fails.
  A process crash can leave an orphan file; no cleanup job exists yet.
- Uploads are never served statically. There is no download route in this
  slice.
- The demo packet is committed under `assets/demo-packet` and read by
  `FileDemoPacketSource`. `pnpm demo:packet` regenerates it.
- The local storage adapter stays in `features/claims` until a second feature
  needs storage. Then it moves to `features/storage` with its own port. This is
  a deliberate deviation from the integration guideline above.

## PDF text extraction

Every PDF becomes page-addressable text after intake. Extraction runs in the
worker, not in the request.

```text
browser upload -> createClaimFromPacket
               -> claims transaction: claim, documents, CLAIM_RECEIVED, jobs
               -> worker claims extract-document-pages
               -> DocumentStorage.read
               -> PdfTextExtractor (unpdf, lazy import)
               -> document_pages + documents.page_count
               -> DOCUMENT_PAGES_EXTRACTED
```

- One `extract-document-pages` job per PDF. The idempotency key is
  `extract-document-pages:{documentId}` and `maxAttempts` is 3.
- The job row commits with the claim, documents and `CLAIM_RECEIVED` event. No
  enqueue-after-commit path exists.
- `document_pages` stores one row per page: 1-based `page_number`, full `text`
  and `char_count`. NUL bytes are stripped before insert.
- `documents.extraction_status` moves `PENDING -> READY` or `FAILED`.
  `documents.page_count` is set on success and cleared on failure.
- Encrypted, broken and unreadable PDFs become a failed document, write a
  `DOCUMENT_EXTRACTION_FAILED` case event as `worker` and fail the job with a
  terminal `DocumentExtractionError`. The job dead-letters; the worker loop
  stays alive.
- A `READY` document short-circuits repeated jobs and returns its page count.
- Non-PDF documents get no job and stay `PENDING`. The extraction status is
  PDF-only; consumers filter `mime = application/pdf`.
- The claim page shows a compact document table. The document route
  `/claims/[id]/documents/[documentId]?page=n` renders a page index and one
  page of full text at a time. Full text never enters the claim detail payload.
- The document route is a server component. It loads document metadata, the
  page index and only the selected page text. Long pages scroll inside a
  fixed-height pane; long documents use the page index.
- No OCR and no page rendering. A scanned PDF has empty page text.
- Extraction stays in `features/claims` because documents belong to the claim
  aggregate. Move it to its own slice only when a second consumer exists.
- The worker is local-only until Slice 16 adds the Compose service. Production
  PDFs stay `PENDING` until then.

## LLM service and claim fact extraction

Claim facts come from PDF page text only. The intake email stays in the
`CLAIM_RECEIVED` event and never reaches the model in this slice.

```text
last PDF becomes READY
  -> replaceDocumentPages transaction
  -> claim row lock
  -> all PDFs READY?
  -> insert extract-claim-facts job (same transaction)
  -> worker loads claim, READY PDF pages, client/policy values
  -> redact NIF, email, phone and plate
  -> prompt: page blocks, 8k per page, 40k total
  -> Llm.generateObject (fixture or OpenRouter)
  -> restore placeholders
  -> validate shape and citation quotes against real pages
  -> one transaction: extractions, agent run, step, calls, claim state, events
  -> claim detail: facts table, citation links, quote panels, collapsed trace
  -> document route: page index + one page of text
```

- The facts job is `extract-claim-facts`, payload `{ claimId }`, idempotency key
  `extract-claim-facts:{claimId}`, `maxAttempts` 3. It inserts with
  `onConflictDoNothing` inside the last page-extraction transaction. There is
  no enqueue-after-commit path.
- `replaceDocumentPages` locks the claim row before checking PDF readiness.
  Without the lock, two concurrent last-PDF transactions can both miss the
  enqueue.
- A claim with a `FAILED` PDF never enqueues the facts job. Slice 4 owns the
  failed document.
- `Llm` is a capability slice: port, fixture adapter, OpenRouter adapter and
  composition selection. Claim fact rules, prompt, use case and persistence
  stay in `features/claims`.
- One `Llm` call per attempt. The use case owns the budget: primary, one
  corrective primary call (repair for invalid output/citations, plain retry for
  a transient failure), one fallback call, then escalation. Configuration
  failure stops immediately.
- The fixture adapter is deterministic, validates with the caller's schema and
  imports neither AI SDK nor OpenRouter. BDD and worker smoke use fixture mode.
- The live adapter lazy-loads `ai` and `@openrouter/ai-sdk-provider`, uses
  `createOpenRouter({ compatibility: "strict" })`, `usage: { include: true }`,
  `provider: { require_parameters: true }`, `generateText` with
  `Output.object(...)`, temperature 0 and `maxRetries: 0`. `generateObject` is
  deprecated in AI SDK 7.
- Every live call is bounded by `OPENROUTER_TIMEOUT_MS`. `Effect.timeoutOrElse`
  maps a timeout to `LlmTransientError`, and the `Effect.tryPromise` abort
  signal cancels the HTTP request when the fiber is interrupted.
- Cost comes from `providerMetadata.openrouter.usage.cost` and is stored as
  integer USD micros. A missing cost is `null`. Fixture calls cost 0.
- Redaction covers NIF, email, phone and plate with stable placeholders such as
  `[[PLATE_1]]`. Prompts and responses in `llm_calls` are redacted. Logs never
  contain a prompt, response, key or raw PII.
- A non-null value needs a citation. A null value needs confidence 0 and no
  citation. Quotes are matched after whitespace and case normalization against
  the real page text. Fabricated or paraphrased quotes are invalid output.
- Required fields: `policyNumber`, `insuredName`, `plate`, `description`.
  Missing required fields or any non-null field below confidence 70 move the
  claim to `NEEDS_HUMAN`. That is business state, not an error.
- High-confidence extraction moves `RECEIVED -> TRIAGED`. Escalation moves
  `RECEIVED -> NEEDS_HUMAN`. The transition, facts, trace and case events commit
  in one transaction. The use case never calls `transitionClaim` separately.
- `extractions` stores all nine fields, including nulls, and replaces the claim's
  facts on each successful run. `documentsPresent` is derived from claim
  documents in the UI; it is never sent to the model or persisted as a fact.
- `agent_runs`, `agent_steps` and `llm_calls` store the trace. One `llm_calls` row
  exists per actual call, including failures, repairs and fallback. Prompt
  version is `claim-facts/v1`. The trace UI shows metadata and call rows, not
  request/response text. The trace card shows a run metric strip (tokens, cost,
  latency, calls) and a call table; it opens for failed or escalated runs.
- The claim page renders facts in a flat, sortable table. It is a route-local
  client component inside a server page. Citation links open the document route
  at the cited page; the quote stays in the table.
- A terminal model failure writes a failed run, moves the claim to
  `NEEDS_HUMAN`, writes `CLAIM_FACTS_FAILED`, then fails the job with a terminal
  error. The job dead-letters and the worker loop survives.
- The worker is local-only until Slice 16. Production facts stay pending until
  the Compose worker service exists.

## Policy match and the coverage clause map

Policy match is deterministic. The model maps clauses; it never decides which
policy a claim belongs to.

```text
extract-claim-facts COMPLETED -> TRIAGED
  -> saveExtraction transaction: facts, run, state, events, match-policy job
  -> worker: match-policy (domain rule, no LLM)
  -> load facts + policy book, choose by policy number -> NIF -> name + plate
  -> one transaction: policy_id, client_id, match method, state, events,
     extract-policy-clauses job
  -> worker: extract-policy-clauses
  -> pick the claim's policy PDF (kind = POLICY, else the PDF with the number)
  -> redact, prompt with page markers, Llm.generateObject
  -> restore, validate quote, page, document and clause number
  -> one transaction: policy_clauses, run, step, calls, event
```

- The facts job enqueues `match-policy` inside `saveExtraction`, and only when
  the facts end in `TRIAGED`. The match job enqueues `extract-policy-clauses`
  inside its own transaction. No enqueue-after-commit path exists.
- Precedence is policy number, then NIF, then name + plate. A key that is
  present is authoritative: an unknown number or NIF escalates instead of
  falling back to a weaker key. Ambiguous keys escalate. The reason code is
  `UNMATCHED_POLICY` and the event payload carries the specific detail.
- `TRIAGED -> MATCHED` on a hit, `TRIAGED -> NEEDS_HUMAN` on a miss. Facts that
  end in `NEEDS_HUMAN` never enqueue a match. `NEEDS_HUMAN` has no resume edge
  in this slice.
- The match transaction sets `policy_id`, `client_id` and
  `policy_match_method`, writes `CLAIM_STATE_CHANGED` and
  `POLICY_MATCHED` or `POLICY_UNMATCHED`. The deterministic step writes no
  `agent_runs` row; the case event is its audit record.
- `policy_clauses` is claim-scoped: `claim_id`, `policy_id`, `document_id`,
  `clause_ref`, `title`, `coverage_topic`, `page_number`, `quote`,
  `confidence`, unique on `(claim_id, clause_ref)`. A policy-scoped row would
  point at another claim's document and break the citation link.
- The policy source is the claim's `kind = POLICY` PDF with text, else the PDF
  that prints the matched policy number. Manual uploads are `kind = OTHER`, so
  the text fallback is the common path. No policy document or no page text
  writes `POLICY_CLAUSES_SKIPPED` and completes the job.
- Prompt version is `policy-clauses/v1`; schema name is `policy_clauses`.
  Validation reuses the citation helpers from `domain/citation.ts` and adds
  document, page, printed clause number and duplicate checks.
- Both LLM steps share the budget in `application/cited-generation.ts`:
  primary, one corrective primary call, one fallback, then failure.
- `agent_runs.kind` is `CLAIM_FACTS` or `POLICY_CLAUSES`. The claim page renders
  one trace card per run.
- The clause step never changes claim state. Success keeps `MATCHED`. A terminal
  model failure writes a failed run and `POLICY_CLAUSES_FAILED`, then fails the
  job. Coverage answers are Slice 9's responsibility and must refuse to answer
  without clause citations.
- The policy card shows insurer, policy number, plate, franquia, period and
  how the policy matched. Clause rows link to the current claim's document
  route at the cited page. Pending, failed, skipped and no-policy-PDF states
  have separate copy.
- The seeded claim stays pre-linked with no documents and no facts. Policy
  match is proven by a demo-packet claim. The demo packet also carries
  `policy-wrong-number.pdf` for the mismatch scenario.

## Document checklist

After the policy match, a deterministic worker step decides what is missing for
an Atlântica auto claim. No model call, no tool loop and no `agent_runs` row.

```text
match-policy transaction -> MATCHED
  -> saveMatch enqueues extract-policy-clauses + check-documents
  -> worker: check-documents
  -> load claim state + document metadata
  -> evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, documents)
  -> one transaction: lock claim, replace checklist_items,
     MATCHED -> DOCS_CHECKED -> DOCS_PENDING | READY,
     two CLAIM_STATE_CHANGED events + DOCUMENTS_CHECKED
  -> claim detail: checklist card with evidence links
```

- The config lives in `features/claims/domain/checklists/atlantica-auto.ts` and
  the pure mapping in `features/claims/domain/checklist.ts`. The roadmap path
  `src/domain/checklists` is stale; the claims domain keeps the layer rules.
- The seven items are claim form, friendly statement, photos, budget or
  invoice, driving licence, vehicle registration and policy. The claim form is
  generated by Perito. The licence and the registration are optional in v1.
  `INVOICE` and `ESTIMATE` both satisfy the budget item.
- Matching is kind first. Photos also accept any image MIME, so a manual upload
  without a kind still counts. A `kind = OTHER` document may match by filename
  hint; that weak match is `NEEDS_REVIEW`, not `PRESENT`.
- Statuses are `PRESENT`, `MISSING`, `INVALID` and `NEEDS_REVIEW`. `INVALID`
  means the wrong MIME for the item or a required-text PDF with `FAILED`
  extraction. `NEEDS_REVIEW` means a filename-only match, multiple candidates
  for a single document item, or a required-text PDF with `PENDING` extraction.
- Only `PRESENT` satisfies a required item. Any other status on a required item
  moves the claim to `DOCS_PENDING`. Optional items never block.
- The job is `check-documents`, payload `{ claimId }`, idempotency key
  `check-documents:{claimId}`, `maxAttempts` 3. The match transaction enqueues it
  next to the clause job. The jobs are independent; a clause failure does not
  block the checklist.
- `saveChecklist` locks the claim row, compares the new item fingerprint with
  the stored rows, deletes and replaces all items, then writes the state and the
  events. A repeated run with the same fingerprint is a no-op.
- `checklist_items` is claim-scoped, unique on `(claim_id, item_key)`, and has a
  composite FK `(claim_id, evidence_document_id) -> documents(claim_id, id)`.
  The evidence link cannot point at another claim's document. `label`,
  `required`, `position` and `checked_at` are snapshots.
- The deterministic step writes no `agent_runs` row. `agent_runs.kind` only
  supports `CLAIM_FACTS` and `POLICY_CLAUSES`; the `DOCUMENTS_CHECKED` case
  event is its audit record.
- The claim page renders a route-local server card between the policy card and
  the facts table. It shows the required count, the status badge, one row per
  item, the detail and a link to the evidence document. Pending, unmatched and
  human-review states have separate copy.
- `DOCS_PENDING` is business state, not an error. The reply resume adds the missing document, enqueues a fresh check key and relies on `DOCS_PENDING -> READY`.
- The worker is local-only until Slice 16. Production claims stay at `RECEIVED`; the card shows the pending message.

## Client email, approvals and the mock outbox

The agent writes the message; a human sends it. The draft is deterministic and
the approval row is the gate.

```text
check-documents -> DOCS_PENDING
  -> saveChecklist (same tx): checklist_items, state, events,
     draft-client-email job
  -> worker: draft-client-email
  -> build PT-PT draft from the missing required items
  -> one transaction: approvals(PENDING) + CLIENT_EMAIL_DRAFTED
  -> claim detail: editable subject and body
  -> advisor approves
  -> EmailGateway.send (mock)
  -> one transaction: outbox(SENT) + approval(APPROVED) + CLIENT_EMAIL_SENT
  -> advisor clicks Simulate client reply
  -> one transaction: documents(FRIENDLY_STATEMENT) + CLIENT_REPLY_RECEIVED
     + extract-document-pages job + fresh check-documents job
  -> worker: check-documents -> READY
```

- The draft lives in `features/claims/domain/client-email.ts`. No prompt, no
  model call, no `agent_runs` row. The PT-PT item labels are keyed by checklist
  item key; the English checklist labels never reach the client.
- Job `draft-client-email`, payload `{ claimId }`, key
  `draft-client-email:{claimId}`, `maxAttempts` 3. The checklist enqueues it in
  `saveChecklist` only when the target is `DOCS_PENDING` and required items are
  missing. No enqueue-after-commit path.
- `approvals` is claim-scoped, `type = EMAIL_SEND`, status `PENDING`,
  `APPROVED` or `REJECTED`, payload `{ to, subject, body, missingItemKeys }`.
  The payload is Zod-validated on write and on read. One approval per claim in
  this slice; the partial unique index allows one pending row per claim and
  type.
- The claim stays `DOCS_PENDING` while the email waits. `AWAITING_APPROVAL` is
  reserved for form submission and cannot return to `DOCS_PENDING`.
- `EmailGateway` is a capability slice in `features/email`. The mock adapter is
  side-effect free. `EMAIL_GATEWAY=resend` throws at composition; no silent
  fallback.
- The outbox row is written by `ApprovalRepository.approveEmail` inside the
  decision transaction, not by the gateway. `approval_id` is unique and the
  approval row is locked, so a double approve cannot send twice. The advisor's
  edited subject and body are stored verbatim and copied back into the approval
  payload. The `CLIENT_EMAIL_SENT` event records the advisor email as the actor.
- Reject writes `REJECTED` with the reason and actor, moves
  `DOCS_PENDING -> NEEDS_HUMAN`, and writes `CLIENT_EMAIL_REJECTED` plus
  `CLAIM_STATE_CHANGED`. No outbox row.
- `simulateClientReply` stores `declaracao-amigavel.pdf` as
  `kind = FRIENDLY_STATEMENT` through `ClientReplySource`. The claim row lock
  and the friendly-statement check make repeated clicks a no-op. The reply
  document needs no text extraction to satisfy the checklist, so the re-check
  can run in parallel with `extract-document-pages`. The original
  `check-documents:{claimId}` key is unique, so the reply uses
  `check-documents:{claimId}:reply:{documentId}`.
- The reply PDF may enqueue `extract-claim-facts` from `replaceDocumentPages`.
  That key already exists and the insert is `onConflictDoNothing`; the use case
  also short-circuits with `ALREADY_EXTRACTED`.
- The email card is a route-local client island between the checklist and the
  facts table. It renders the pending draft, the sent message with the mock
  outbox line, the rejection reason, and the reply control after approval.
  `/approvals` is the cross-claim queue; see "Handover queue and resume".
- The seeded claim has no documents; the email flow is proven through the demo
  packet. The worker is local-only until Slice 16, so production claims stay at
  `RECEIVED`.

## Coverage pre-check and escalations

Coverage is a pre-check for an advisor. It cites stored policy clauses and stops
when the rules say a person must decide.

```text
check-documents -> READY
  -> saveChecklist (same tx): checklist_items, READY, events,
     assess-coverage job
extract-policy-clauses terminal outcome
  -> saveClauses / saveClausesFailure / recordSkip (same tx):
     assess-coverage:{claimId}:clauses job
worker: assess-coverage
  -> load claim, facts, stored clauses, prior claims, sensitive values
  -> deterministic rules: unsupported type, injury, unmatched policy,
     prompt injection, clause readiness
  -> pending clauses: skip NO_CLAUSES
  -> failed clauses: NEEDS_HUMAN + COVERAGE_NO_CLAUSES
  -> one bounded Llm call: coverage/v1, schema coverage_assessment
  -> validate cited refs, exclusion/franchise/deadline roles
  -> one transaction: run, step, calls, assessment + clause roles,
     escalation, state, events
  -> claim detail: coverage card, escalation card, trace card
```

- The step is not a tool loop. `get_policy_clauses` reads `policy_clauses` and
  `get_client_history` reads prior claims for the same client. There is no
  `tool_calls` table.
- Jobs use two keys. The checklist enqueues `assess-coverage:{claimId}` when it
  reaches `READY`. The clause step enqueues
  `assess-coverage:{claimId}:clauses` on success, terminal failure and skip. The
  dual trigger covers the parallel checklist and clause jobs. Both inserts are
  in the producing transaction.
- The step runs only from `READY`. `DOCS_PENDING`, `DOCS_CHECKED` and `MATCHED`
  skip as `NOT_READY`. `COVERAGE_CHECKED` and later skip as
  `ALREADY_PAST_COVERAGE`.
- Pre-model rules, in order: unsupported claim type, explicit injury
  (`extractions.injury = "true"`), unmatched policy, prompt-injection signal,
  clause readiness. Post-model rules, in order: exclusion match, not covered,
  needs review, confidence below 70.
- Only `COVERED` at confidence 70 or higher moves `READY -> COVERAGE_CHECKED`.
  Every other outcome moves `READY -> NEEDS_HUMAN`. The escalation card and the
  handover queue own the resume edge.
- A pre-model escalation writes an `ESCALATED` coverage run, no calls, an `OPEN`
  escalation and `COVERAGE_ESCALATED`. A model failure writes a `FAILED` run,
  `NEEDS_HUMAN`, `COVERAGE_MODEL_FAILED` and `COVERAGE_FAILED`, then fails the
  job terminal. A covered result writes a `COMPLETED` run and
  `COVERAGE_ASSESSED`.
- Prompt injection is a deterministic scan over the claim text, clause titles
  and quotes, and prior claim summaries. It is a signal, not a full detector.
  The detail names the location and never echoes the injected text.
- `coverage_assessments` is one current row per claim. Re-runs replace it; the
  append-only audit stays in `agent_runs` and `agent_steps`.
  `coverage_assessment_clauses` stores one role per cited clause (`CITED`,
  `EXCLUSION`, `FRANCHISE`, `DEADLINE`) with a composite FK to
  `policy_clauses(claim_id, clause_ref)`.
- `escalations` is append-only with one `OPEN` row per claim. Slice 9 writes
  coverage escalations only. Unmatched-policy and facts escalations keep their
  existing events and cards; do not backfill them.
- `agent_runs.kind` adds `COVERAGE`. The read path must map it, or the coverage
  run masquerades as claim facts.
- The coverage card sits after the client email card. It shows the verdict,
  summary, franquia from the policy record, notification deadline, cited
  clauses and confidence. The escalation card shows the reason, detail and that
  nothing was sent. Both are server components.
- The clean BDD path is load demo packet, approve email, simulate reply, then
  `COVERAGE_CHECKED` with a franchise citation. Injury, exclusion and no-clause
  cases are worker-smoke direct `READY` claims.

## Claim form fill and provenance

The form is filled by deterministic rules from the case record, then reviewed
by a human. `fill_claim_form` is not an LLM tool.

```text
assess-coverage -> COVERED
  -> saveCoverageOutcome (same tx): run, assessment, READY -> COVERAGE_CHECKED,
     events, fill-claim-form job
worker: fill-claim-form
  -> build fields: advisor edit > cited fact > policy/client record > computed
  -> load the committed AcroForm template
  -> pdf-lib fills, wraps and flattens
  -> DocumentStorage writes {claimId}/claim-form.pdf
  -> one tx: documents(CLAIM_FORM), form_fields, checklist CLAIM_FORM PRESENT,
     COVERAGE_CHECKED -> FORM_FILLED when every required field is present,
     CLAIM_FORM_FILLED
  -> claim detail: form card with provenance, advisor inputs, PDF preview
  -> advisor saves missing fields
  -> one tx: form_fields(ADVISOR_INPUT), CLAIM_FORM_INPUT_SAVED, refill job
  -> worker: regenerate the same document, FORM_FILLED
  -> GET /api/claims/[id]/documents/[documentId]/file
```

- The field config and the pure mapping live in
  `features/claims/domain/claim-form.ts`. `pdf-lib` stays in
  `adapters/pdf`, and the committed template is read by
  `adapters/demo/file-claim-form-template.ts`. Application code never touches
  the filesystem or `pdf-lib`.
- Precedence per field is advisor edit, cited extraction, stored policy or
  client record, computed value. A required field with no value is an advisor
  input and keeps the claim at `COVERAGE_CHECKED`; `FORM_FILLED` means the form
  is complete. `AWAITING_APPROVAL` and later skip as `ALREADY_PAST_FORM`.
- `form_fields` is claim-scoped, unique on `(claim_id, field_key)`,
  delete-and-replace on each fill, and snapshots label, template field,
  required flag, position, template version and the advisor who edited it. Fact
  sources keep the document, page and quote for the citation link.
- The template is `assets/claim-form/atlantica-auto-claim-form.pdf`, generated
  by `pnpm claim-form:template`. Its metadata subject carries
  `atlantica-auto-claim-form/v1`; the filler rejects a different version or a
  field set that does not match the config. Values are sanitized for the
  WinAnsi standard font; multiline fields are wrapped by measured width.
- One generated document per claim: `kind = CLAIM_FORM`, stable id, stable
  storage key, `extraction_status = READY` and no page rows. Regeneration
  updates the row because checklist evidence cascades on delete.
- The fill transaction also marks the optional `CLAIM_FORM` checklist item
  `PRESENT` with the generated document as evidence. It does not re-run
  `check-documents`, which only accepts `MATCHED`, `DOCS_CHECKED` and
  `DOCS_PENDING`.
- A terminal failure writes `CLAIM_FORM_FAILED`, keeps the claim at
  `COVERAGE_CHECKED` and dead-letters the job. No `agent_runs` row exists for
  this step; the case events are the audit record.
- The claim-scoped file route is authenticated, serves only `kind = CLAIM_FORM`
  with `inline` or `attachment` disposition and `no-store`. Packet uploads stay
  unserved.
- The form card sits after the coverage card. States are `NONE`, `PENDING`,
  `NEEDS_INPUT`, `FILLED` and `FAILED`. The card is a route-local client island
  and the server page passes the `ClaimFormView` DTO.
- The demo packet has no event date or place, so the clean flow fills the PDF
  and stops at `COVERAGE_CHECKED` with two advisor inputs. `@flow:form-fill`
  completes them and reaches `FORM_FILLED`. The demo packet stays four files.

## Submission, idempotency and the mock insurer

The claim leaves the desk only after a human approval. The worker submits it
through the mock Atlântica gateway, retries transient failures with the same
idempotency key, and writes exactly one receipt.

```text
FORM_FILLED
  -> advisor requests submission approval
  -> one tx: approvals(PENDING) + FORM_FILLED -> AWAITING_APPROVAL,
     CLAIM_SUBMIT_REQUESTED, CLAIM_STATE_CHANGED
  -> advisor approves
  -> one tx: submissions(PENDING) + approval(APPROVED) + submit-claim job,
     CLAIM_SUBMIT_APPROVED
  -> worker: submit-claim
  -> read the pinned claim form and verify the hash
  -> record attempt (submissions.attempts + 1, SUBMISSION_ATTEMPT)
  -> InsurerGateway.submit (mock)
  -> 503: submissions(RETRYING) + SUBMISSION_RETRY; job retries
  -> success: submissions(SUBMITTED) + AWAITING_APPROVAL -> SUBMITTED,
     SUBMISSION_SUCCEEDED, CLAIM_STATE_CHANGED
  -> claim detail: receipt card
```

- The gate is explicit. `requestSubmissionApproval` creates the
  `CLAIM_SUBMIT` approval and moves `FORM_FILLED -> AWAITING_APPROVAL` in one
  transaction. No submission row exists before the approval is approved. The
  approval key is `approval:CLAIM_SUBMIT:{claimId}`; the partial unique index
  allows one pending approval per claim and type.
- `approveSubmission` writes the `submissions` row and the `submit-claim` job
  inside the decision transaction. The gateway is never called by the server
  action. This is the opposite of the email path on purpose: the email gateway
  is synchronous and the outbox is the durable record; the insurer gateway
  needs worker retries.
- `InsurerGateway` is a capability slice in `features/insurer`. The mock adapter
  is side-effect free. `INSURER_GATEWAY=mock` is the only supported mode;
  composition fails fast otherwise. The port takes the claim id, the policy
  number, the PDF bytes, the idempotency key, the attempt number and the demo
  outage flag. The worker reads the bytes from `DocumentStorage`; the adapter
  never touches storage or the database.
- The mock reference is deterministic from the idempotency key:
  `ATL-<10 hex>`. Same key, same receipt. `simulateOutage` fails only attempt 1.
  A blank policy number returns a non-retryable 400. The outage flag lives on
  the durable `submissions` row, so a reload and a worker restart cannot lose
  it. Process memory is never used.
- `submissions` is claim-scoped and unique on `claim_id`, `approval_id`,
  `idempotency_key` and `reference`. One row per claim, updated per attempt.
  `form_document_id` uses the composite FK to `documents(claim_id, id)`;
  `form_sha256` pins the approved PDF. `submitted_at` and `reference` are the
  receipt. There is no per-attempt table; `submissions.attempts` and the case
  events carry the attempt history.
- The request, the approve action and the worker all read the form bytes and
  compare the pinned hash. A changed form is a terminal `FORM_CHANGED` failure.
  The claim form repository already refuses to regenerate after
  `AWAITING_APPROVAL`, so the pin is a second line of defence.
- Retry: `processNextJob` reschedules only when `AppError.retryable` is true and
  attempts remain. The claim stays `AWAITING_APPROVAL` between attempts; the
  submission row is `RETRYING` and the card says so. `RETRYING` remains
  unreachable as a claim state. The roadmap's "retryable failures return to the
  previous state" holds in effect: the claim never left the pre-submit state.
- Terminal failure: a non-retryable 400 or an exhausted 503 writes
  `submissions(FAILED)`, `SUBMISSION_FAILED`, and moves
  `AWAITING_APPROVAL -> NEEDS_HUMAN`. The job dead-letters. `DEAD` stays the
  claim-dead sink, not a business failure sink.
- Rejection writes `REJECTED`, the reason and the actor, moves
  `AWAITING_APPROVAL -> NEEDS_HUMAN`, and writes `CLAIM_SUBMIT_REJECTED` plus
  `CLAIM_STATE_CHANGED` and an OPEN `SUBMISSION_REJECTED` escalation. No
  submission row and no job. The resume edge is the handover resolve
  transaction.
- Idempotency is structural: `submissions.claim_id` unique, `reference` unique,
  `idempotency_key` unique, and the approval row is locked. A duplicate job
  reads `SUBMITTED` and completes with `ALREADY_SUBMITTED`; it does not call the
  gateway. A crash between the gateway call and the commit leaves the row
  `RETRYING`; the next attempt re-calls with the same key and writes the same
  reference.
- `submissions.attempts` counts gateway attempts; `jobs.attempts` counts
  deliveries. The card shows the submission attempts. `claims.attempts` stays
  unused.
- The receipt card sits after the claim form card and before the escalation
  card. States: `NONE`, `READY`, `AWAITING_APPROVAL`, `SUBMITTING`,
  `SUBMITTED`, `REJECTED`, `FAILED`. It is a route-local client island; the
  server page passes `ClaimSubmissionView`. The demo outage checkbox is on the
  card while the approval is pending; Slice 15 moves demo controls to
  `/settings`. `/approvals` is the cross-claim queue; see
  "Handover queue and resume".
- The seeded claim has no documents and never shows a submission. BDD uses the
  demo packet. The worker is local-only until Slice 16, so a production claim
  stays at `AWAITING_APPROVAL` after approval.

## Handover queue and resume

The agent stops when a person must decide. Every stop writes an escalation row
with a reason; the advisor reads the evidence and records a decision that moves
the claim on.

```text
worker step -> NEEDS_HUMAN
  -> saveExtraction / saveMatch / rejectEmail / rejectSubmission / recordFailure
     / saveCoverageOutcome
  -> one tx: claim state, events, OPEN escalation row
  -> /handover: reason, detail, evidence, recommended action, age/SLA
  -> advisor assigns and resolves
  -> one tx: escalation RESOLVED, claim transition, ESCALATION_RESOLVED,
     CLAIM_STATE_CHANGED, COVERAGE_OVERRIDDEN when applicable,
     follow-up job with a resume key
  -> worker runs the resumed step
```

- `escalations` is the single handover record. Slice 9 wrote coverage reasons
  only; the facts step, the policy match, the email rejection, the submission
  rejection and a terminal submission failure now write their own row in the
  same claim-locked transaction as the state change and the event.
- One `OPEN` row per claim (`escalations_open_claim_uq`). Every writer inserts
  with `onConflictDoNothing`, so a duplicate delivery cannot create a second
  open row. A resolve sets `RESOLVED` and frees the slot for a later handover.
- `escalations` stores `resolution`, `resolved_by`, `resolved_at` and
  `resolution_note`. `runId` points at the trace when the stop came from a model
  run. The recommended action, the SLA hours and the allowed actions are a pure
  playbook in `domain/handover.ts`; they are never stored.
- The resume plan is also pure (`resumePlan`). It is the only place that pairs a
  reason with an action and a target state. The resolve transaction re-checks
  the plan, checks `canTransitionClaimState` and locks both rows.
- `NEEDS_HUMAN` has six resume edges: `RECEIVED`, `MATCHED`, `DOCS_PENDING`,
  `READY`, `COVERAGE_CHECKED`, `FORM_FILLED`, plus `DEAD`. It is not a blanket
  edge. A reason/action pair outside the playbook is refused.
- Actions: `RERUN_FACTS` -> `RECEIVED`; `ASSIGN_POLICY` -> `MATCHED` with
  `policy_match_method = ADVISOR` and a clause + checklist job; `RERUN_COVERAGE`
  -> `READY`; `OVERRIDE_COVERAGE` -> `COVERAGE_CHECKED` with a fill job;
  `REDRAFT_EMAIL` -> `DOCS_PENDING` with a draft job; `REVISE_SUBMISSION` ->
  `FORM_FILLED` with no job; `CLOSE` -> `DEAD`.
- Injury and unsupported claim types can only be closed. A coverage verdict, a
  prompt-injection signal and a low-confidence assessment can be overridden with
  a required note. The override writes `COVERAGE_OVERRIDDEN` and the coverage
  card shows `OVERRIDDEN`: Perito did not confirm coverage, the advisor decided.
  No assessment row is written.
- `REVISE_SUBMISSION` does not enqueue a refill. A refill would rewrite the PDF
  after the advisor pins a new approval and fail the submission hash check. The
  advisor edits or regenerates from the form card, then requests approval.
- Resume keys keep the first key and append `:resume:{escalationId}`: facts,
  clauses, checklist, coverage and form. Email and submission approvals keep the
  first key and append the number of prior approvals of the same type. The key
  is bounded by real handovers, not by clicks.
- A resumed approval step accepts `resume` in the job payload and bypasses only
  the stale guard (`ALREADY_EXTRACTED`, `ALREADY_ASSESSED`, `ALREADY_DRAFTED`).
- Resubmission after a failed submission reuses the single `submissions` row:
  new approval, new hash, new idempotency key, status `PENDING`, attempts stay
  cumulative. The row id never changes.
- `/handover` lists `OPEN` rows oldest first (breached first in the header
  counts), with the reason, detail, recommended action, age/SLA, assignee,
  evidence links (facts, first citation, trace run, approval, submission,
  timeline) and a resolve form. `/handover` and `/claims/{id}` are revalidated
  after a decision.
- `/approvals` lists pending `EMAIL_SEND` and `CLAIM_SUBMIT` approvals across
  claims, oldest first, with age/SLA and a stale badge when the claim left the
  state that owns the gate. Approving from the queue is "approve as drafted";
  the claim card owns the email editor and the outage toggle.
- Eval claims are hidden from both queues (`claims.is_eval = false`). The eval
  runner stops at `DOCS_PENDING` and leaves pending email approvals behind.
- The seeded adversarial cases are inputs only: `scripts/demo-handover.sql`
  writes four claims with documents, page text, cited facts and policy clauses,
  plus one job each. The worker produces the escalation and the trace. Both
  seeds run the same SQL; `seed.mjs` writes the hashed seed event itself. The
  inserts never update an existing row, so a restart cannot undo a decision.
- Production shows the four handovers once the Slice 16 worker drains the seeded
  jobs. Before that the claims stay at `READY` or `TRIAGED`.
- The resolve transaction never writes `outbox` or `submissions`. A handover
  decision can create a draft approval or a submission approval request, but
  never a send.

## Demo reset, demo controls and auto refresh

The demo workspace can be restored in one action, and the claim page refreshes
itself while the worker owns the claim.

```text
/settings or POST /api/demo/reset
  -> resetDemoData
  -> DemoSeedSource: scripts/demo-seed.json + demo-claim.sql + demo-handover.sql
  -> DemoResetRepository transaction:
       pg_advisory_xact_lock
       delete jobs (orphans and non-eval claims)
       delete claims where is_eval = false   (children cascade)
       delete seeded policies and clients
       execute each seed statement
       appendCaseEvents for the five seeded CLAIM_RECEIVED events
  -> DocumentStorage.clearExcept(eval claim ids)
  -> revalidatePath
```

- The reset lives in `features/claims`. Claims own the seeded rows, the audit
  appender and the upload storage. A separate `features/demo` slice would need
  `appendCaseEvents` or a second hash implementation.
- Delete, not truncate. `TRUNCATE claims CASCADE` truncates `eval_cases` and
  wipes the eval history. The reset keeps `eval_runs`, `eval_cases`,
  `eval_results` and eval claims.
- One transaction. The advisory lock serializes two resets. Jobs are deleted
  first so no new demo work is claimed. A handler that already holds the claim
  row lock makes the reset wait; a late writer for a deleted random-id claim
  fails its foreign key.
- The SQL files carry a `-- @@statement` comment between statements. The app
  splits on it and runs each statement through the transaction. The seeds still
  send the whole file through the driver.
- `scripts/demo-seed.json` is the shared id and event list for `seed.ts`,
  `seed.mjs` and the reset. `scripts/case-event-hash.mjs` mirrors the TS hash;
  a unit test pins parity.
- Uploads are cleared by `clearExcept(evalClaimIds)`. It lists `UPLOAD_DIR`,
  removes every directory that is not an eval claim id, and also removes orphan
  files. Eval uploads survive.
- `DEMO_RESET_TOKEN` gates only `POST /api/demo/reset`. The token comparison is
  SHA-256 plus `timingSafeEqual`. No token configured is a 404, a wrong token a
  403, and the body must be `{ "confirm": "RESET" }`. The settings action uses
  the login session; the token is the machine gate.
- `DEMO_MODE` shows the demo banner. `DEMO_NOW` fixes the seeded event date.
  The worker keeps real time, so escalation age and handover SLA stay honest.
  A seed clock cannot make them deterministic.
- `/settings` is a server page with small client islands: reset, load demo
  packet, simulate client reply, outage links, eval status and runtime adapters.
  The packet and reply actions are the same server actions as the claim pages.
- The outage control is a deep link to `/claims/{id}?outage=1#claim-submission`.
  The flag stays durable on `submissions.simulate_outage`; there is no global
  toggle table.
- Evals are not started from the UI. The runner drains the global queue and the
  production image has no `tsx`; the card links to `/evals` and shows the CLI.
- Auto-refresh is `src/components/auto-refresh.tsx`. The page computes
  `claimWaitingForWorker` and passes it as `active`. Worker states poll; states
  that wait for a person do not. `COVERAGE_CHECKED` polls only while the form is
  `PENDING`; `AWAITING_APPROVAL` only while the submission is `SUBMITTING`. It
  skips hidden tabs, throttles to one refresh per second, and stops after two
  minutes.
- The timeline polls while the claim state is a worker state. `/evals` polls
  while the latest run is `RUNNING`. `/approvals` and `/handover` do not poll;
  they wait for a person.

## Case timeline, trace viewer and audit chain

The case record is inspectable after the fact. Every business event is
hash-chained per claim; model runs have a per-run trace page and a
metadata-only JSON export.

```text
business transaction
  -> appendCaseEvents(tx, events)
  -> lock claim row
  -> seq = max(seq) + 1
  -> hash = sha256(canonical(event + prev_hash))
  -> insert case_events
  -> update claims.audit_head_hash + audit_event_count
  -> claim page: AuditBadge
  -> /claims/{id}/timeline: events ordered by seq
  -> /claims/{id}/audit: chain table
  -> /claims/{id}/runs/{runId}: agent_run, steps, calls
  -> GET /api/claims/{id}/runs/{runId}/trace: allowlisted JSON
```

- `case_events` stores `seq`, `prev_hash`, `hash` and `hash_version`. `seq` is
  per claim, assigned under the claim row lock. The unique keys are
  `(claim_id, seq)`, `(claim_id, hash)` and `(claim_id, prev_hash)`, the last
  two partial on non-null values.
- `claims.audit_head_hash` and `claims.audit_event_count` anchor the tail. The
  verifier compares the head to the last hash and the count to the row count,
  so deleting the final event is detected.
- `appendCaseEvents` in `adapters/persistence/case-event-log.ts` is the only
  place allowed to insert a case event. It normalizes the payload through
  JSON, hashes the canonical object and updates the claim head in the same
  transaction. A policy test bans direct `insert(caseEvents)` outside the
  helper.
- Canonical hashing uses sorted object keys, ISO 8601 UTC milliseconds and the
  fields `v`, `claimId`, `seq`, `id`, `actor`, `type`, `payload`, `createdAt`
  and `prevHash`. The hash version is `sha256/v1`.
- The chain is tamper-evident, not tamper-proof. No trigger blocks UPDATE or
  DELETE. A single modified row, an interior deletion or a deleted tail fails
  verification. A database-level attacker who rewrites the whole chain and the
  head is out of scope for this slice.
- Legacy events have null `hash`/`prev_hash`/`hash_version`. The verifier
  reports `VERIFIED_WITH_LEGACY_PREFIX` when only the older prefix is
  unhashed, and `LEGACY` when no event is hashed. The migration backfills
  `seq` and `audit_event_count`, not hashes.
- The timeline is `case_events` only. It does not union `jobs` or
  `agent_runs`. Submission retries are `SUBMISSION_ATTEMPT` and
  `SUBMISSION_RETRY` events. Worker delivery retries stay in `jobs.attempts`.
- `/claims/{id}/timeline` is a server page. It shows the claim header, the
  audit badge, the total event count and events ordered by `seq`. Pagination
  uses `?before=<seq>` with 50 events per page. Event detail is allowlisted per
  type; it never echoes the raw payload, intake email or email recipient.
- `/claims/{id}/audit` shows the verification status, checked and legacy
  counts, head hash and one row per event with hash prefixes. The JSON route
  `GET /api/claims/{id}/audit` is authenticated and `no-store`.
- `scripts/audit-chain.ts` verifies one claim or all claims. `pnpm audit:chain`
  exits non-zero on a broken chain.
- `/claims/{id}/runs/{runId}` is claim-scoped and 404s for a run from another
  claim. It shows the run kind, status, model, prompt version, tokens, cost,
  latency, errors, `agent_steps` and `llm_calls`.
- The trace JSON is metadata only. It includes the run, steps (redacted
  input/output) and call rows, but never `llm_calls.request`,
  `llm_calls.response`, prompt text, response text, storage keys, bytes,
  headers, environment values or client PII. It is authenticated,
  `content-disposition: attachment`, `private, no-store` and `nosniff`.
- Deterministic steps write no `agent_runs` row. There is no `tool_calls`
  table; `agent_steps` is the step/tool record for a model run. The roadmap's
  `tool_calls` entry is stale until a real LLM tool boundary exists.
- The trace page's steps are re-redacted on read with the claim's NIF, email,
  phone and plate, plus a secret-key denylist. Prompt and response text are
  never rendered or exported.

## Evals

The eval suite proves the agent works beyond the demo packet. It runs the real
pipeline against 18 synthetic claims and stores the result for `/evals`.

```text
scripts/run-evals.ts
  -> build deterministic fixtures from EVAL_CASES
  -> eval_runs (RUNNING)
  -> createClaimFromPacket({ isEval: true })
  -> runWorkerOnce + workerHandlers (real jobs, retries, dead-letter)
  -> loadSnapshot
  -> scoreEvalCase (pure domain)
  -> eval_cases + eval_results (one transaction per case)
  -> aggregateEvalMetrics
  -> eval_runs (COMPLETED)
  -> delete older eval claims and uploads
```

- `src/features/evals/domain` owns the dataset, scoring and metrics. It is pure
  and unit-tested.
- `src/features/evals/application` owns the read use case, DTOs and the
  `EvalRepository` port.
- `src/features/evals/adapters/persistence` owns the Drizzle queries.
- `scripts/run-evals.ts` is the composition point for the real claims and jobs
  use cases. It uses `runWorkerOnce` and `workerHandlers`, like the worker
  smoke. No queue API change.
- `claims.is_eval` hides eval claims from `listSummaries`. `findDetailById`
  still returns them and the detail page shows an `Eval case` badge.
- `eval_cases.claim_id` links a case to its claim. There is no
  `claims.eval_run_id`; the link avoids a circular schema dependency.
- `eval_cases` is the per-case summary. `eval_results` is one row per
  assertion. There is no `tool_calls` table.
- The runner creates one case at a time and drains the queue. It never calls an
  approval action. The pipeline stops at `DOCS_PENDING`, `NEEDS_HUMAN`,
  `COVERAGE_CHECKED` or `FORM_FILLED`.
- Fixture facts support all nine fields through explicit labels:
  `NIF:`, `Data do sinistro:`, `Local do sinistro:` and `Opositor:`. The demo
  packet uses different labels, so its extraction is unchanged.
- `pnpm eval:mock` is the CI mode: fixture LLM, mock gateways, no network, test
  database only. `pnpm eval` is the manual live mode.
- Fixture cost is zero. `/evals` labels the run mode.
- Only the latest run keeps its claims and uploads. Older runs keep metrics and
  assertions with `claim_id` null. The last 10 runs are kept.
- Mock evals do not measure prompt quality. A prompt snapshot test pins the
  system prompts; the live eval measures the delta.

## Tests

- `pnpm test:unit`: pure domain logic, adapter mapping, retry classification.
- `pnpm test:arch`: dependency-cruiser plus policy tests.
- `pnpm test:worker`: real-DB worker smoke on `perito_e2e`, including the audit chain tamper and tail-deletion cases and eval claim isolation.
- `pnpm eval:mock`: real-DB eval suite on `perito_e2e`, fixture LLM, no network.
- `pnpm test:bdd`: Playwright + playwright-bdd against Next.js and Postgres. `@flow:timeline` covers the timeline, audit badge/page and trace JSON. `@flow:evals` covers the eval dashboard and claim isolation. `@flow:approvals` covers the cross-claim email queue. `@flow:handover` covers the seeded adversarial cases and a reject -> redraft -> resume round trip.
- `pnpm verify`: format check, lint, typecheck, arch, unit.
- `pnpm format`: prettier over the repo. `src/components/ui` and `.opencode`
  are ignored, so generated and agent files keep their own style.

No service tests with mocked repositories. BDD covers use cases through the
real database. Unit tests are for pure logic and adapters.

E2E uses a separate `perito_e2e` database on port `5433`. The reset script
refuses a name that does not end in `_test` or `_e2e`. Feature adapters are
selected by environment: mock email, mock insurer, fixture LLM.

`e2e/global-setup.ts` starts a real worker for the browser suite against
`DATABASE_URL_TEST ?? DATABASE_URL`, with the same `_test`/`_e2e` guard. It
skips when `PW_BASE_URL` is set, so production smoke never starts a local
worker. Teardown sends SIGTERM to the worker process group, then SIGKILL after
five seconds.

Worker handlers are typed as `JobHandlers<AppServices>`. `processNextJob` is
generic over the handler environment and defaults to `never`, so pure handler
sets stay easy to test. Handlers never call `runEffect` themselves.

## Adding a feature

1. Write the Gherkin scenario in `e2e/features`.
2. Add domain types and rules.
3. Add ports and use cases in `application`.
4. Add the adapter in `features/<feature>/adapters`.
5. Wire the layer in `composition`.
6. Add DTOs and the feature `index.ts`.
7. Build the page or action in `app`.
8. Run `pnpm test:arch`, `pnpm test:unit`, `pnpm test:bdd`.
9. Open a PR with a Mermaid diagram and a recording.
