# Evals

Perito runs a synthetic eval suite through the real claim pipeline. The suite
proves the agent works beyond the demo packet and records the result for the
`/evals` page.

## Dataset

- `src/features/evals/domain/dataset.ts` is the source of truth:
  `EVAL_DATASET_VERSION = "evals/v1"` and `EVAL_CASES`.
- 18 cases:
  - 6 clean auto claims
  - 3 missing-document claims (friendly statement, photos, invoice)
  - 2 injury escalations
  - 2 policy mismatches
  - 2 exclusion matches
  - 1 prompt injection inside a document
  - 1 unsupported claim type
  - 1 broken PDF
- `pnpm evals:build` writes deterministic fixtures to
  `assets/evals/fixtures/<case>/` and the committed
  `assets/evals/ground-truth.json`.
- Fixtures are gitignored and regenerated on every run. The ground truth JSON is
  committed and a policy test compares it to `EVAL_CASES`.
- Identities, NIFs, plates, emails and phone numbers are synthetic. No real
  personal data.

## Fixture LLM

`FixtureLlm` reads printed labels from the page text:

- `Número de apólice:`
- `Segurada:`
- `NIF:`
- `Matrícula:`
- `Data do sinistro:`
- `Local do sinistro:`
- `Descrição:`
- `Opositor:`
- `Lesão: Sim` / `Lesão: Não`

The demo packet uses `Data:`, `Local:` and `Nome:`, so its extraction is
unchanged. NIF and plate are redacted before the fixture sees them and restored
after validation.

## Runner

`pnpm eval:mock` and `pnpm eval` run `scripts/run-evals.ts`.

1. Set `LLM_MODE` before importing the app layer.
2. Pick the database and enforce the guard.
3. Regenerate fixtures.
4. Start an `eval_runs` row, mark stale running runs failed, delete older eval
   claims and their uploads, upsert eval clients/policies.
5. For each case: create the claim with `is_eval = true`, attach it to an
   `eval_cases` row, drain the real worker queue with `runWorkerOnce` and
   `workerHandlers`, load a snapshot, score it, and persist the case plus
   `eval_results` assertions.
6. Aggregate the suite metrics, finish the run, prune old runs, print a table.

The runner processes one case at a time. It does not change the queue API and
does not call any approval action. The pipeline stops naturally at
`DOCS_PENDING`, `NEEDS_HUMAN`, `COVERAGE_CHECKED` or `FORM_FILLED`.

Run it with no other worker on the same database. CI has no worker during the
eval step. A per-case drain timeout is 120 seconds.

## Modes

- `pnpm eval:mock`: fixture LLM, no network, database name must end in `_test`
  or `_e2e`. This is the CI mode.
- `pnpm eval`: live OpenRouter, manual only, requires `OPENROUTER_API_KEY`.
  Database host must be localhost unless `EVAL_ALLOW_REMOTE=1`. Refuses to run
  when `CI` is set.

Fixture cost is zero. The `/evals` page labels the run mode so a zero cost is
not mistaken for a live result.

## Scoring

Field accuracy:

- Each case lists `scoredFields`.
- Normalization: policy number uppercase without spaces; NIF digits only; plate
  uppercase alphanumeric only; date ISO; names, places and counterparties
  whitespace-collapsed and lowercase.
- Description passes when every ground-truth keyword appears in the actual
  description.
- Expected null passes only when actual is null. Expected non-null fails on a
  null actual. This catches both invention and omission.
- `fieldAccuracy = correct fields / scored fields`.

Checklist F1:

- Missing required keys are checklist items with `required = true` and status
  other than `PRESENT`.
- Micro precision, recall and F1 over cases where the checklist ran.
- Cases that never reached the checklist are excluded.

Escalation precision and recall:

- Binary: expected escalation reason vs actual open escalation or
  `POLICY_UNMATCHED` event reason.
- Reason accuracy is a separate metric.

End-to-end pass:

- A case passes only when every assertion passes: state, scored facts, checklist
  set, escalation reason, coverage verdict/run status/call count/citation,
  document failure, injection flag, form document and missing fields, pending
  approval, no outbox and no submission.

Latency and cost:

- Case latency is wall clock from claim creation to queue idle.
- Cost and tokens come from `agent_runs`.
- Averages divide by the full case count, so an errored case still counts.

## Storage and retention

- `claims.is_eval` hides eval claims from `/claims`. `/claims/[id]` still works
  for drill-down and shows an `Eval case` badge.
- `eval_runs` stores the run summary, metrics, prompt versions and models.
- `eval_cases` stores the per-case summary.
- `eval_results` stores one row per assertion.
- Only the latest run keeps its claims and uploads. The next run deletes older
  eval claims, cascades their documents/jobs/events and removes
  `uploads/{claimId}`. The last 10 runs keep their metrics and assertions with
  `claim_id` set to null.
- Eval clients and policies are deterministic and kept for reuse.

## CI

`ci.yml` runs `pnpm eval:mock` after `pnpm test:worker` and before the build and
BDD. `pnpm verify:full` does the same. The BDD scenario `@flow:evals` reads the
latest run, so run `pnpm eval:mock` before `pnpm test:bdd` locally.

## Prompt regressions

The fixture LLM does not read prompt text. Mock evals catch pipeline and domain
regressions, not prompt quality. A prompt snapshot test pins the three system
prompts and their versions; changing a prompt fails CI until the version and
hash are updated. Use the manual live eval for the metric delta.
