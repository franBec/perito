# Perito

The claims desk that shows its work.

Perito is an AI claims operator for insurance advisors. It reads a claim packet, extracts the facts with page citations, checks the policy, finds missing evidence, drafts the client message, fills the claim form and stops for a human before anything leaves the desk.

Built for the **FRANK Winter 2026 hackathon**, Software Engineer challenge.

## Context

FRANK builds an AI operator for insurance advisors. The hackathon brief asks for a full-stack app with an agent that completes an insurance task end to end, shows the agent infrastructure, and ships with evaluations and logs.

Perito focuses on one task: **auto claim intake and filing for a broker**.

Demo flow:

1. Advisor uploads a claim email, policy PDF, photos and invoice.
2. Agent extracts fields with page citations and matches the policy.
3. Agent checks the insurer document checklist and finds a missing document.
4. Agent drafts a PT-PT client email. Advisor edits and approves it.
5. Client reply arrives. The case resumes.
6. Agent checks coverage, franquia and exclusions against policy clauses.
7. Agent fills the claim form PDF with field-level provenance.
8. Advisor approves submission.
9. Mock insurer gateway fails once. Worker retries with the same idempotency key, then succeeds.
10. Timeline shows every step, tool call, retry, cost and approval.

The app is deployed as a synthetic demo. No real client data.

## Status

Claim intake, PDF text extraction, citation-backed fact extraction, policy match, the document checklist, the client email approval gate, the coverage pre-check and the claim form fill work. What works today:

- Next.js 16 App Router, Tailwind 4, shadcn dashboard shell.
- Better Auth email/password login with a seeded demo advisor.
- Dedicated Postgres 17 via Docker Compose, plus a separate `perito_e2e` database.
- Drizzle schema and migrations for auth and claim domain tables.
- Effect 4 `ManagedRuntime`, `Db` service, typed errors, health route.
- Standard error boundary: `ActionResult` for actions, RFC 9457 problem responses for routes.
- Hexagonal layer rules enforced by `dependency-cruiser` and policy tests.
- Durable Postgres job queue and worker with leases, retries and dead-letter.
- Claim packet upload with local document storage, PDF page text, and a document viewer route.
- LLM claim fact extraction with page citations, confidence badges, repair/fallback and a per-call trace.
- Deterministic policy match by policy number, NIF or name + plate, with `UNMATCHED_POLICY` escalation.
- Coverage clause map with exact quotes, page citations and a policy card on the claim page.
- Config-driven Atlântica document checklist with present/missing/invalid/needs-review items, evidence links and `DOCS_PENDING`.
- Deterministic PT-PT client email draft, edit/approve/reject with a required reason, a mock outbox row written only after approval, and a simulated client reply that resumes the checklist to `READY`.
- Citation-backed coverage pre-check with stored policy clause links, franquia and notification deadline, plus hard escalation rules for injury, unmatched policy, exclusions, low confidence, unsupported claim types, prompt injection and missing clauses.
- Coverage and escalation cards on the claim page, always labelled "Pre-check for advisor review".
- Deterministic Atlântica claim form fill with `pdf-lib`: a committed AcroForm template, one filled PDF per claim, field-level provenance (extracted fact, policy record, client record, computed or advisor input) and a claim-scoped preview/download route.
- Advisor input on the form card for the missing fields; the claim only reaches `FORM_FILLED` once every required field is present.
- Submission through the mock Atlântica gateway: a `CLAIM_SUBMIT` approval gate, one receipt per claim, worker retry on a forced 503 with the same idempotency key, a non-retryable 400 that hands the claim to a human, and a receipt card with the gateway, timestamp, reference and attempt count.
- Case timeline, per-run trace page and metadata-only trace JSON. Every claim has a SHA-256 `case_events` chain with a tail anchor, an audit badge and an authenticated audit page/route.
- Synthetic eval suite: 18 cases through the real pipeline, `eval_runs`/`eval_cases`/`eval_results`, field accuracy, checklist F1, escalation precision/recall, pass rate, latency and cost, with the latest run on `/evals`.
- Real `/approvals` queue for pending client emails and submission approvals, oldest first, with age/SLA, a stale badge and inline approve/reject.
- `/handover` queue for every reason the agent stops: reason, detail, evidence links (facts, policy clauses, trace, timeline), a recommended next step, age/SLA, assign and resolve.
- Audited resolve and resume: re-run facts, assign a policy, re-run coverage, record an advisor coverage decision, redraft the client email, or revise a failed submission. Each decision writes the resolution, the claim transition, the case events and the next job in one transaction.
- Four seeded adversarial cases (injury, exclusion, unmatched policy, prompt injection) built from real documents, facts and clauses; the worker produces the escalation and the trace.
- `/settings` demo controls: a one-transaction reset that restores the seeded rows and clears demo uploads while keeping the eval history, a one-click demo packet, a simulated client reply, the submission outage gate and the latest eval status. The reset and `POST /api/demo/reset` require `DEMO_RESET_TOKEN`; the published demo password alone cannot wipe the workspace.
- Claim cards refresh themselves while the worker owns the claim, so a demo does not need a manual reload.
- Playwright + `playwright-bdd` flows for login, claim detail, intake, extraction, fact extraction, policy match, the document checklist, the client email, the coverage pre-check, the claim form fill, the submission, the timeline/audit/trace flow, the eval dashboard, the approvals queue, the handover queue and the demo controls.
- Production Dockerfile, Compose stack and Coolify deploy workflow.
- English UI, PT-PT client communications.

Next: demo reset and demo controls.

## Tech stack

- **Framework**: Next.js 16.4.6, React 19, App Router
- **Language**: TypeScript 5.9
- **UI**: Tailwind CSS 4, shadcn/ui dashboard block
- **Database**: Postgres 17, Drizzle ORM 0.45
- **Auth**: Better Auth 1.7 with Drizzle adapter, email/password, scrypt, database sessions
- **Effect**: Effect 4.1 LTS, `ManagedRuntime`, typed errors, retries, dependency injection
- **LLM**: Vercel AI SDK 7 with OpenRouter
  - Primary: `deepseek/deepseek-v4.1-flash`
  - Fallback/drafting: `z-ai/glm-5.3-flash`
- **Documents**: `unpdf` for PDF text, `pdf-lib` for form filling
- **Tests**: Vitest 5, `@effect/vitest`, Playwright 1.65 + `playwright-bdd`
- **Deploy**: Docker, Docker Compose, Coolify, GitHub Actions

## Quick start

Requirements: Node 24+, pnpm 12+, Docker.

```bash
cp .env.example .env
```

Set `BETTER_AUTH_SECRET` to a long random string. `DEMO_PASSWORD` is the shared demo password.

```bash
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Use `demo@perito.pt` and the `DEMO_PASSWORD` value.

Useful commands:

```bash
pnpm dev          # Next.js dev server
pnpm build        # production build
pnpm start        # production server
pnpm lint         # ESLint
pnpm format       # prettier --write
pnpm format:check # prettier --check
pnpm typegen      # generate Next route types
pnpm typecheck    # tsc --noEmit
pnpm test         # unit + architecture policy
pnpm test:unit
pnpm test:arch
pnpm test:bdd     # Playwright BDD on port 3100
pnpm test:bdd:prod # production smoke against PW_BASE_URL
pnpm test:worker  # real-DB worker smoke
pnpm evals:build  # regenerate eval fixtures and ground truth
pnpm eval:mock    # fixture eval suite, no network
pnpm eval         # live OpenRouter eval, manual
pnpm verify       # format + lint + typegen + typecheck + arch + unit
pnpm verify:full  # verify + build + test DB reset + worker smoke + eval + BDD
pnpm db:up        # start local Postgres on :5433
pnpm db:down      # stop local Postgres
pnpm db:generate  # generate Drizzle migration
pnpm db:migrate   # apply migrations
pnpm db:seed      # create/update the demo advisor
pnpm db:studio    # Drizzle Studio
pnpm db:test:create
pnpm db:test:reset
pnpm feature:branch "slug"
pnpm fix:branch "slug"
pnpm record:flow @flow:name
```

Architecture and workflow: `docs/architecture.md` and `docs/pr-workflow.md`.
Deployment: `docs/coolify.md`.

## Workflow

`main` is protected. Every change lands through a PR and the `ci-gate` check.

- `feature/<epoch>-<slug>`: full PR template, Mermaid flow diagrams, recording, full BDD.
- `fix/<epoch>-<slug>`: short PR body, `verify` plus smoke BDD.
- Markdown-only changes: `ci-gate` passes without the heavy jobs.

Start a branch with `pnpm feature:branch "slug"` or `pnpm fix:branch "slug"`.

## Architecture

```text
Next.js App Router
├── /                  public landing
├── /login             Better Auth demo gate
├── /dashboard         protected shell
├── /claims            claim list and case detail
├── /claims/new        claim packet intake
├── /approvals         human gates
├── /evals             eval runs and metrics
└── /api
    ├── /auth/[...all] Better Auth handler
    ├── /claims        multipart claim intake
    └── /health        Effect + Postgres health check

Server layer
├── Better Auth        session, scrypt password, DB sessions
├── Drizzle            domain schema and queries
├── Effect services    Db, LLM, storage, email, insurer, clock, logger
├── Worker             Postgres-backed state machine
└── AI SDK             OpenRouter models, Zod tools, structured output
```

Design decisions:

- **Postgres is the source of truth for durability.** Effect orchestrates work; it is not the queue. Queued steps survive restarts.
- **Deterministic core, LLM at the edges.** The state machine is explicit. LLM calls are bounded steps with Zod input/output.
- **Human gates are states, not prompts.** Client email send and claim submission require approval.
- **Every effect is idempotent.** Retries reuse idempotency keys and never duplicate a submission.
- **Zod at the AI SDK boundary.** Effect Schema is not mixed into LLM tools; AI SDK expects Zod.
- **Auth stays outside Effect.** Read the Better Auth session at the Next.js boundary and pass plain data into Effects.

## Data model

Implemented domain tables:

- `clients`, `policies`, `claims`, `documents`, `document_pages`, `case_events`
- `extractions`, `policy_clauses`, `checklist_items`
- `approvals`, `outbox`
- `coverage_assessments`, `coverage_assessment_clauses`, `escalations`
- `form_fields`, `submissions`
- `case_events` with `seq`, `prev_hash`, `hash` and `hash_version`
- `agent_runs`, `agent_steps`, `llm_calls`, `jobs`
- `eval_runs`, `eval_cases`, `eval_results`

Planned domain tables:

- `memories`

The roadmap's `tool_calls` is stale: deterministic steps are `agent_steps`. Add `tool_calls` only when a real LLM tool boundary exists.

Auth tables are generated in `src/db/auth-schema.ts`. Do not hand-edit them; regenerate with `pnpm auth:generate` after changing the Better Auth config.

## Auth

- Better Auth email/password only. No social providers, email verification, password reset, 2FA or admin plugin.
- One seeded demo advisor: `demo@perito.pt`, display name `Franco Becvort`.
- Login UI is one password field; the email is fixed.
- `nextCookies()` sets cookies from server actions.
- The protected `(app)` layout validates the session. There is intentionally no `proxy.ts` in v1.
- `DEMO_PASSWORD` is used by the seed script. Better Auth stores a scrypt hash in the `account` table.
- Rotate `BETTER_AUTH_SECRET` to invalidate all sessions.

## Adapters

Both are mock-first so the demo is safe:

- `EmailGateway`: mock-first. The approval transaction writes the `outbox` row; the mock gateway returns a receipt and never touches the network. A Resend adapter can be added behind `EMAIL_GATEWAY=resend`; the mode currently fails fast at composition.
- `InsurerGateway`: returns receipts and can simulate a 503 for the retry demo. Real insurer integrations are out of scope.

## Evaluations

The eval suite runs 18 synthetic claims through the real worker pipeline. It
covers:

- 6 clean auto claims
- 3 missing-document claims
- 2 injury escalations
- 2 policy mismatches
- 2 exclusion matches
- 1 prompt injection inside a document
- 1 unsupported claim type
- 1 broken PDF

Metrics: field accuracy, checklist F1, escalation precision/recall, end-to-end
pass rate, average latency and average cost. The latest run renders on `/evals`
with a per-case table and failure reasons.

```bash
pnpm evals:build  # deterministic fixtures + committed ground truth
pnpm eval:mock    # fixture LLM, test database, no network
pnpm eval         # live OpenRouter, manual
```

`pnpm eval:mock` runs in CI before BDD. `pnpm eval` is manual because it costs
money. Fixture cost is zero and the page labels the mode. The dataset, scoring
formulas, retention and prompt-regression guard are documented in
[`docs/evals.md`](docs/evals.md).

## Deployment

Target: Coolify on the existing VPS, domain `perito.pollito.tech`.

Compose services:

- `db` — dedicated Postgres 17, private network, own volume
- `web` — Next.js, port 3000
- `worker` — Effect worker, no public port (Slice 2)

The runbook lives in `docs/coolify.md`. Docker builds the Next standalone image;
the entrypoint runs migrations and the demo seed. GitHub Actions triggers
Coolify after `ci-gate`, then runs a production smoke. Coolify auto-deploy
stays off. No SSH is required.

## License

MIT. See [LICENSE](./LICENSE).

You can use, modify and redistribute this project, including commercially, as long as the copyright notice and permission notice stay with substantial copies. Credit: **Franco Becvort**.

## Disclaimer

Perito is a hackathon demo. It is not insurance advice, not a licensed claims handler, and not connected to a real insurer. All documents and people are synthetic.
