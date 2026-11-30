# Perito

**The claims desk that shows its work.**

An AI operator for an insurance advisor: upload an auto claim packet and Perito reads it, extracts the facts with page citations, checks the policy, finds the missing document, drafts the client email, pre-checks coverage against policy clauses, fills the claim form with field-level provenance, and files the claim through a mock insurer gateway. It stops for a human before anything leaves the desk.

**[Live demo →](https://perito.pollito.tech)** · `demo@perito.pt` / `PASS123`
**Walkthrough video (1:21):** [youtu.be/KYu75xpbhXk](https://youtu.be/KYu75xpbhXk)

Built for the **FRANK Winter 2026 hackathon**, Software Engineer challenge.

![Claim detail](docs/screenshots/claim-detail.png)

---

## The problem

A broker handles an auto claim by hand: read the email and attachments, retype the facts into the form, check the policy for coverage and the franquia, notice the client forgot the accident statement, write the client in Portuguese, wait for the reply, fill the PDF, submit to the insurer portal, chase the reference.

Hours of work, no audit trail, and the parts that matter — coverage, deadlines, what the client was told — live in someone's head. AI assistants help with the writing. They cannot run the process.

## What the agent does

One claim type, one fictional insurer, explicit states:

```
RECEIVED → TRIAGED → MATCHED → DOCS_CHECKED → DOCS_PENDING → READY
        → COVERAGE_CHECKED → FORM_FILLED → AWAITING_APPROVAL → SUBMITTED
```

1. **Reads** the PDFs and extracts nine fields, each with a page citation and a confidence score. NIF, email, phone and plate are redacted before any model call and restored after.
2. **Matches** the policy deterministically: policy number, then NIF, then name + plate. A key that is present but unknown escalates instead of guessing.
3. **Checks** the Atlântica document checklist and names the missing item.
4. **Drafts** the client email in PT-PT and **stops**. The advisor edits, approves, or rejects with a reason.
5. **Resumes** when the client reply arrives, re-checks the checklist, and re-runs the dependent steps.
6. **Pre-checks coverage** against stored policy clauses, with the franquia, the notification deadline and cited clauses. Injury, exclusion, unmatched policy, low confidence, unsupported claim types and prompt injection stop the case before or after the model call.
7. **Fills** the claim form PDF with provenance per field: cited fact, policy record, client record, computed value, or advisor input.
8. **Submits** after a second human approval. A forced 503 is retried with the same idempotency key and produces one receipt, never two.
9. **Stops** anywhere it is unsure and lands the claim in `/handover` with the reason, the evidence and the recommended action.
10. **Records** everything: a hash-chained case timeline, a per-run trace with call cost and latency, and an eval dashboard.

## Try it in three minutes

1. Open the live link and log in.
2. `/settings` → **Load demo packet** (or **Reset demo data** first).
3. The claim page advances by itself. Open the facts table and click a citation chip — it opens the cited page of the PDF.
4. The checklist finds the missing accident statement. Approve the drafted email.
5. **Simulate client reply**. The checklist clears and the coverage pre-check runs.
6. Read the coverage card: verdict, franquia, deadline, cited clauses, confidence. The rule is printed on the card: _"Pre-check for advisor review. Perito does not give final advice; the advisor decides."_
7. The form card asks for the two fields the packet never carried. Fill them, save, open the PDF.
8. **Request submission approval → approve.** The mock gateway returns 503, the worker retries, the receipt appears with two attempts.
9. `/handover` holds the four seeded adversarial cases. `/evals` shows the last eval run. `/claims/<id>/timeline` shows the hash chain.

The model is live, so a run can stop: a low-confidence fact, an exclusion, an unmatched policy or a prompt-injection signal all land in `/handover` with the reason and a recommended action. Re-run fact extraction there, or start over from `/settings` → **Reset demo data**. Stopping is the designed behaviour, not a bug: the coverage pre-check is a pre-check, and the advisor decides.

## Screenshots

| Facts with citations                 | Coverage pre-check                         |
| ------------------------------------ | ------------------------------------------ |
| ![Facts](docs/screenshots/facts.png) | ![Coverage](docs/screenshots/coverage.png) |

| Handover queue                             | Evals                                |
| ------------------------------------------ | ------------------------------------ |
| ![Handover](docs/screenshots/handover.png) | ![Evals](docs/screenshots/evals.png) |

| Claim form                         | Submission receipt                             |
| ---------------------------------- | ---------------------------------------------- |
| ![Form](docs/screenshots/form.png) | ![Submission](docs/screenshots/submission.png) |

---

## Design decisions

The choices a reviewer should argue with:

**Postgres is the durability layer, not the runtime.** Every step is a `jobs` row with a lease, an attempts counter and a dead-letter sink. Effect orchestrates the work in-process; it never owns the queue. Restart the process and the claim continues.

**Deterministic core, LLM at the edges.** The state machine, the policy match, the checklist, the email copy, the form fill and the submission are plain TypeScript. Only three steps call a model, each with a Zod schema, a prompt version and a fixed budget: primary, one corrective primary, one fallback, then escalate. There is no free-form agent loop with side effects.

**No tool-loop theatre.** The roadmap called for `assess_coverage` as a tool loop over `get_policy_clauses` and `get_client_history`. Both inputs are already in Postgres, so they are deterministic inputs, not tool calls — one bounded call follows. That is why there is no `tool_calls` table: `agent_steps` records the boundary that exists.

**Citations are validated, not trusted.** Every quote is resolved against the stored page text after whitespace and case normalisation. A fabricated or paraphrased quote triggers a repair call, then a fallback, then an escalation. A null value must carry confidence 0 and no citation.

**Human gates are states.** `EMAIL_SEND` and `CLAIM_SUBMIT` are approval rows, and the claim cannot skip them. The email's outbox row is written inside the approval transaction, so a crash cannot send without a decision. Submission is different on purpose: the server action writes the row and the job, and the worker calls the gateway. A slow gateway must never block a human decision, and a retry must survive a deploy.

**Idempotency is structural.** Every outbound effect has a key. Retries reuse it. The mock gateway returns the same reference for the same key, and `submissions.claim_id` is unique: one claim, one receipt, even after the forced 503.

**Resume keeps the key.** A resolved escalation appends `:resume:{escalationId}` to the original job key. No random suffixes, so a duplicate delivery is still recognisable as a duplicate.

**The audit chain is tamper-evident, not tamper-proof.** `case_events` carries `seq`, `prev_hash`, `hash` and `hash_version` (`sha256/v1`). One helper is the only place allowed to insert an event, and an architecture test enforces it. The chain detects a modified row, an interior deletion and a deleted tail. A database-level attacker who rewrites the whole chain is out of scope, and this README says so.

**Auth stays outside Effect.** The Better Auth session is read at the Next.js boundary; plain data goes into Effects. No ambient session in a use case, no Effect type in a component.

## Engineering guardrails

The rules are mechanical, so a wrong layer fails CI instead of review:

- **Hexagonal dependencies** enforced by `dependency-cruiser`: `domain` imports no React, Next, Effect, Drizzle or DB; `ui` imports no adapters; the worker imports no Drizzle and no feature adapters.
- **22 architecture-policy tests** in `tests/policy` on top of the layer rules: no direct `case_events` insert outside the audit helper, no `runEffect` in a page or a server action, no Effect types in `.tsx`, no prompt text in `agent_steps`, no database row shape in a DTO.
- **Zod at every boundary.** One schema layer for forms, server actions, AI SDK output and route bodies. Effect Schema is deliberately not mixed in.
- **Errors mapped once.** `ActionResult<T>` for actions, RFC 9457 `application/problem+json` for routes. No cause, stack or database message reaches the UI.
- **Prompt regression guard.** A test pins the three system prompts by version and hash. A prompt change fails CI until the version is bumped, so prompt quality is measured by the eval, not by vibes.
- **`pnpm verify`** = format check, lint, typegen, typecheck, architecture policy, unit. **`pnpm verify:full`** adds build, a test-database reset, the worker smoke, the eval suite and 28 Playwright BDD scenarios.

## Evidence

Latest eval run, fixture mode, on the real worker pipeline:

| Metric                        | Value                       |
| ----------------------------- | --------------------------- |
| Pass rate                     | 18/18                       |
| Field accuracy                | 100% (162/162 scored facts) |
| Checklist F1                  | 1.000 (15 cases)            |
| Escalation precision / recall | 1.000 / 1.000               |
| Average latency               | 328 ms per case             |
| Average cost                  | $0.0000 (fixture mode)      |

| Signal                                                                                                                                           | Where                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| 18 case categories: 6 clean, 3 missing documents, 2 injury, 2 policy mismatch, 2 exclusion, 1 prompt injection, 1 unsupported type, 1 broken PDF | `/evals`, `docs/evals.md`                 |
| 28 BDD scenarios over 17 feature files                                                                                                           | `e2e/features`                            |
| 63 unit and adapter test files                                                                                                                   | `src/**/*.test.ts`                        |
| 22 architecture-policy tests                                                                                                                     | `tests/policy`                            |
| 15 migrations, 23 domain tables                                                                                                                  | `drizzle/`                                |
| Hash-chain verifier                                                                                                                              | `pnpm audit:chain`                        |
| Trace JSON, metadata only                                                                                                                        | `GET /api/claims/[id]/runs/[runId]/trace` |

Evals are honest about mode. `pnpm eval:mock` is fixture mode, zero cost, run in CI. `pnpm eval` is live OpenRouter, manual and paid. The dashboard labels the mode, and the fixture cost is never presented as a live cost.

## Architecture

```mermaid
flowchart LR
  UI[Next.js App Router] -->|server actions| UC[use cases · Effect]
  UC --> PG[(Postgres)]
  UC -->|insert jobs| PG
  W[[worker loop]] -->|claim with lease| PG
  W --> H[step handlers]
  H --> LLM[bounded LLM calls]
  H --> DOC[unpdf · pdf-lib]
  H --> GW[email · insurer gateways]
  H --> PG
  PG --> AUD[case_events hash chain]
```

```text
src/features/
  claims/    domain · application · adapters · ui
  llm/       port, fixture adapter, OpenRouter adapter
  email/     port, mock gateway
  insurer/   port, mock gateway, receipt ids
  evals/     dataset, scoring, runner
  jobs/      queue, lease, retry, dead-letter
src/effect/  runtime, Db, Clock, Logger
src/worker/  loop, handlers, config
src/composition/app-layer.ts   the only port → adapter binding
```

Routes:

```text
/                 landing
/login            demo gate
/dashboard        overview
/claims           list           /claims/new   intake
/claims/[id]      case detail    /timeline     hash-chained events
/claims/[id]/runs/[runId]        trace viewer  /audit  audit page
/approvals        pending human gates
/handover         every case the agent stopped
/evals            latest eval run
/settings         demo controls
/api/claims       multipart intake
/api/health       Effect + Postgres health probe
```

## Stack

Next.js 16.4 App Router · React 19 · TypeScript 5.9 · Tailwind 4 · shadcn/ui · Postgres 17 · Drizzle 0.45 · Better Auth 1.7 · Effect 4.1 LTS · AI SDK 7 with OpenRouter (`deepseek-v4.1-flash` primary, `glm-5.3-flash` fallback) · `unpdf` · `pdf-lib` · Vitest 5 · Playwright + `playwright-bdd` · Docker Compose · Coolify · GitHub Actions.

## Run it locally

```bash
cp .env.example .env      # set BETTER_AUTH_SECRET
pnpm install
pnpm db:up                # Postgres 17 on :5433
pnpm db:migrate && pnpm db:seed
pnpm worker               # terminal 2: the job worker
pnpm dev                  # → http://localhost:3000
```

The web app and the worker share one composition root and one Postgres. The worker is a separate process, so HTTP latency never couples to job execution, and one image serves both commands.

```bash
pnpm verify        # format, lint, typegen, typecheck, arch policy, unit
pnpm verify:full   # + build, DB reset, worker smoke, eval, BDD
pnpm eval:mock     # 18 synthetic claims, fixture LLM, no network
pnpm test:bdd      # Playwright on :3100 against a dedicated database
```

Full command list: `package.json`. Architecture: `docs/architecture.md`. Deploy: `docs/coolify.md`. PR process: `docs/pr-workflow.md`.

## Demo mode

`/settings` holds the demo controls: reset to the seeded state in one transaction, load the committed packet, simulate the client reply, jump to the submission gate with the forced outage, and the eval status.

Reset deletes only non-eval claims, restores the five seeded cases and appends their audit events through the same hash helper as production. It requires `DEMO_RESET_TOKEN` when one is configured; without it, production disables the reset and development stays open. `POST /api/demo/reset` is token-only in every environment.

## Limits

Stated plainly, because the demo is judged on what is real:

- **Mock third parties.** Email and the insurer gateway are adapters selected by env. `EMAIL_GATEWAY=resend` throws at composition instead of pretending.
- **No OCR.** Text PDFs only. A scanned packet yields empty page text, and the pipeline says so.
- **One claim type, one insurer.** Auto collision, Atlântica Seguros. Not a multi-tenant product.
- **Coverage is a pre-check.** Cited, confidence-scored, advisor-decided. Not insurance advice and not a final decision.
- **Fixture LLM exists for tests.** Deterministic and schema-validated, so CI runs key-free. Live mode uses OpenRouter and pays per call.
- **Eval metrics in this README are fixture mode.** Live mode is manual, because it costs money and the prompt quality is not something CI should gate on.
- **Roadmap items are marked as such.** `memories` is planned, not shipped. Nothing here is a feature flag away from existing.

## License

MIT. See [LICENSE](./LICENSE).

You can use, modify and redistribute this project, including commercially, as long as the copyright notice and permission notice stay with substantial copies.

Built by [Franco Becvort](https://pollito.dev).

## Disclaimer

Hackathon demo. Not insurance advice, not a licensed claims handler, not connected to a real insurer. Every document, person and policy is synthetic.
