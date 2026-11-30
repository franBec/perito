import "dotenv/config";

import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";

type EvalMode = "fixture" | "live";

function parseMode(argv: string[]): EvalMode {
  const index = argv.indexOf("--mode");
  const value = index === -1 ? "fixture" : argv[index + 1];

  if (value !== "fixture" && value !== "live") {
    throw new Error("--mode must be fixture or live");
  }

  return value;
}

function databaseName(url: string): string {
  return new URL(url).pathname.replace(/^\//, "");
}

function assertEvalDatabase(url: string, mode: EvalMode): void {
  const name = databaseName(url);
  const host = new URL(url).hostname;

  if (mode === "fixture") {
    if (!/(_test|_e2e)$/.test(name)) {
      throw new Error(
        `Refusing to run mock evals against ${name}: the name must end in _test or _e2e`,
      );
    }

    return;
  }

  if (process.env.CI) {
    throw new Error("Live evals are manual only and never run in CI");
  }

  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";

  if (!local && process.env.EVAL_ALLOW_REMOTE !== "1") {
    throw new Error(
      `Refusing a live eval against ${host}: use localhost or set EVAL_ALLOW_REMOTE=1`,
    );
  }
}

const mode = parseMode(process.argv);
process.env.LLM_MODE = mode;
process.env.EMAIL_GATEWAY ??= "mock";
process.env.INSURER_GATEWAY ??= "mock";

const databaseUrl =
  mode === "fixture"
    ? (process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL)
    : process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL_TEST or DATABASE_URL must be set");
}

process.env.DATABASE_URL = databaseUrl;
assertEvalDatabase(databaseUrl, mode);

if (mode === "live" && !process.env.OPENROUTER_API_KEY) {
  throw new Error("OPENROUTER_API_KEY is required for a live eval");
}

const { Effect } = await import("effect");
const { runEffect } = await import("../src/effect/runtime");
const {
  CURRENT_PROMPT_VERSIONS,
  EVAL_CASES,
  EVAL_DATASET_VERSION,
  EvalRepository,
  aggregateEvalMetrics,
  errorCaseOutcome,
  scoreEvalCase,
} = await import("../src/features/evals");
const { createClaimFromPacket } = await import("../src/features/claims");
const { runWorkerOnce } = await import("../src/worker/run");
const { workerHandlers } = await import("../src/worker/handlers");
const { buildEvalFixtures } = await import("./evals/generate");
const { client } = await import("../src/db");

const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR ?? "./uploads");
const CASE_TIMEOUT_MS = 120_000;
const RUN_KEEP = 10;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function workerConfig(workerId: string) {
  return {
    workerId,
    pollMs: 10,
    leaseMs: 30_000,
    backoffBaseMs: 1,
    backoffMaxMs: 10,
    now: () => new Date(),
  };
}

async function drainCase(claimId: string, workerId: string): Promise<void> {
  const deadline = Date.now() + CASE_TIMEOUT_MS;

  for (;;) {
    if (Date.now() > deadline) {
      throw new Error("The eval case drain timed out");
    }

    const result = await runWorkerOnce(workerConfig(workerId), workerHandlers);
    const state = await runEffect(
      Effect.gen(function* () {
        const repository = yield* EvalRepository;

        return yield* repository.findJobState(claimId);
      }),
    );

    if (state.pending === 0 && state.running === 0) {
      return;
    }

    if (!result.processed) {
      const delay =
        state.nextRunAfter === null
          ? 10
          : state.nextRunAfter.getTime() - Date.now();

      await sleep(Math.min(Math.max(delay, 10), 1000));
    }
  }
}

async function main() {
  const fixturesRoot = await buildEvalFixtures(EVAL_CASES);
  const runId = randomUUID();
  const startedAt = new Date();
  const scoredCases: Array<{
    expected: (typeof EVAL_CASES)[number]["expected"];
    outcome: ReturnType<typeof scoreEvalCase>;
  }> = [];
  let passedCount = 0;

  const clientsById = new Map(
    EVAL_CASES.map((spec) => [spec.identity.clientId, spec.identity]),
  );
  const policiesById = new Map(
    EVAL_CASES.map((spec) => [spec.identity.policyId, spec.identity]),
  );

  const staleClaimIds = await runEffect(
    Effect.gen(function* () {
      const repository = yield* EvalRepository;

      yield* repository.markInterruptedRunsFailed({
        now: startedAt,
        olderThanMs: 30 * 60 * 1000,
      });

      const ids = yield* repository.cleanupClaimsBefore({
        before: startedAt,
      });

      yield* repository.ensureDataset({
        clients: [...clientsById.values()].map((identity) => ({
          id: identity.clientId,
          name: identity.clientName,
          email: identity.clientEmail,
          phone: identity.clientPhone,
          nif: identity.clientNif,
        })),
        policies: [...policiesById.values()].map((identity) => ({
          id: identity.policyId,
          clientId: identity.clientId,
          insurer: "Atlântica Seguros",
          policyNumber: identity.policyNumber,
          plate: identity.plate,
          franquiaCents: identity.franquiaCents,
          startsOn: identity.startsOn,
          endsOn: identity.endsOn,
        })),
      });

      yield* repository.startRun({
        id: runId,
        mode,
        datasetVersion: EVAL_DATASET_VERSION,
        caseCount: EVAL_CASES.length,
        startedAt,
        promptVersions: { ...CURRENT_PROMPT_VERSIONS },
        models: {
          primary: process.env.OPENROUTER_MODEL_PRIMARY ?? "default",
          fallback: process.env.OPENROUTER_MODEL_FALLBACK ?? "default",
          mode,
        },
      });

      return ids;
    }),
  );

  for (const claimId of staleClaimIds) {
    await rm(path.join(UPLOAD_ROOT, claimId), {
      recursive: true,
      force: true,
    });
  }

  try {
    for (const spec of EVAL_CASES) {
      const caseId = randomUUID();
      const caseStartedAt = new Date();

      await runEffect(
        Effect.gen(function* () {
          const repository = yield* EvalRepository;

          yield* repository.startCase({
            id: caseId,
            runId,
            caseKey: spec.key,
            position: spec.position,
            category: spec.category,
            expectedState: spec.expected.terminalState,
            startedAt: caseStartedAt,
          });
        }),
      );

      try {
        const files = await Promise.all(
          spec.packet.map(async (file) => ({
            filename: file.filename,
            kind: file.kind,
            data: new Uint8Array(
              await readFile(path.join(fixturesRoot, spec.key, file.filename)),
            ),
          })),
        );

        const created = await runEffect(
          createClaimFromPacket({
            emailSubject: spec.emailSubject,
            policyNumber: spec.printedPolicyNumber,
            files,
            limits: {
              maxFileBytes: 10_485_760,
              maxTotalBytes: 26_214_400,
            },
            actor: "eval",
            now: new Date(),
            claimType: spec.claimType,
            isEval: true,
          }),
        );

        await runEffect(
          Effect.gen(function* () {
            const repository = yield* EvalRepository;

            yield* repository.attachClaim({
              caseId,
              claimId: created.id,
            });
          }),
        );

        await drainCase(created.id, `eval:${runId}:${spec.key}`);

        const snapshot = await runEffect(
          Effect.gen(function* () {
            const repository = yield* EvalRepository;

            return yield* repository.loadSnapshot(created.id);
          }),
        );

        if (snapshot === null) {
          throw new Error("The eval claim snapshot is missing");
        }

        const latencyMs = Date.now() - caseStartedAt.getTime();
        const outcome = scoreEvalCase(spec.expected, {
          ...snapshot,
          latencyMs,
        });
        const finishedAt = new Date();

        await runEffect(
          Effect.gen(function* () {
            const repository = yield* EvalRepository;

            yield* repository.finishCase({
              caseId,
              runId,
              status: outcome.status,
              terminalState: snapshot.state,
              failureReasons: outcome.failureReasons,
              metrics: outcome.metrics,
              latencyMs: outcome.metrics.latencyMs,
              costUsdMicros: outcome.metrics.costUsdMicros,
              finishedAt,
              assertions: outcome.assertions,
            });
          }),
        );

        scoredCases.push({ expected: spec.expected, outcome });

        if (outcome.status === "PASSED") {
          passedCount += 1;
        }

        console.log(
          `${spec.key.padEnd(16)} ${outcome.status.padEnd(6)} ${snapshot.state}`,
        );
      } catch (error) {
        const latencyMs = Date.now() - caseStartedAt.getTime();
        const outcome = errorCaseOutcome(errorMessage(error), latencyMs);
        const finishedAt = new Date();

        await runEffect(
          Effect.gen(function* () {
            const repository = yield* EvalRepository;

            yield* repository.finishCase({
              caseId,
              runId,
              status: "ERROR",
              terminalState: null,
              failureReasons: outcome.failureReasons,
              metrics: outcome.metrics,
              latencyMs,
              costUsdMicros: 0,
              finishedAt,
              assertions: outcome.assertions,
            });
          }),
        );

        scoredCases.push({ expected: spec.expected, outcome });

        console.log(`${spec.key.padEnd(16)} ERROR  ${errorMessage(error)}`);
      }
    }

    const metrics = aggregateEvalMetrics(scoredCases, EVAL_CASES.length);
    const finishedAt = new Date();

    await runEffect(
      Effect.gen(function* () {
        const repository = yield* EvalRepository;

        yield* repository.finishRun({
          runId,
          status: "COMPLETED",
          passedCount,
          failedCount: EVAL_CASES.length - passedCount,
          metrics,
          durationMs: finishedAt.getTime() - startedAt.getTime(),
          finishedAt,
          error: null,
        });

        yield* repository.pruneRuns({ keep: RUN_KEEP });
      }),
    );

    console.log("");
    console.log(`Eval run ${runId} (${mode})`);
    console.log(`Pass rate        ${passedCount}/${EVAL_CASES.length}`);
    console.log(
      `Field accuracy   ${(metrics.fieldAccuracy * 100).toFixed(1)}% (${metrics.fieldCorrect}/${metrics.fieldScored})`,
    );
    console.log(
      `Checklist F1     ${metrics.checklistF1.toFixed(3)} (${metrics.checklistEvaluatedCases} cases)`,
    );
    console.log(
      `Escalation P/R   ${metrics.escalationPrecision.toFixed(3)} / ${metrics.escalationRecall.toFixed(3)}`,
    );
    console.log(`Avg latency      ${metrics.avgLatencyMs.toFixed(0)} ms`);
    console.log(
      `Avg cost         $${(metrics.avgCostUsdMicros / 1_000_000).toFixed(6)}`,
    );

    if (passedCount !== EVAL_CASES.length) {
      process.exitCode = 1;
    }
  } catch (error) {
    const finishedAt = new Date();

    await runEffect(
      Effect.gen(function* () {
        const repository = yield* EvalRepository;

        yield* repository.finishRun({
          runId,
          status: "FAILED",
          passedCount,
          failedCount: EVAL_CASES.length - passedCount,
          metrics: null,
          durationMs: finishedAt.getTime() - startedAt.getTime(),
          finishedAt,
          error: errorMessage(error),
        });
      }),
    );

    throw error;
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end();
  });
