<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Perito — agent guide

## What this is

Perito is a solo hackathon project for the **FRANK Winter 2026** hackathon, Software Engineer challenge. The product is an AI claims operator for Portuguese insurance advisors. It focuses on auto claim intake and filing: read a packet, extract facts with citations, check the policy, find missing documents, draft the client email, fill the claim form, get human approval, submit through a mock insurer gateway, and log everything.

The demo is synthetic. No real client data, no real insurer connection.

Implementation roadmap: `.opencode/plan/roadmap.md`. Read it before starting a new slice.

## Current state

Scaffold, engineering guardrails, claim domain schema and seeded demo claim. Auth, database, Effect runtime, UI shell, standard error boundary, BDD harness, CI gate, the claim detail read path, the durable worker/job queue, claim intake with local document storage, PDF text extraction into page rows, citation-backed claim fact extraction, deterministic policy match, the coverage clause map with page citations, the document checklist, the deterministic client email with human approval and a mock outbox work, and the citation-backed coverage pre-check with hard escalation rules and an escalation card work. The reply resume clears the missing document. The deterministic claim form fill with `pdf-lib` and field-level provenance works. Submission through the mock insurer gateway works: a `CLAIM_SUBMIT` approval gate, one `submissions` row per claim, worker retry on 503, terminal 400 to `NEEDS_HUMAN`, and a receipt card. The case timeline, per-run trace viewer, metadata-only trace JSON and per-claim hash-chained case events work. The eval suite runs 18 synthetic claims through the real pipeline, stores `eval_runs`/`eval_cases`/`eval_results`, and renders the latest run on `/evals`; `pnpm eval:mock` is the CI mode and `pnpm eval` is the manual live mode. The handover queue works: every stop writes an escalation row, `/handover` shows the reason, the evidence and a recommended action, and an advisor can assign, resolve and resume with audited transitions and fresh job keys. `/approvals` is a real cross-claim queue. Four seeded adversarial cases (injury, exclusion, unmatched policy, prompt injection) run through the real worker. `/settings` now holds the demo controls: a one-transaction reset, the demo packet, the simulated client reply, the submission outage link and the eval status. The worker is local-only until Slice 16 adds the Compose service.

Do not assume product features exist because they are described in the README. Check the code.

## Stack and versions

- Next.js 16.4.6 App Router, React 19.3, TypeScript 5.9
- Tailwind CSS 4, shadcn/ui dashboard block (`radix-nova` style)
- Postgres 17, Drizzle ORM 0.45, `postgres` driver
- Better Auth 1.7 + `@better-auth/drizzle-adapter`
- Effect 4.1 LTS, `@effect/vitest`, Vitest 5
- AI SDK 7 + `@openrouter/ai-sdk-provider` 3
- `unpdf`, `pdf-lib`
- pnpm 12, Node 24

## Commands

```bash
pnpm dev
pnpm build
pnpm start
pnpm lint
pnpm format           # prettier --write
pnpm format:check     # prettier --check, first step of verify
pnpm typegen
pnpm typecheck
pnpm test              # unit + architecture policy
pnpm test:unit
pnpm test:arch
pnpm test:bdd
pnpm test:bdd:smoke
pnpm test:bdd:prod
pnpm test:worker       # real-DB queue/worker smoke
pnpm evals:build       # regenerate eval fixtures + ground truth
pnpm eval              # live OpenRouter eval, manual
pnpm eval:mock         # fixture eval suite, CI
pnpm verify            # format + lint + typegen + typecheck + arch + unit
pnpm verify:full       # verify + build + test DB reset + worker smoke + BDD
pnpm worker            # local worker process
pnpm worker:dev        # local worker with watch
pnpm job:enqueue       # enqueue a test job
pnpm db:up
pnpm db:down
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm db:studio
pnpm demo:packet      # regenerate assets/demo-packet
pnpm db:test:create
pnpm db:test:reset
pnpm feature:branch "slug"
pnpm fix:branch "slug"
pnpm record:flow @flow:name
pnpm attach:recording <pr> <video>
pnpm auth:generate
```

Local Postgres runs on port `5433` via `compose.dev.yaml`. The database is dedicated to this project. Never point `DATABASE_URL` at another project's database.

## Environment

Copy `.env.example` to `.env`. Required:

- `DATABASE_URL`
- `DATABASE_URL_TEST` (separate `perito_e2e` database; never the dev URL)
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `DEMO_EMAIL`
- `DEMO_PASSWORD`
- `DEMO_MODE` (default `true`; shows the demo banner)
- `DEMO_RESET_TOKEN` (optional; 32+ chars; gates the settings reset and `POST /api/demo/reset`; unset in production disables the reset)
- `DEMO_NOW` (optional ISO date; fixes only the seeded audit event date)
- `EMAIL_GATEWAY=mock`
- `INSURER_GATEWAY=mock`
- `LLM_MODE=live` for the demo, `fixture` for BDD
- `OPENROUTER_API_KEY` (required when `LLM_MODE=live`; fixture mode needs no key)
- `OPENROUTER_MODEL_PRIMARY=deepseek/deepseek-v4.1-flash`
- `OPENROUTER_MODEL_FALLBACK=z-ai/glm-5.3-flash`
- `OPENROUTER_TIMEOUT_MS=20000` (per live LLM call)
- `WORKER_POLL_MS`, `WORKER_LEASE_MS`, `WORKER_BACKOFF_BASE_MS`, `WORKER_BACKOFF_MAX_MS` (defaults work locally)
- `WORKER_ID` (optional; defaults to host, pid and a random suffix)
- `UPLOAD_DIR` (defaults to `./uploads`; production uses `/data/uploads`)
- `UPLOAD_MAX_FILE_BYTES` (default `10485760`)
- `UPLOAD_MAX_TOTAL_BYTES` (default `26214400`)

Never commit `.env`. `.env.example` is committed.

## Architecture rules

1. **Postgres is durability.** The worker state machine persists every step. Effect is the in-process runtime, not the queue.
2. **The worker shares the composition root.** Next and `src/worker` use `AppLayer` and `runEffect`. `src/composition/app-layer.ts` is not `server-only`; the policy test keeps the runtime out of `.tsx` files. `src/worker` never imports `@/db`, Drizzle or feature adapters.
3. **Deterministic core, LLM at the edges.** LLM calls only inside bounded steps with Zod schemas. No free-form agent loop controlling side effects.
4. **Zod is the single schema layer.** Use Zod for AI SDK tools, structured output, forms and server actions. Do not introduce Effect Schema for the same data.
5. **Hexagonal modules, Effect composition.**
   - `src/features/<feature>/domain` — pure rules. No React, Next, Effect, Drizzle or DB.
   - `src/features/<feature>/application` — use cases, ports, DTOs. No Next, React, Drizzle or DB.
   - `src/features/<feature>/ui` — feature components. No adapters, DB or Drizzle.
   - `src/features/<feature>/index.ts` — public API. DTOs and use cases only.
   - `src/features/<feature>/adapters` — Drizzle repositories and third-party gateways. No React, Next or `app`.
   - `src/composition/app-layer.ts` — the only file that binds ports to adapters.
   - `src/effect/runtime.ts` — `ManagedRuntime` and `runEffect`.
   - `src/effect/services/*` — shared infrastructure services: `Db`, `Clock`, `Logger`.
   - `src/db/*` — Drizzle schema and client only.
   - Cross-feature integrations (LLM, email, insurer, storage) are their own `src/features/<capability>` slices with their own ports and adapters. Do not create a global `src/adapters` ring.
6. **Auth stays outside Effect.** Read the Better Auth session in server components/actions, pass plain data into Effects.
7. **Human gates are states.** Sending a client email and submitting a claim require approval. Never auto-send.
8. **Idempotency.** Every outbound effect has an idempotency key. Retries must not duplicate a submission.
9. **No PII in prompts.** Redact NIF, phone, email and plate before model calls; restore after. Use synthetic data in the demo.
10. **Citations required.** Any coverage answer must cite a policy clause and page. Low confidence escalates.
11. **Shadcn imports use `cn` from the `cn` package.** UI components in `src/components/ui` import `cn` from `"cn"`; do not churn them to `@/lib/utils`.
12. **The DB schema never reaches the UI.** Drizzle types and row shapes stay in `src/db` and feature adapters. UI receives DTOs from `application/dto.ts`.
13. **Errors are mapped at the boundary.** Server actions return `ActionResult<T>`. Route handlers return RFC 9457 `application/problem+json`. UI receives `AppErrorShape`. Never leak a cause, stack or database message.

Full layer map and rules: `docs/architecture.md`. PR process: `docs/pr-workflow.md`.

## Next.js 16 notes

- `middleware.ts` is replaced by `proxy.ts`. We currently do not use either; the `(app)` layout guards auth.
- `cacheComponents` and `partialPrefetching` stay at their defaults (disabled) to keep dynamic auth pages simple. Do not enable them without checking Suspense requirements.
- `serverExternalPackages` is not set. Effect builds through Turbopack today; add the option only if bundling breaks.
- `cookies()` and `headers()` are async. Await them.
- Route types are generated; `LayoutProps<"/">` is valid.

## Auth notes

- Better Auth config: `src/lib/auth.ts`.
- Handler: `src/app/api/auth/[...all]/route.ts`.
- Session helpers: `src/lib/session.ts`.
- Login action: `src/app/login/actions.ts`.
- Logout action: `src/lib/actions/auth.ts`.
- Auth schema: `src/db/auth-schema.ts`, generated by `pnpm auth:generate`. Do not hand-edit.
- Seed script: `scripts/seed.ts`. It uses `hashPassword` from `better-auth/crypto` and closes the Postgres client.
- The login UI is one password field with a fixed demo email.
- If auth config changes, regenerate the schema and run `pnpm db:generate && pnpm db:migrate`.

## Intake notes

- `POST /api/claims` is a nodejs route handler. It accepts multipart form data: `emailSubject`, optional `emailBody`, optional `policyNumber`, and 1–4 `files`.
- Magic bytes decide MIME. PDF, PNG and JPEG only. Manual uploads store `kind = OTHER`; `FileDemoPacketSource` maps the demo kinds.
- The claim, every document and the `CLAIM_RECEIVED` event commit in one transaction. Files are written first and removed when the transaction fails.
- Storage keys are `{claimId}/{documentId}.{ext}`. Original filenames stay in Postgres. Uploads are never served.
- `loadDemoPacketAction` creates a claim from `assets/demo-packet`. Regenerate the files with `pnpm demo:packet`.
- Keep the local storage adapter inside `features/claims` until a second feature needs storage.

## Extraction notes

- `createWithDocuments` inserts one `extract-document-pages` job per PDF in the same transaction as the claim, documents and `CLAIM_RECEIVED` event.
- The job idempotency key is `extract-document-pages:{documentId}`. `maxAttempts` is 3.
- `extractDocumentPages` reads bytes through `DocumentStorage.read`, calls `PdfTextExtractor`, and writes `document_pages` plus the document status in one transaction.
- `documents.extraction_status` is `PENDING`, `READY` or `FAILED`. `READY` short-circuits a repeated job.
- Encrypted, broken and unreadable PDFs become `FAILED`, write `DOCUMENT_EXTRACTION_FAILED` with actor `worker`, and fail with a terminal `DocumentExtractionError`. The job dead-letters; the worker loop survives.
- Non-PDF documents get no job and stay `PENDING`. Filter `mime = application/pdf` when checking extraction readiness.
- Strip NUL bytes before storing page text. Postgres rejects `\u0000`.
- The claim page shows a compact document table. The document route `/claims/[id]/documents/[documentId]?page=n` renders a page index and one page of full text at a time. Full page text never enters the claim detail payload.
- No OCR and no page rendering. Scanned PDFs have empty page text.
- Extraction stays inside `features/claims` until a second consumer exists.
- Production has no worker service until Slice 16. Live PDFs stay `PENDING` until then.

## Claim facts and LLM notes

- `Llm` lives in `features/llm`: port, fixture adapter, OpenRouter adapter. Claim fact rules, prompt building, the use case and the persistence adapter stay in `features/claims`.
- The job is `extract-claim-facts`, payload `{ claimId }`, idempotency key `extract-claim-facts:{claimId}`, `maxAttempts` 3.
- `replaceDocumentPages` locks the claim row, then inserts the facts job only when every PDF is `READY`. The job row commits with the pages, document status and `DOCUMENT_PAGES_EXTRACTED`. A `FAILED` PDF means no facts job.
- The prompt uses PDF pages only. The intake email stays in `CLAIM_RECEIVED` and is not sent to the model in this slice.
- Redact NIF, email, phone and plate before the call. Restore placeholders in values and quotes before validation and persistence. Trace request/response payloads are redacted. Never log a prompt, response, API key or raw PII.
- `claim-facts/v1` is the prompt version. `claimFactsSchema` is the Zod contract. Required fields: `policyNumber`, `insuredName`, `plate`, `description`. Low confidence is below 70.
- A null value needs confidence 0 and no citation. A non-null value needs a real citation. Quotes match after whitespace and case normalization. Fabricated or paraphrased quotes trigger repair, then fallback, then escalation.
- Call budget: primary, one corrective primary call (repair or transient retry), one fallback, escalate. A configuration failure stops immediately.
- High confidence moves `RECEIVED -> TRIAGED`. Missing required fields or low confidence move `RECEIVED -> NEEDS_HUMAN`. Facts, trace, state and case events commit in one transaction. Do not call `transitionClaim` from this path.
- `extractions` stores all nine fields, including nulls, and replaces the claim's facts on each successful run. Booleans are `true`/`false` text. `documentsPresent` is derived in the UI, never persisted as a fact.
- `agent_runs`, `agent_steps`, `llm_calls`: one call row per actual model call, including failures and repairs. Run statuses: `RUNNING`, `COMPLETED`, `ESCALATED`, `FAILED`. The run row is written in the final transaction with its terminal status; no pre-call `RUNNING` row.
- The trace card is a route-local client island: header with status/model/prompt, a 4-cell metric strip (tokens, cost, latency, calls) and a call table. It opens on `FAILED`/`ESCALATED` or click.
- The claim detail page shows a compact, sortable facts table. Citation chips open the document route at the cited page; the quote stays in the facts table. The page remains a server component with route-local client islands.
- The policy card shows the insurer, number, plate, franquia, period, match method and the coverage clause list. Clause links use the current claim's document route. Empty states distinguish pending, failed and no-policy-PDF.
- The document route is server-rendered. It loads document metadata, the page index and only the selected page text. Long pages scroll inside a fixed-height pane; long documents use the page index instead of a full text dump.
- The claim detail read path no longer loads `document_pages` text or 400-character previews.
- The fixture adapter is deterministic, schema-validates its own output and imports neither AI SDK nor OpenRouter. BDD and worker smoke run fixture mode; no network, no API key.
- The live adapter lazy-loads `ai` and `@openrouter/ai-sdk-provider`, uses `createOpenRouter({ compatibility: "strict" })`, `usage: { include: true }`, `provider: { require_parameters: true }`, `generateText` with `Output.object(...)`, temperature 0 and `maxRetries: 0`. `generateObject` is deprecated in AI SDK 7.
- Every live call is bounded by `OPENROUTER_TIMEOUT_MS` through `Effect.timeoutOrElse`. The `Effect.tryPromise` thunk declares `(signal)` and passes it to `generateText` as `abortSignal`, so an interrupted fiber aborts the HTTP request. A timeout maps to `LlmTransientError`, so the existing call budget retries it.
- Cost is `providerMetadata.openrouter.usage.cost` in integer USD micros. Missing cost is `null`. Fixture cost is 0.
- A terminal model failure writes a failed run, moves the claim to `NEEDS_HUMAN`, writes `CLAIM_FACTS_FAILED`, then fails the job with a terminal error. The job dead-letters; the worker loop survives.
- Production has no worker until Slice 16. Live facts stay pending until then.

## Policy match and clause notes

- Match is deterministic and lives in `features/claims/domain/policy-match.ts`. `match_policy` is not an LLM tool: it reads the stored facts and the policy book. The model only maps clauses.
- Jobs: `match-policy` (deterministic, payload `{ claimId }`, key `match-policy:{claimId}`) and `extract-policy-clauses` (LLM, key `extract-policy-clauses:{claimId}`), both `maxAttempts` 3.
- The facts job enqueues `match-policy` inside `saveExtraction` only when the state becomes `TRIAGED`. The match job enqueues the clause job inside its own transaction when the state becomes `MATCHED`. No enqueue-after-commit path.
- Precedence: policy number, then NIF, then name + plate. Each key is authoritative when present: a present but unknown number or NIF escalates instead of falling back. Only an absent key falls through. Reason code is always `UNMATCHED_POLICY`; `detail` carries the specific mismatch. Ambiguous keys escalate.
- `TRIAGED -> MATCHED` on a hit, `TRIAGED -> NEEDS_HUMAN` on a miss. Facts `NEEDS_HUMAN` never enqueues a match, and `NEEDS_HUMAN` has no edge back yet.
- The match transaction writes `policy_id`, `client_id`, `policy_match_method`, the state, `CLAIM_STATE_CHANGED` and `POLICY_MATCHED` or `POLICY_UNMATCHED`. The match step writes no `agent_runs` row; the case event is its audit record.
- `policy_clauses` is claim-scoped (`claim_id` + `policy_id` + `document_id`), unique on `(claim_id, clause_ref)`. Policy-scoped rows would break the claim-local document link.
- Policy source: the claim's `kind = POLICY` PDF, else the READY PDF that prints the matched policy number. Manual uploads are `kind = OTHER`, so the text fallback matters. No policy document or no page text writes `POLICY_CLAUSES_SKIPPED` and completes the job.
- `policy-clauses/v1` is the prompt version. Schema name `policy_clauses`. After restore, `policyClauseIssues` checks the quote against the real page, the page exists, the document is the policy document, the ref is printed on the page and refs are unique.
- The clause step keeps the claim in `MATCHED` on success and on terminal failure. A failed run and `POLICY_CLAUSES_FAILED` are written; the job dead-letters. Clauses are evidence for the coverage step, not a gate for the checklist.
- `agent_runs.kind` is `CLAIM_FACTS` or `POLICY_CLAUSES`. Always filter by kind; the claim detail renders one trace card per run.
- Citation helpers live in `domain/citation.ts` and are re-exported by `domain/claim-facts.ts`. Do not duplicate quote normalization.
- The shared LLM budget is `application/cited-generation.ts`. Both steps use it: primary, one corrective primary, one fallback, then failure.
- The demo packet carries `policy-wrong-number.pdf` for the mismatch BDD. `FileDemoPacketSource` ignores it; only the feature attaches it. The main `policy.pdf` has two pages; page 1 text is unchanged.
- The seeded claim stays pre-linked with no documents and no facts. Policy match is proven through a demo-packet claim, not the seed.

## Checklist notes

- The checklist is deterministic and lives in `features/claims/domain/checklist.ts`. The seven-item config is `features/claims/domain/checklists/atlantica-auto.ts`. `check_documents` is not an LLM tool and there is no tool loop. No prompt, no model call, no cost.
- Job: `check-documents`, payload `{ claimId }`, key `check-documents:{claimId}`, `maxAttempts` 3. The match transaction enqueues it in `saveMatch` next to `extract-policy-clauses`. The two jobs run in parallel and do not depend on each other.
- The step writes `MATCHED -> DOCS_CHECKED -> DOCS_PENDING | READY` in one transaction, with two `CLAIM_STATE_CHANGED` events and one `DOCUMENTS_CHECKED` event. `canTransitionClaimState` still fits; both edges already exist. Do not call `transitionClaim` twice.
- A required item that is not `PRESENT` moves the claim to `DOCS_PENDING`. `DOCS_PENDING -> READY` is the Slice 8 resume edge.
- Statuses: `PRESENT`, `MISSING`, `INVALID`, `NEEDS_REVIEW`. `INVALID` means wrong MIME for the item or a required-text PDF with `FAILED` extraction. `NEEDS_REVIEW` means a filename-only `OTHER` match, multiple candidates for one item, or a required-text PDF with `PENDING` extraction.
- Required for the demo: friendly statement, photos, budget or invoice, policy. Optional: claim form (generated by Perito), driving licence, vehicle registration (prompted only when the claim needs them). `INVOICE` satisfies the budget item. Do not raise `MAX_PACKET_FILES` or add demo files to make the demo pass.
- `checklist_items` is claim-scoped, unique on `(claim_id, item_key)`, with a composite FK `(claim_id, evidence_document_id) -> documents(claim_id, id)`. Never insert another claim's document id. Rows are delete-and-replaced; `label`, `required`, `position` and `checked_at` are snapshots.
- The deterministic step writes no `agent_runs` row. `agent_runs.kind` only supports `CLAIM_FACTS` and `POLICY_CLAUSES`, and the read path defaults unknown kinds to `CLAIM_FACTS`. The `DOCUMENTS_CHECKED` case event is the audit record.
- Re-run guard: same fingerprint in `DOCS_CHECKED`/`DOCS_PENDING` returns `ALREADY_CHECKED`; `READY` or later returns `ALREADY_PAST_CHECKLIST`. The reply resume uses a fresh `check-documents:{claimId}:reply:{documentId}` key and sets the reply document kind to `FRIENDLY_STATEMENT` for a strong match.
- Slice 9 and later must promote the optional items with claim conditions, not by adding demo files.

## Client email and approval notes

- The draft is deterministic and lives in `features/claims/domain/client-email.ts`. No prompt, no `agent_runs` row, no model call, no cost. PT-PT labels are keyed by checklist item key; never reuse the English checklist labels in the client email.
- Job: `draft-client-email`, payload `{ claimId }`, key `draft-client-email:{claimId}`, `maxAttempts` 3. `check-documents` enqueues it inside `saveChecklist` only when the target is `DOCS_PENDING` and `requiredMissingKeys` is non-empty. No enqueue-after-commit path.
- The draft step writes `approvals` (`type = EMAIL_SEND`, `status = PENDING`, payload `{ to, subject, body, missingItemKeys }`) and a `CLIENT_EMAIL_DRAFTED` event in one transaction. It never writes `outbox` and never changes claim state.
- `AWAITING_APPROVAL` is reserved for form submission and has no edge back to `DOCS_PENDING`. The approval row is the email gate; the claim stays `DOCS_PENDING` while the email waits.
- `approvals` is claim-scoped, unique on `idempotency_key` (`approval:EMAIL_SEND:{claimId}`) and has a partial unique index on `(claim_id, type)` where `status = 'PENDING'`. A redraft after a reject uses a numbered key: `approval:EMAIL_SEND:{claimId}:{n}` where n is the number of prior email approvals. The partial pending index keeps one pending row.
- `outbox` is written by `ApprovalRepository.approveEmail` inside the decision transaction, not by the gateway. `approval_id` is unique, so a double approve cannot write two rows. The edited subject and body are written exactly as submitted and copied back into `approvals.payload`.
- `EmailGateway` lives in `features/email`; `MockEmailGateway` is side-effect free and returns `mock-{idempotencyKey}`. `EMAIL_GATEWAY=resend` throws at composition. Real delivery needs a queued outbox dispatcher; do not add it silently.
- Reject writes `REJECTED`, the reason, `decided_by`/`decided_at`, `DOCS_PENDING -> NEEDS_HUMAN` and both `CLAIM_STATE_CHANGED` and `CLIENT_EMAIL_REJECTED`. No outbox row. `decided_by` is the advisor email, matching `case_events.actor`.
- The reply control calls `simulateClientReply`: it stores `declaracao-amigavel.pdf` as `kind = FRIENDLY_STATEMENT` through `ClientReplySource`, then in one transaction writes the document, `CLIENT_REPLY_RECEIVED`, an `extract-document-pages` job and a fresh `check-documents:{claimId}:reply:{documentId}` job. Repeated clicks are guarded by the claim row lock and the friendly-statement check.
- The reply re-check does not wait for text extraction: the friendly statement does not require text, so it becomes `PRESENT` immediately. `declaracao-amigavel.pdf` is not in `FileDemoPacketSource.DEMO_FILES`; `MAX_PACKET_FILES` stays 4.
- The email card lives between the checklist and the facts table. It is a route-local client island; the server page passes the `ClaimEmailView` DTO. `/approvals` lists pending approvals across claims; see the handover notes.
- The seeded claim has no documents and never shows an email; BDD uses the demo-packet claim. Production claims stay at `RECEIVED` until Slice 16 adds the worker service.

## Coverage pre-check notes

- Coverage is a pre-check for advisor review, never final advice. The card always says "Pre-check for advisor review. Perito does not give final advice; the advisor decides."
- `assess_coverage` is not a tool loop. The roadmap's `get_policy_clauses` and `get_client_history` are deterministic inputs: stored `policy_clauses` and prior claims for the same client. One bounded `generateObject` follows. There is no `tool_calls` table.
- Job `assess-coverage`, payload `{ claimId }`, `maxAttempts` 3. Two triggers: `check-documents` enqueues `assess-coverage:{claimId}` inside `saveChecklist` when the target is `READY`; `extract-policy-clauses` enqueues `assess-coverage:{claimId}:clauses` on success, terminal failure and skip. The dual trigger prevents a race between the parallel checklist and clause jobs.
- The step runs only when the claim is `READY`. Pending clauses skip (`NO_CLAUSES`); failed or skipped clauses escalate with `COVERAGE_NO_CLAUSES`. `COVERAGE_CHECKED` or later skips as `ALREADY_PAST_COVERAGE`.
- Pre-model rules, in order: unsupported claim type, explicit injury (`extractions.injury = "true"`), unmatched policy, prompt-injection signal, clause readiness. Post-model rules: exclusion match, not covered, needs review, confidence below 70.
- Injury `null` and `"false"` do not escalate. An exclusion clause existing in the policy does not escalate; only the validated `matchedExclusions` or a `NOT_COVERED` verdict does.
- Prompt injection is a deterministic scan over the coverage inputs. It is a signal, not a full detector. The detail names the location and never echoes the injected text.
- Only `COVERED` at confidence 70 or higher moves `READY -> COVERAGE_CHECKED`. Every other outcome moves `READY -> NEEDS_HUMAN`. The handover resolve transaction owns the resume edges.
- A model failure writes a failed run, `NEEDS_HUMAN`, escalation `COVERAGE_MODEL_FAILED` and `COVERAGE_FAILED`, then fails the job terminal. A business escalation writes an `ESCALATED` run, an `OPEN` escalation and `COVERAGE_ESCALATED`, then completes the job.
- `coverage/v1` is the prompt version. Schema name is `coverage_assessment`. The model cites stored clause refs; it never returns page numbers or quotes. Validation maps refs back to stored clauses.
- `coverage_assessments` is one current row per claim, replaced on re-run. `coverage_assessment_clauses` has one row per cited clause with role `CITED`, `EXCLUSION`, `FRANCHISE` or `DEADLINE`, and a composite FK to `policy_clauses(claim_id, clause_ref)`.
- `escalations` is append-only with one `OPEN` row per claim. Slice 9 writes coverage escalations only. Do not backfill unmatched-policy or facts escalations; their events and cards already exist.
- The coverage card sits after the client email card and before the facts table. It shows the verdict, summary, franquia from the policy record, deadline, cited clauses and confidence. The escalation card shows the reason, detail and "No email or submission was sent."
- `agent_runs.kind` is `CLAIM_FACTS`, `POLICY_CLAUSES` or `COVERAGE`. `toAgentRunKind` must map `COVERAGE`; otherwise the coverage run renders as claim facts and can displace the real facts run.
- The clean demo path is the BDD coverage flow: load packet, approve email, simulate reply, then `COVERAGE_CHECKED` with a 4.2 citation. Injury, exclusion and no-clause cases are worker-smoke direct `READY` claims. The demo packet stays four files and `MAX_PACKET_FILES` stays 4.
- `FixtureLlm` supports `coverage_assessment`. It returns `COVERED` with the franchise/deadline/coverage clauses, or `NOT_COVERED` with clause 6.1 when the claim description mentions driving without a licence. It also detects an explicit `Lesão: Sim` line for facts.

## Claim form and provenance notes

- The form fill is deterministic and lives in `features/claims/domain/claim-form.ts` plus a `pdf-lib` adapter. `fill_claim_form` is not an LLM tool: no prompt, no `agent_runs` row, no model call, no cost. Values come from the cited extraction, the stored policy and client records, or a previous advisor edit.
- Template: `scripts/build-claim-form.ts` writes `assets/claim-form/atlantica-auto-claim-form.pdf`; regenerate it with `pnpm claim-form:template` and commit the file. The AcroForm field names, the template version (`atlantica-auto-claim-form/v1`) and the field config share one source of truth in `domain/claim-form.ts`. The template PDF metadata subject carries the version; a mismatch fails the step.
- Job: `fill-claim-form`, payload `{ claimId }`, `maxAttempts` 3. First key `fill-claim-form:{claimId}` inserted by `saveCoverageOutcome` in the same transaction as `READY -> COVERAGE_CHECKED`. Advisor input uses `fill-claim-form:{claimId}:input:{fingerprint}`. Manual regenerate uses `fill-claim-form:{claimId}:manual:{uuid}`. No enqueue-after-commit path.
- States: the step runs only from `COVERAGE_CHECKED` or `FORM_FILLED`. Missing required fields write the PDF and the field rows and leave the claim at `COVERAGE_CHECKED`, so `FORM_FILLED` cannot be reached with an incomplete form. `AWAITING_APPROVAL` and later skip as `ALREADY_PAST_FORM`.
- Precedence per field: advisor edit, then the cited extraction, then the policy/client record, then a computed value. A field with no value is `source = ADVISOR_INPUT` and required fields in that state block `FORM_FILLED` and submission.
- `form_fields` is claim-scoped, unique on `(claim_id, field_key)`, delete-and-replace on each fill, and snapshots `label`, `template_field`, `required`, `position` and `template_version`. Citation columns point at the fact document and page. `updated_by` records the advisor edit and survives a refill.
- The generated PDF is one `documents` row per claim with `kind = CLAIM_FORM` (partial unique index), a stable id and the stable storage key `{claimId}/claim-form.pdf`. Regeneration updates that row; never delete it, because `checklist_items` evidence cascades on delete.
- The fill transaction writes the document row, the field rows, the `CLAIM_FORM` checklist item to `PRESENT` with the generated document as evidence, the guarded `COVERAGE_CHECKED -> FORM_FILLED` transition when every required field is present, and the `CLAIM_FORM_FILLED` event. No `DOCUMENTS_CHECKED` event: `check-documents` is not re-run after `READY`.
- Failure: a terminal fill error writes `CLAIM_FORM_FAILED` (actor `worker`) and fails the job terminal. The claim stays `COVERAGE_CHECKED`; the card shows the error and a retry. Never crash the worker.
- Files are written before the transaction. The storage key is stable, so a failed transaction leaves readable bytes that the next run rewrites. Do not remove the file on a regeneration failure.
- The file route is `GET /api/claims/[id]/documents/[documentId]/file`, authenticated, `runtime = "nodejs"`, `inline` by default and `attachment` with `?download=1`, `no-store`, `nosniff`. It serves only `kind = CLAIM_FORM`; uploaded packet files stay unserved. Any other document id is a 404 problem response.
- `documents` for the generated form is `extraction_status = READY`, `page_count = 1` with no `document_pages`, and no extraction job. `claim-facts-repository.loadForExtraction` excludes `CLAIM_FORM` so a generated form never becomes model evidence.
- The form card sits after the coverage card and before the escalation card. States: `NONE`, `PENDING`, `NEEDS_INPUT`, `FILLED`, `FAILED`. It is a route-local client island; the server page passes the `ClaimFormView` DTO. Field citations link to the document route.
- The clean demo packet has no event date, event time or event place (the fixture fills only policy number, insured, plate, description and injury, and the reply PDF is not re-extracted). The demo therefore fills the PDF with those fields marked as advisor input and stays at `COVERAGE_CHECKED` until the advisor completes them. Do not add a fifth demo file, raise `MAX_PACKET_FILES`, or invent a date from the policy period.
- The PDF is PT-PT and the card is English. `pdf-lib` standard fonts are WinAnsi: sanitize extracted text (`—`, `’`, `“”`) or the fill throws. Multiline fields do not auto-wrap; the adapter wraps by measured width.
- Coverage, client email and checklist BDD scenarios still end at `COVERAGE_CHECKED` because the demo inputs are missing. `@flow:form-fill` completes the inputs and ends at `FORM_FILLED`.
- Unit tests cover the pure mapping, the committed template contract and the fill/flatten adapter with no network. Worker smoke covers the fill, the advisor-input completion, the idempotent rerun and the claim-scoped file lookup.

## Submission notes

- `InsurerGateway` lives in `features/insurer`: port, mock adapter, `INSURER_GATEWAY_MODES = ["mock"]`, `assertSupportedInsurerGateway`. The mock adapter is side-effect free. `INSURER_GATEWAY=mock` is the only supported mode; composition throws otherwise.
- The port takes `{ claimId, policyNumber, formPdf: { filename, bytes }, idempotencyKey, attempt, simulateOutage }`. The worker reads the bytes from `DocumentStorage`; the adapter never touches storage or the DB. The roadmap's `submit(claim, formPdf, idempotencyKey)` is the same contract in spirit.
- The mock reference is `ATL-${sha256(idempotencyKey).slice(0, 10).toUpperCase()}`. Same key, same receipt. `simulateOutage && attempt === 1` returns a retryable 503. A blank `policyNumber` returns a non-retryable 400.
- The gate is an explicit advisor action: `requestSubmissionApproval` creates the `CLAIM_SUBMIT` approval and moves `FORM_FILLED -> AWAITING_APPROVAL` in one transaction. Key `approval:CLAIM_SUBMIT:{claimId}`. No submission row before approval.
- `approveSubmission` writes the `submissions` row and the `submit-claim:{claimId}` job inside the decision transaction. The gateway is called by the worker, never by the server action. This differs from the email path on purpose.
- `submissions` is one row per claim, unique on `claim_id`, `approval_id`, `idempotency_key` and `reference`. `form_document_id` uses the composite FK to `documents(claim_id, id)`. `form_sha256` pins the approved PDF. `attempts`, `reference`, `submitted_at`, `last_error`, `simulate_outage`.
- The request, the approve action and the worker read the form bytes and compare the pinned hash. A changed form is a terminal `FORM_CHANGED` failure. `claim-form-repository.formGuard` already refuses regeneration after `AWAITING_APPROVAL`.
- The claim stays `AWAITING_APPROVAL` between attempts. The submission row is `PENDING`/`RETRYING`; `RETRYING` remains unreachable as a claim state. The card shows "Submitting".
- Terminal failure (non-retryable 400 or exhausted 503) writes `submissions(FAILED)`, `SUBMISSION_FAILED`, moves `AWAITING_APPROVAL -> NEEDS_HUMAN`, and dead-letters the job. `DEAD` stays the claim-dead sink.
- Rejection writes `REJECTED`, the reason, the actor, `AWAITING_APPROVAL -> NEEDS_HUMAN`, `CLAIM_SUBMIT_REJECTED`, `CLAIM_STATE_CHANGED` and an OPEN `SUBMISSION_REJECTED` escalation. No submission row, no job. The resume edge is the handover resolve transaction.
- Duplicate delivery: the step reads `SUBMITTED`/`FAILED`/not-awaiting and completes with a skip result. It does not call the gateway. The unique keys and the mock's same-key-same-receipt are the backstops.
- `submissions.attempts` counts gateway attempts. `jobs.attempts` counts deliveries. `claims.attempts` stays unused. Do not repurpose it.
- The receipt card sits after the form card and before the escalation card. States: `NONE`, `READY`, `AWAITING_APPROVAL`, `SUBMITTING`, `SUBMITTED`, `REJECTED`, `FAILED`. `/approvals` is the cross-claim queue; see the handover notes.
- BDD `@flow:submission` covers the clean packet through the form-fill advisor inputs, the request, the approve with the forced outage, 2 attempts, one receipt, and the reject path. Worker smoke covers the approval gate, the 503 retry, the duplicate job, the 400, the missing form and the reject.
- `e2e/global-setup.ts` sets `WORKER_BACKOFF_BASE_MS=100` and `WORKER_BACKOFF_MAX_MS=500` so the forced outage retries in under a second. Production defaults are unchanged.

## Handover queue and resume notes

- `escalations` is the single handover record. Writers: `saveExtraction` (facts), `saveMatch` (unmatched policy), `rejectEmail`, `rejectSubmission`, `recordFailure` (terminal, only when the state changed) and `saveCoverageOutcome`. Each writes in the same claim-locked transaction as the state and the events, with `onConflictDoNothing` because of `escalations_open_claim_uq`.
- Reasons: the Slice 9 coverage reasons plus `CLAIM_FACTS_LOW_CONFIDENCE`, `CLAIM_FACTS_FAILED`, `CLIENT_EMAIL_REJECTED`, `SUBMISSION_REJECTED`, `SUBMISSION_FAILED`.
- `escalations` stores `resolution`, `resolved_by`, `resolved_at`, `resolution_note`. `resolution` is one of `RERUN_FACTS`, `ASSIGN_POLICY`, `RERUN_COVERAGE`, `OVERRIDE_COVERAGE`, `REDRAFT_EMAIL`, `REVISE_SUBMISSION`, `CLOSE`.
- `domain/handover.ts` owns the playbook: `HANDOVER_ACTIONS`, `HANDOVER_SLA_HOURS`, `HANDOVER_RECOMMENDED_ACTIONS`, `resumePlan`, `minutesSince`, `slaStateFor`, `ageLabel`. The recommended action and SLA are derived, never stored.
- `resumePlan` is the only reason/action/target pairing. `handover-repository.resolve` re-checks it inside the transaction, checks `canTransitionClaimState`, locks the escalation and the claim, and writes the escalation update, the state, `ESCALATION_RESOLVED`, `CLAIM_STATE_CHANGED`, `COVERAGE_OVERRIDDEN` when applicable and the follow-up job(s) in one transaction. Duplicate resolve returns `ALREADY_RESOLVED`; a claim that left `NEEDS_HUMAN` returns `CLAIM_NOT_NEEDS_HUMAN`.
- Injury and `UNSUPPORTED_CLAIM_TYPE` are `CLOSE` only. Coverage verdicts, `PROMPT_INJECTION` and `LOW_CONFIDENCE` may be overridden with a required note. The override writes no assessment; the coverage card derives `OVERRIDDEN` from the resolved escalation.
- `REVISE_SUBMISSION` moves to `FORM_FILLED` with no job. A refill would rewrite the pinned PDF after the new approval and fail the hash check. The advisor regenerates or edits from the form card, then requests approval again.
- `ASSIGN_POLICY` writes `policy_id`, `client_id` and `policy_match_method = "ADVISOR"` and enqueues clauses plus checklist; it does not re-run `match-policy`.
- Resume job keys keep the first key and append `:resume:{escalationId}`. Email and submission approvals keep the first key and append the number of prior approvals of that type. Do not use random suffixes.
- Resumed steps take `resume` in the job payload and bypass only the stale guard. `extractClaimFacts`, `assessCoverage` (and `saveCoverageOutcome`), `draftClientEmail` and `requestSubmissionApproval` accept it. `fillClaimForm` needs no flag.
- Resubmission reuses the single `submissions` row: new approval, new hash, new `insurer-submit:{claimId}:{approvalId}` key, status `PENDING`, `reference`/`submitted_at`/`last_error` cleared, attempts cumulative. The row id never changes.
- `/handover` is a server page with one client island per row (`handover/actions.ts` -> `assignEscalation` / `resolveEscalation`). `/approvals` is a server page with a decision island (`approvals/actions.ts`). Both revalidate their own route and the claim page. Both hide `claims.is_eval`.
- The claim page escalation card shows the reason, the recommended action, age/SLA, evidence links (facts, policy, timeline, trace) and the resolve link. A resolved escalation shows the resolution, the resolver and the note. The coverage card shows `OVERRIDDEN` when the last escalation was resolved with `OVERRIDE_COVERAGE`.
- The seeded cases come from `scripts/demo-handover.sql`, run by `seed.ts` and `seed.mjs`: four claims with their own client and policy where needed, documents, `document_pages`, cited `extractions`, `policy_clauses` and one job. Fixed ids, `on conflict do nothing`, never an update. `seed.ts` writes the hashed `CLAIM_RECEIVED` event through `appendCaseEvents`; `seed.mjs` uses its own `caseEventHash` helper.
- The seeded claims escalate through the real worker. In production they stay at `READY`/`TRIAGED` until Slice 16 adds the worker.
- `scripts/worker-smoke.ts` drains the seeded jobs first and scopes `cleanup()` to its own claims. It must not delete the seeded claims or their jobs: the BDD suite runs after it on the same database.

## Demo controls and reset notes

- Reset is a claims use case: `resetDemoData` in `features/claims/application/use-cases/reset-demo-data.ts`. It deletes every non-eval claim (children cascade), deletes the seeded clients/policies from `scripts/demo-seed.json`, re-runs `scripts/demo-claim.sql` and `scripts/demo-handover.sql` inside the same transaction, and appends the five seeded `CLAIM_RECEIVED` events through `appendCaseEvents`.
- Do not use `TRUNCATE ... CASCADE`. It truncates `eval_cases` and wipes the eval history. The reset keeps `eval_runs`/`eval_cases`/`eval_results` and eval claims.
- The SQL files carry a `-- @@statement` marker between statements. The app splits on it so each statement runs through `tx.execute(sql.raw(...))`. `seed.ts` and `seed.mjs` still send the whole file through `unsafe`; the marker is a comment.
- `scripts/demo-seed.json` is the single seed id/event list. `seed.ts`, `seed.mjs` and the reset read it. `scripts/case-event-hash.mjs` mirrors the TS hash; `demo-seed.test.ts` pins parity with `caseEventHash`.
- Uploads: `DocumentStorage.clearExcept(evalClaimIds)` lists `UPLOAD_DIR` and removes every entry that is not an eval claim id. It also removes orphan files and never touches eval uploads.
- The reset runs in one transaction with `pg_advisory_xact_lock(2147483001)`. Jobs are deleted first. A handler that already holds the claim row lock makes the reset wait; a late writer for a deleted random-id claim fails its FK. The residual fixed-id window is documented; reset is a demo action, not a concurrent workload.
- `DEMO_RESET_TOKEN` gates both the settings reset and `POST /api/demo/reset`. The settings card asks for the token when one is configured; login alone is not enough. With no token, development and test stay open and production disables the reset. The token is compared with SHA-256 plus `timingSafeEqual`. The API returns 404 when no token is configured, 403 for a wrong one, and the body must be `{ "confirm": "RESET" }`.
- `DEMO_MODE` (default true) shows the banner in the `(app)` layout.
- `DEMO_NOW` fixes the seeded event date in `seed.ts`, `seed.mjs` and the reset. It never touches the worker: escalation age is real worker time, so seeded handover SLA is not deterministic. Do not thread a clock into the worker.
- `/settings` mirrors the demo packet and client reply actions and links to the submission gate with `?outage=1`. The outage flag stays on `submissions.simulate_outage`; there is no global toggle table.
- Evals are not executed from the UI. The settings card links to `/evals` and shows the CLI commands, so the runner keeps exclusive queue access.
- Auto-refresh is `src/components/auto-refresh.tsx`, driven by `claimWaitingForWorker` (pure, application layer). Worker states poll; `DOCS_PENDING`, `NEEDS_HUMAN`, `FORM_FILLED` and the terminal states do not. `COVERAGE_CHECKED` polls only while the form is `PENDING`; `AWAITING_APPROVAL` only while the submission is `SUBMITTING`. It skips hidden tabs, refreshes at most once a second, and stops after two minutes.
- `/settings` shows the runtime adapters and the reset-token presence, never the token value. Use it to explain why a production claim stays pending before Slice 16.

## Timeline, trace and audit notes

- `case_events` stores `seq`, `prev_hash`, `hash` and `hash_version`. `seq` is per claim. `claims.audit_head_hash` and `claims.audit_event_count` anchor the tail.
- `appendCaseEvents` in `adapters/persistence/case-event-log.ts` is the only place allowed to `insert(caseEvents)`. It locks the claim row, assigns `seq`, normalizes the payload through JSON, computes the hash and updates the claim head in the same transaction. A policy test enforces this.
- Hash version is `sha256/v1`. The canonical object is `{ v, claimId, seq, id, actor, type, payload, createdAt, prevHash }` with sorted keys and ISO 8601 UTC milliseconds. Do not change the field set without a new hash version.
- The chain is tamper-evident, not tamper-proof. No trigger blocks UPDATE or DELETE. A modified row, an interior deletion or a deleted tail fails `verifyCaseEventChain`. A DB-level attacker who rewrites the chain and head is out of scope.
- Legacy rows have null hashes. The verifier returns `VERIFIED_WITH_LEGACY_PREFIX` or `LEGACY`; the migration backfills `seq` and `audit_event_count`, not hashes.
- Timeline route `/claims/[id]/timeline` reads `case_events` only, ordered by `seq`, cursor `?before=<seq>`, 50 per page. It does not union `jobs` or `agent_runs`.
- Timeline event detail is allowlisted per type. Never echo the raw payload. `CLAIM_RECEIVED` shows the document count, not the email body/subject. `CLIENT_EMAIL_DRAFTED` shows the missing count, not the recipient/subject.
- Audit route/page `/claims/[id]/audit` and `GET /api/claims/[id]/audit` are authenticated and `no-store`. They show status, counts, head hash and event hash rows, never payloads.
- `pnpm audit:chain` verifies one claim (`--claim <id>`) or all claims and exits non-zero on a broken chain.
- Trace page `/claims/[id]/runs/[runId]` is claim-scoped; a run from another claim is a 404. It shows `agent_steps` and `llm_calls` metadata.
- Trace JSON `GET /api/claims/[id]/runs/[runId]/trace` is metadata only. It never includes `llm_calls.request`, `llm_calls.response`, prompt text, response text, storage keys, bytes, headers, env values or client PII. It is `attachment`, `private, no-store`, `nosniff`.
- Step input/output and errors are re-redacted on read with the claim's NIF, email, phone and plate plus a secret-key denylist. Do not put filenames, raw page text or prompts into `agent_steps`.
- Deterministic steps write no `agent_runs` row. There is no `tool_calls` table; `agent_steps` is the step/tool record for a model run. Do not add a `SUBMISSION` run to make the 503 appear in a trace; the timeline carries submission attempts and retries.
- The seeded claim now gets its `CLAIM_RECEIVED` event from `scripts/seed.ts` through `appendCaseEvents`, so it has a verified chain. `scripts/demo-claim.sql` must not insert case events directly.

## Evals notes

- Dataset source: `src/features/evals/domain/dataset.ts` (`EVAL_DATASET_VERSION = "evals/v1"`, 18 cases). `pnpm evals:build` writes deterministic fixtures to `assets/evals/fixtures/` (gitignored) and the committed `assets/evals/ground-truth.json`.
- Runner: `scripts/run-evals.ts`. It uses `createClaimFromPacket`, `runWorkerOnce` and `workerHandlers`, one case at a time. No queue API change.
- `claims.is_eval` hides eval claims from `/claims`. `/claims/[id]` still works and shows an `Eval case` badge. `eval_cases.claim_id` links a case to its claim.
- `eval_cases` is the per-case summary. `eval_results` is one row per assertion. There is no `tool_calls` table.
- The runner drains the global queue. Run it with no other worker on the same database. CI has no worker during the eval step.
- The pipeline stops naturally at `DOCS_PENDING`, `NEEDS_HUMAN`, `COVERAGE_CHECKED` or `FORM_FILLED`. The runner never calls an approval action.
- `pnpm eval:mock` is fixture mode, test database only, no network. `pnpm eval` is live, manual, localhost only unless `EVAL_ALLOW_REMOTE=1`, and refuses to run in CI.
- Fixture facts support all nine fields via `NIF:`, `Data do sinistro:`, `Local do sinistro:` and `Opositor:`. The demo packet uses different labels; do not rename the eval labels to `Data:`/`Local:` or the demo form test breaks.
- Fixture cost is zero. `/evals` labels the run mode. Do not compare fixture cost to live cost.
- Mock evals do not measure prompt quality. `prompt-versions.test.ts` pins the three system prompts. A prompt change fails CI until the version and hash are updated; use the live eval for the metric delta.
- Only the latest run keeps its claims and uploads. The next run deletes older eval claims and `uploads/{claimId}`. The last 10 runs keep metrics and assertions with `claim_id` null.
- `pnpm test:bdd` includes `@flow:evals`, which reads the latest run. Run `pnpm eval:mock` first locally. CI and `pnpm verify:full` do it for you.
- The eval page is the latest run only. History is stored but there is no run selector yet.
- The eval runner closes the Postgres client in `finally`; without it the process hangs after the summary.

## Effect notes

- Effect 4 uses `Context.Service`, not `Context.Tag`.
- `runEffect` is the low-level boundary helper. Server actions call `runAction`; server components read through `runQuery`; route handlers wrap with `routeHandler`. Do not call `runEffect` from React components, server action files or pages.
- `AppError` lives in `src/lib/errors.ts`. The transport mapper lives in `src/lib/error-shape.ts`. Do not create a second error taxonomy.
- Call `redirect()` and `notFound()` outside `runAction`/`runQuery`/`routeHandler` blocks. They throw framework control flow.
- `Db` is a `Context.Service` wrapping the Drizzle instance and the `postgres` client. Only adapters, auth and the health probe import it.
- Use `Effect.retry` with `Schedule.exponential`, `Effect.timeout`, and typed errors that distinguish retryable from terminal failures.
- Public use cases are `Effect.fn("name")(function* (...) {...})`, not `export function` returning `Effect.gen`. The name matches the function. The wrapper captures stack frames and creates a tracing span. Use `Effect.fn.Return<A, E, R>` for an explicit return type.
- Tests should use `@effect/vitest` for pure Effect programs. Do not mock repositories; BDD covers the integration.
- Do not use `@mcrovero/effect-nextjs`; it pins Effect `<4`.

## Product scope

In scope:

- One claim type: auto collision
- One fictional insurer: Atlântica Seguros
- One broker workspace
- Upload/paste claim packets
- Text PDFs plus images
- Mock email outbox and mock insurer submission
- English UI, PT-PT client messages
- Evals and trace viewer

Out of scope for v1:

- Real insurer APIs
- Real client email delivery
- WhatsApp
- Client portal
- Multi-tenant auth
- Billing
- Scanned-document OCR (stretch)

## Golden path

Upload packet → triage → extract with citations → match policy → checklist → missing-doc email → human approval → simulated client reply → coverage opinion with clause citation → fill claim form → human approval → mock submission → forced 503 → retry → receipt → trace and audit log.

A second seeded case escalates on injury.

## Data model

Implemented domain tables: `clients`, `policies`, `claims`, `documents`, `document_pages`, `case_events`, `jobs`, `extractions`, `policy_clauses`, `checklist_items`, `approvals`, `outbox`, `coverage_assessments`, `coverage_assessment_clauses`, `escalations`, `form_fields`, `submissions`, `agent_runs`, `agent_steps`, `llm_calls`, `eval_runs`, `eval_cases`, `eval_results`.

Planned domain tables: `memories`. The roadmap's `tool_calls` is stale: deterministic steps are `agent_steps`; add `tool_calls` only when a real LLM tool boundary exists.

Keep auth tables separate from domain tables. Link domain data to `user.id` from Better Auth when needed.

## Deployment

Target: Coolify UI, `https://perito.pollito.tech`, no SSH.

Files:

- `Dockerfile` — Node 24, pnpm 12.9.0, Next standalone, non-root.
- `docker-compose.yml` — `db` and `web`. Worker joins with Slice 2.
- `docker/entrypoint.sh` — migrate, seed, start.
- `docs/coolify.md` — Coolify resource, env, domain, secrets, verification.

The stack is a Coolify Docker Compose application. Coolify auto-deploy is off.
GitHub Actions runs `ci-gate`, then triggers Coolify through `/api/v1/deploy`.
`prod-smoke` waits for `/api/health` and runs the `@smoke` BDD suite against
`https://perito.pollito.tech`.

GitHub secrets: `COOLIFY_HOST`, `COOLIFY_DEPLOY_UUID`, `COOLIFY_API_TOKEN`,
`DEMO_PASSWORD`. Coolify environment owns the database password and auth secret.

## Testing and BDD

- `pnpm test:unit` — pure domain logic, adapter mapping, retry classification.
- `pnpm test:arch` — dependency-cruiser plus policy tests in `tests/policy`.
- `pnpm test:worker` — real-DB worker smoke, including eval claim isolation.
- `pnpm eval:mock` — real-DB eval suite, fixture LLM, no network.
- `pnpm test:bdd` — Playwright + `playwright-bdd` against Next.js and Postgres.
- `pnpm verify` — format check, lint, typecheck, arch, unit.
- Prettier formats the repo. `src/components/ui` and `.opencode` are ignored.
- No service tests with mocked repositories. BDD covers use cases through the real database.
- BDD features live in `e2e/features`, steps in `e2e/steps`. Tag flows with `@flow:<name>` and critical scenarios with `@smoke`.
- `@flow:evals` reads the latest eval run. Run `pnpm eval:mock` before `pnpm test:bdd` locally; CI and `pnpm verify:full` do it automatically.
- `e2e/global-setup.ts` starts a worker for the browser suite against `DATABASE_URL_TEST ?? DATABASE_URL`. It skips when `PW_BASE_URL` is set. Do not add the worker as a second `webServer`; it has no readiness URL.
- E2E runs on port `3100` against `perito_e2e`, never the dev database.
- `scripts/db-test-reset.ts` refuses a database name that does not end in `_test` or `_e2e`.
- Third parties are adapters selected by env: mock email, mock insurer, fixture LLM.
- `pnpm record:flow @flow:<name>` writes one MP4 per scenario. `PW_SLOWMO` (default 500) and `PW_PACE_MS` (default 1500) control recording pace only.
- Unit tests are for pure logic and adapters that cannot be reached through the browser.

## PR workflow

- Branch: `pnpm feature:branch "slug"` → `feature/<epoch>-<slug>`.
- Fix: `pnpm fix:branch "slug"` → `fix/<epoch>-<slug>`.
- `main` is protected. Every change lands through a PR and the `ci-gate` check.
- Feature PRs: Mermaid sequence diagrams, verification commands, recording.
- Recording: `pnpm record:flow @flow:name`, then `pnpm attach:recording <pr> <video>`.
- `fix/*`: short body, `verify` plus smoke BDD.
- Markdown-only PRs: `ci-gate` passes automatically.
- A new feature follows this order: Gherkin scenario → domain → ports → use cases → adapter → composition → DTO → UI → BDD → PR.

Full process: `docs/pr-workflow.md`.

## Definition of done

- The roadmap slice acceptance criteria pass.
- `pnpm verify` passes.
- A BDD scenario covers the changed flow, or the change is docs/fix only.
- Architecture rules pass without a new exception.
- No schema type or Drizzle query reached the UI.
- Errors are mapped at the boundary and contain no cause.
- Human approval gates are unchanged.
- PR has the flow diagram and recording (feature PRs).
- Roadmap updated when the slice lands.

## Code conventions

- TypeScript strict. No `any` unless isolated and justified.
- Server components by default. Add `"use client"` only for hooks, browser APIs or event handlers.
- Server actions for mutations.
- Small modules. Keep agent steps in separate files.
- Conventional Commits.
- No real personal data in fixtures, tests, screenshots or prompts.
- Keep `README.md` and this file current when architecture changes.
- MIT license. Keep the copyright notice.

## Known gotchas

- The worker is local-only until Slice 16 adds the Compose service. `pnpm worker` uses `tsx --env-file-if-exists=.env`; keep `dotenv` imports out of `src/worker` because depcruise bans dev dependencies in `src`.
- Job delivery is at-least-once. An expired lease lets a second worker retry. Handlers with outbound effects must be idempotent.
- `JobHandler<R>` is generic and defaults to `never`. `workerHandlers` is `JobHandlers<AppServices>`. Never call `runEffect` inside a handler.
- The BDD global setup kills the worker process group. Killing only `pnpm` leaves the `tsx` child alive and polling.
- `unpdf` loads through a dynamic import inside the adapter. Keep it out of the application layer. If Next bundling breaks, add `serverExternalPackages: ["unpdf"]` and document it.
- A broken or encrypted PDF is a terminal extraction failure. Do not turn it into a retry loop.
- `replaceDocumentPages` must keep the claim row lock before the all-PDFs-`READY` check. Without it, two concurrent last-PDF transactions can miss the facts job.
- `generateObject` is deprecated in AI SDK 7. Use `generateText` with `output: Output.object(...)`.
- `WORKER_LEASE_MS` must cover the worst-case job attempt: three live LLM calls (`OPENROUTER_TIMEOUT_MS` each) plus database work. Defaults are 90s lease and 20s timeout. Lower the lease only if you lower the timeout too.
- `require_parameters` belongs inside the OpenRouter model settings `provider` block. Usage cost needs `usage: { include: true }` and appears at `providerMetadata.openrouter.usage.cost`.
- The BDD worker inherits `.env`. `e2e/global-setup.ts` must pass `LLM_MODE: "fixture"`; otherwise BDD makes live network calls.
- `scripts/worker-smoke.ts` sets `LLM_MODE=fixture` before dynamic imports. Keep it key-free.
- Trace request/response payloads are redacted. Never log or render prompt text. The UI shows run metadata and call rows only.
- The facts trigger and `saveExtraction` both lock the claim row. Keep the facts + trace + state + events write in one transaction.
- The facts job must fail terminal after an exhausted model budget. Write the failed run and `NEEDS_HUMAN` state first, then fail the job. Do not crash the worker.
- `pnpm test:worker` refuses a database whose name does not end in `_test` or `_e2e`.
- `scripts/worker-smoke.ts` sets `process.env.DATABASE_URL` before dynamic-importing `src`; static imports would read env too early.
- `jobs.claim_id` is nullable so test `echo`/`fail` jobs exist without a claim.
- `request.formData()` buffers uploads in memory. The route rejects an oversized `content-length` before parsing; the use case rechecks real byte lengths.
- The Docker runner copies `assets` and pre-creates `/data/uploads` with `nextjs` ownership. Keep both or demo intake and production uploads fail.
- `claim-intake-form.tsx` copies the `FileList` before clearing the input. React state updaters run after the event; a live `FileList` would be empty by then.
- Two LLM steps now write runs. Filter `agent_runs` by `kind`; an unfiltered "latest run" query mixes claim facts and policy clauses.
- `policy_clauses.document_id` must belong to the same claim. Never reuse another claim's document id, or the citation link 404s.
- The policy clause fixture scans `Cláusula N` headings. A policy PDF without printed clause numbers produces invalid fixture output and fails the step.
- The checklist writes no `agent_runs` row. `agent_runs.kind` only has `CLAIM_FACTS` and `POLICY_CLAUSES`; the read path maps unknown kinds to `CLAIM_FACTS`.
- The checklist transaction writes both state events. Do not call `transitionClaim` twice or the claim version drifts.
- `checklist_items` evidence uses a composite FK to `documents(claim_id, id)`. Keep the documents unique constraint before the composite FK in the migration; `db:generate` may emit them in the wrong order.
- `MAX_PACKET_FILES` stays 4. The demo’s only missing required item is the friendly statement; do not add a fifth demo file to make the checklist pass.
- A filename-only `OTHER` match is `NEEDS_REVIEW`, not `PRESENT`. Set the kind explicitly when a flow must satisfy an item.
- The policy-match BDD scenario and the worker-smoke demo assertion end at `DOCS_PENDING`, not `MATCHED`. Do not assert the transient `MATCHED` state.
- `NEEDS_HUMAN` has six resume edges plus `DEAD`. The handover playbook decides which reason and action may use each one; never add a blanket edge.
- The client email approval row is the gate. Do not move the claim to `AWAITING_APPROVAL` for an email: that state cannot return to `DOCS_PENDING`.
- The outbox row is written in the approval transaction. Never let the gateway write it, or a crash can leave an outbox row without an approval decision.
- The `approvals` partial unique index requires unqualified `status = 'PENDING'` in the migration. Check the generated SQL; a table-qualified predicate fails in Postgres.
- `EMAIL_GATEWAY=resend` is unimplemented and throws at composition. Keep CI and Playwright on `mock`.
- A reject stops at `NEEDS_HUMAN` and writes a `CLIENT_EMAIL_REJECTED` escalation. A redraft from the handover queue uses the numbered approval key; the partial pending index still allows one pending row.
- `declaracao-amigavel.pdf` is generated by `pnpm demo:packet` but is not in `FileDemoPacketSource.DEMO_FILES`. `pnpm demo:packet` rewrites the existing PDFs, so restore unrelated asset diffs after regenerating.
- The reply document does not need text extraction to satisfy the checklist. Do not add a wait or a readiness gate there.
- Coverage has two triggers. Keep `assess-coverage:{claimId}` from the checklist and `assess-coverage:{claimId}:clauses` from the clause step. A single trigger can miss the claim when the parallel job finishes first.
- Clause failure and clause skip must also enqueue the coverage job. Otherwise a clause failure can leave a `READY` claim without coverage or an escalation.
- The clean policy prints exclusion clause 6.1. Never escalate because an exclusion clause exists. Escalate only on validated `matchedExclusions` or a `NOT_COVERED` verdict.
- Injury escalation reads `extractions.injury` exactly. `null` and `"false"` must not stop the clean demo.
- `coverage_assessments` has a composite FK to `policy_clauses(claim_id, clause_ref)`. Keep the `coverage_assessments(id, claim_id)` unique index before the composite FK in migration 0009.
- The `escalations_open_claim_uq` partial index predicate must be unqualified `status = 'OPEN'`.
- `coverage_assessment_clauses` stores one role per clause: exclusion, franchise, deadline, then cited. Do not insert duplicate role rows for the same clause.
- The coverage card status is not just the model verdict. A failed run is `FAILED`, an open escalation is `ESCALATED`, then the verdict. A low-confidence `COVERED` assessment must not show a clean "Covered" badge.
- `client-email.feature` now ends at `Coverage checked`, not `Ready`. The worker-smoke clean and reply cases also end at `COVERAGE_CHECKED`. Do not assert the transient `READY` after the reply.
- Slice 9 injury and exclusion cases are worker-smoke direct `READY` claims. Do not add a fifth demo file or a demo-case selector; the seeded handover cases live in their own SQL.
- The claim form fill writes no `agent_runs` row. `agent_runs.kind` still has `CLAIM_FACTS`, `POLICY_CLAUSES` and `COVERAGE`; do not add a fourth value for a deterministic step.
- Never delete the generated `CLAIM_FORM` document row: `checklist_items` evidence uses `ON DELETE cascade`, so a delete would remove the checklist item. Regeneration updates the row in place.
- `documents_claim_claim_form_uq` is a partial unique index; the predicate must stay unqualified `kind = 'CLAIM_FORM'`, or Postgres rejects the migration.
- The generated form uses the stable storage key `{claimId}/claim-form.pdf` through the optional `DocumentStorage.save({ storageKey })` argument. Other callers must keep the id-derived key.
- `pdf-lib` standard fonts are WinAnsi. Sanitize extracted text before `setText`; an em dash or a curly quote throws and the job dead-letters. Multiline fields do not wrap on their own.
- `pnpm claim-form:template` rewrites the committed PDF. Keep the diff limited to `assets/claim-form` and bump `CLAIM_FORM_TEMPLATE_VERSION` when a field changes.
- The claim form file route serves only `kind = CLAIM_FORM`. Do not widen it to packet uploads; uploads are never served.
- The demo claim form stays at `COVERAGE_CHECKED` until the advisor supplies the event date and place. Do not derive them from the policy period or add a packet file to make the demo reach `FORM_FILLED` by itself.
- `submissions.claim_id` is unique: one submission row per claim. Do not switch to per-attempt rows without replacing the "approval required before any row" proof and the unique keys.
- `approveSubmission` must keep the submission insert, the approval update and the `submit-claim` job insert in one transaction. A crash between them would leave an approved approval without a worker job.
- The worker calls the insurer gateway; the server action never does. Do not move the gateway call into `approveSubmission`, or a slow gateway blocks the human decision and loses the retry.
- The form hash is pinned at request time and checked at approve and at submit. Never regenerate the form after `AWAITING_APPROVAL`; the repository already blocks it, and the hash check is the second line of defence.
- `submissions.simulate_outage` is the durable demo flag. Do not read `process.env` or process memory in the worker for the outage; the attempt number comes from the row.
- The mock 400 is triggered by a blank policy number. Do not add a `simulateRejection` flag for the worker-smoke 400 case; the direct-insert fixture is enough.
- `RETRYING` stays unreachable as a claim state. The submission row carries it. Do not add `AWAITING_APPROVAL <-> RETRYING` edges without updating every guard and the transition tests.
- A rejected or failed submission moves to `NEEDS_HUMAN` with a `SUBMISSION_REJECTED` or `SUBMISSION_FAILED` escalation. The handover `REVISE_SUBMISSION` action moves the claim back to `FORM_FILLED`; the form is editable again, and a resubmission reuses the single `submissions` row.
- `claims.attempts` is unused. `submissions.attempts` and `jobs.attempts` are the counters.
- `e2e/global-setup.ts` must set the fast worker backoff for the forced outage. Without it the submission BDD waits on the production 1s/2s backoff.
- `ALTER TYPE "approval_type" ADD VALUE 'CLAIM_SUBMIT'` is in migration 0011. PG 17 allows it in a transaction because the new value is not used in the same transaction. If the migration runner changes, split the enum addition from the table.
- The production worker does not exist until Slice 16. An approved submission in production stays at `AWAITING_APPROVAL`. Do not claim the production demo submits claims.
- Never insert `case_events` directly. Use `appendCaseEvents`; the policy test bans direct inserts. The helper locks the claim row, assigns `seq`, hashes the event and updates `claims.audit_head_hash`/`audit_event_count`.
- The hash field set is frozen at `sha256/v1`. Add a new hash version rather than changing the canonical object in place.
- The chain detects tampering; it does not block UPDATE/DELETE. Do not add a DELETE trigger without handling `ON DELETE CASCADE` in worker-smoke cleanup and `db:test:reset`.
- Legacy events have null hashes. Do not claim a legacy chain is verified; the badge says `Audit legacy` or `Audit verified (legacy)`.
- The trace JSON must not include `llm_calls.request`/`response` or prompt text. It is metadata only. Keep step input/output allowlisted and re-redacted.
- Do not add a `SUBMISSION` agent run to put the 503 on the trace page. The timeline carries `SUBMISSION_ATTEMPT`, `SUBMISSION_RETRY` and `SUBMISSION_SUCCEEDED`.
- `scripts/demo-claim.sql` no longer inserts the seed case event. `scripts/seed.ts` appends it through `appendCaseEvents` so the seeded claim has a verified chain.
- The timeline cursor is `seq`, not `createdAt`. Do not order a hashed timeline by `created_at` or a backfilled legacy event can sort after a new one.
- The trace page and JSON are claim-scoped. A run id from another claim must be a 404, not a 403.
- `pnpm audit:chain` is read-only. It exits non-zero only on `BROKEN`; legacy chains are a warning.

- `pnpm-workspace.yaml` allows the `esbuild` build script. Without it, `tsx`, `vitest` and `drizzle-kit` fail.
- `scripts/seed.ts` must call `client.end()` or the process hangs.
- Better Auth CLI is installed as the `auth` dev dependency. `pnpm auth:generate` regenerates the Drizzle auth schema.
- The shadcn `dashboard-01` block was generated and then trimmed. Unused UI primitives may remain; do not delete them unless you verify nothing imports them.
- Playwright uses the system Google Chrome through `CHROME_PATH` (default Nix profile path) locally on NixOS. CI uses downloaded Chromium.
- `bddgen` generates `.features-gen` before Playwright runs. Use the pnpm scripts; do not run `playwright test` directly on a clean tree.
- `next typegen` generates `.next/types` (including `LayoutProps`). Run `pnpm typegen` before `pnpm typecheck` on a clean tree; `pnpm verify` does it.
- `output: "standalone"` is enabled only when `DOCKER_BUILD=1`. Local and CI `next start` use the normal output; the Docker image uses `.next/standalone/server.js`.
- `server-only` cannot be imported by `src/db` because `scripts/seed.ts` imports the same module. Keep the import rule in `dependency-cruiser` instead.
- `src/db/index.ts` uses a relative import to `lib/env` so `tsx` scripts can resolve it without the Next alias.
- The production image runs migrations and the demo seed. `scripts/migrate.mjs` and `scripts/seed.mjs` need their own runtime deps; the Dockerfile copies a small `scripts/node_modules` from the `tools` stage.
- `POSTGRES_PASSWORD` must be URL-safe (use hex). It is interpolated into `DATABASE_URL`.
- Coolify auto-deploy stays off. GitHub Actions is the only deploy trigger.
- The eval runner drains the global queue. Do not run `pnpm eval:mock` while another worker polls the same database; the worker can steal a case job and the per-case drain times out.
- The eval runner must close the Postgres client in `finally`. Without it the process prints the summary and hangs.
- `pnpm eval:mock` requires a database name ending `_test` or `_e2e`. `pnpm eval` is localhost-only unless `EVAL_ALLOW_REMOTE=1` and refuses to run in CI.
- Do not put the prompt-injection text in the eval email subject. Put it in `Descrição:` so the deterministic detector sees the extracted description and the test proves the model was not called.
- Do not change the eval fixture labels to `Data:`/`Local:`/`Nome:`. The demo packet uses those and the form-fill worker smoke expects `eventDateTime` and `eventPlace` to stay null.
- Do not score a null ground-truth field as “skip”. A null expected value must fail on a non-null actual, or a hallucinating extractor passes.
- Fixture cost is zero by design. Keep the `/evals` mode badge; do not present a fixture cost as a live cost.
- The eval BDD scenario depends on a completed run. CI and `pnpm verify:full` run `pnpm eval:mock` first; a local `pnpm test:bdd` without it fails with a setup message.
- Only the latest eval run keeps claims and uploads. Do not link an old run's case to a claim after cleanup; `eval_cases.claim_id` is null by design.
- `/handover` and `/approvals` filter `claims.is_eval`. Eval cases stop at `DOCS_PENDING` and leave pending email approvals and open escalations; without the filter they pollute the queues.
- `NEEDS_HUMAN` resume edges are explicit. Never add a blanket `NEEDS_HUMAN -> *`; `resumePlan` plus the edge is the guard.
- `resolveEscalation` must not call `transitionClaim` or open a second transaction. The escalation row, the claim row, the events and the job commit together.
- `OVERRIDE_COVERAGE` writes no coverage assessment. `deriveCoverageStatus` reads the resolved escalation and returns `OVERRIDDEN`; do not show a coverage verdict for an overridden claim.
- `REVISE_SUBMISSION` must not enqueue a refill job. A refill changes the PDF after the approval is pinned and the worker fails with `FORM_CHANGED`.
- Resubmission updates the existing `submissions` row. Do not insert a second row: `submissions.claim_id` is unique and `submission_id` is part of the audit trail.
- The `escalation_resolution` enum and the five new `escalation_reason` values are in migration 0014. PG 17 accepts `ADD VALUE` in the migration transaction because the values are not used in the same transaction.
- `scripts/demo-handover.sql` must stay insert-only (`on conflict do nothing`). An `on conflict do update` would reset a seeded claim and undo an advisor decision on the next boot.
- `seed.ts` cannot pass a multi-claim batch to `appendCaseEvents`: the helper takes one claim per call. Loop, one call per seeded claim.
- The Dockerfile copies `scripts/demo-handover.sql`. A missing copy fails the production seed at boot.
- `/handover` queues are read models. Do not add polling; Slice 15 adds `router.refresh()` while a card is pending.
- The seeded exclusion case relies on the fixture coverage model returning `NOT_COVERED` with clause 6.1. Live mode is likely, not guaranteed; the three other seeded reasons are deterministic pre-model rules.
- `worker-smoke` drains the seeded jobs before the cases. Without the pre-drain, a single `runWorkerOnce` can claim a seeded job and the failure assertions flake.
- `TRUNCATE claims CASCADE` also truncates `eval_cases` and wipes the eval history. Reset uses `DELETE FROM claims WHERE is_eval = false`.
- The reset deletes only non-eval claims. Eval claims and their uploads stay; `clearExcept` keeps those directories by claim id.
- `scripts/demo-seed.json` must be copied into the Docker image. A missing copy fails the reset and the boot seed.
- The `-- @@statement` marker must stay a SQL comment. It is the only split point the reset uses.
- The reset API is token-only in every environment. The settings reset asks for the same token when configured; without it, production disables the reset and development stays open. The published demo password alone must never wipe the workspace.
- `seed.mjs` cannot import the TS hash. `scripts/case-event-hash.mjs` plus the parity test is the guard; keep them in sync.
- Auto-refresh must not treat `DOCS_PENDING`, `NEEDS_HUMAN` or `FORM_FILLED` as pending. Those wait for a person and would poll forever.
- The reset advisory lock key is fixed at `2147483001`. Do not reuse it for another maintenance task.
- Production has no worker until Slice 16. A production claim in a worker state polls for two minutes, then the UI stops and shows the pending copy.
