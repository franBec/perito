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

| From | May depend on | Must not depend on |
| --- | --- | --- |
| `features/*/domain` | Zod, own domain | React, Next, Effect, Drizzle, DB, adapters |
| `features/*/application` | domain, Effect, ports | React, Next, Drizzle, DB, adapters |
| `features/*/adapters` | own ports, domain, DTOs, Drizzle, SDKs, `src/db`, `src/effect/services` | React, Next, `app`, other feature internals |
| `features/*/ui` | feature public API, shared UI, React | DB, Drizzle, adapters |
| `app` | feature public API, boundary wrappers, shared UI | DB, Drizzle, adapters |
| `worker` | feature public API, `effect/runtime`, `lib` | `app`, DB, Drizzle, adapters |
| `composition` | everything | nothing above it |
| `db` | Drizzle, `lib/env` | features, app, components |
| `effect` | shared services | features, adapters |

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
never import Next.js.

The worker polls the `jobs` table with `FOR UPDATE SKIP LOCKED`, leases each
job, retries with exponential backoff and dead-letters exhausted or terminal
failures. Claim state transitions write an append-only `case_events` row in the
same transaction. Delivery is at-least-once: a lease that expires mid-handler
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
- The detail page shows page numbers, character counts and a 400-character
  preview. It is a server component and renders text with
  `whitespace-pre-wrap`.
- No OCR and no page rendering. A scanned PDF has empty page text.
- Extraction stays in `features/claims` because documents belong to the claim
  aggregate. Move it to its own slice only when a second consumer exists.
- The worker is local-only until Slice 16 adds the Compose service. Production
  PDFs stay `PENDING` until then.

## Tests

- `pnpm test:unit`: pure domain logic, adapter mapping, retry classification.
- `pnpm test:arch`: dependency-cruiser plus policy tests.
- `pnpm test:worker`: real-DB worker smoke on `perito_e2e`.
- `pnpm test:bdd`: Playwright + playwright-bdd against Next.js and Postgres.
- `pnpm verify`: lint, typecheck, arch, unit.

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
