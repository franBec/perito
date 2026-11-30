import Link from "next/link";
import { FlaskConicalIcon } from "lucide-react";

import { PagePlaceholder } from "@/components/page-placeholder";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import type { EvalCaseView, EvalRunView } from "../application/dto";

const percentFormat = new Intl.NumberFormat("en-GB", {
  style: "percent",
  maximumFractionDigits: 0,
});

const decimalPercentFormat = new Intl.NumberFormat("en-GB", {
  style: "percent",
  maximumFractionDigits: 1,
});

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function formatLatency(ms: number | null): string {
  if (ms === null) {
    return "—";
  }

  return ms < 1000 ? `${ms.toFixed(0)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function formatCost(micros: number): string {
  return `$${(micros / 1_000_000).toFixed(4)}`;
}

function statusVariant(
  status: EvalCaseView["status"],
): "secondary" | "destructive" | "outline" {
  if (status === "PASSED") {
    return "secondary";
  }

  if (status === "FAILED" || status === "ERROR") {
    return "destructive";
  }

  return "outline";
}

function MetricCard({
  label,
  value,
  hint,
  testId,
}: {
  label: string;
  value: string;
  hint: string;
  testId: string;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p data-testid={testId} className="text-2xl font-medium tracking-tight">
          {value}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function CaseAssertions({ evalCase }: { evalCase: EvalCaseView }) {
  if (evalCase.assertions.length === 0) {
    return <span className="text-xs text-muted-foreground">No assertions</span>;
  }

  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-xs text-muted-foreground">
        {evalCase.assertions.length} assertions
      </summary>
      <ul className="mt-2 space-y-1">
        {evalCase.assertions.map((assertion) => (
          <li
            key={assertion.key}
            className={
              assertion.passed
                ? "text-xs text-muted-foreground"
                : "text-xs text-destructive"
            }
          >
            <span className="font-mono">{assertion.key}</span>: expected{" "}
            {assertion.expected ?? "null"}, got {assertion.actual ?? "null"}
            {assertion.detail ? ` (${assertion.detail})` : ""}
          </li>
        ))}
      </ul>
    </details>
  );
}

function CaseTable({ cases }: { cases: EvalCaseView[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Cases</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Case</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Fields</TableHead>
              <TableHead>Latency</TableHead>
              <TableHead>Cost</TableHead>
              <TableHead>Failures</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cases.map((evalCase) => (
              <TableRow key={evalCase.id} data-testid="eval-case-row">
                <TableCell className="align-top whitespace-normal">
                  <p className="font-mono text-xs font-medium">
                    {evalCase.caseKey}
                  </p>
                  {evalCase.claimId !== null ? (
                    <Link
                      href={`/claims/${evalCase.claimId}`}
                      data-testid="eval-case-claim-link"
                      className="text-xs underline underline-offset-2 hover:text-muted-foreground"
                    >
                      Open claim
                    </Link>
                  ) : null}
                  <CaseAssertions evalCase={evalCase} />
                </TableCell>
                <TableCell className="align-top text-xs">
                  {evalCase.categoryLabel}
                </TableCell>
                <TableCell className="align-top">
                  <Badge
                    data-testid="eval-case-status"
                    variant={statusVariant(evalCase.status)}
                  >
                    {evalCase.statusLabel}
                  </Badge>
                </TableCell>
                <TableCell className="align-top text-xs">
                  {evalCase.terminalState ?? "—"}
                </TableCell>
                <TableCell className="align-top text-xs">
                  {evalCase.metrics === null
                    ? "—"
                    : decimalPercentFormat.format(
                        evalCase.metrics.fieldAccuracy,
                      )}
                </TableCell>
                <TableCell className="align-top text-xs">
                  {formatLatency(evalCase.latencyMs)}
                </TableCell>
                <TableCell className="align-top text-xs">
                  {formatCost(evalCase.costUsdMicros)}
                </TableCell>
                <TableCell className="align-top whitespace-normal">
                  {evalCase.failureReasons.length === 0 ? (
                    <span className="text-xs text-muted-foreground">—</span>
                  ) : (
                    <ul className="space-y-1">
                      {evalCase.failureReasons.map((reason) => (
                        <li
                          key={reason}
                          data-testid="eval-case-failure"
                          className="text-xs text-destructive"
                        >
                          {reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export function EvalDashboard({ run }: { run: EvalRunView | null }) {
  if (run === null) {
    return (
      <PagePlaceholder
        icon={FlaskConicalIcon}
        title="No eval run yet"
        description="Run pnpm eval:mock for the fixture suite, or pnpm eval for a live OpenRouter run. The suite covers clean claims, missing documents, injuries, policy mismatches, exclusions, prompt injection, unsupported types and a broken PDF."
      />
    );
  }

  const metrics = run.metrics;
  const stale = run.stale.dataset || run.stale.prompts.length > 0;
  const categoryCounts = new Map<string, { passed: number; total: number }>();

  for (const evalCase of run.cases) {
    const current = categoryCounts.get(evalCase.categoryLabel) ?? {
      passed: 0,
      total: 0,
    };

    current.total += 1;

    if (evalCase.status === "PASSED") {
      current.passed += 1;
    }

    categoryCounts.set(evalCase.categoryLabel, current);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge data-testid="eval-run-status" variant="secondary">
          {run.statusLabel}
        </Badge>
        <Badge data-testid="eval-run-mode" variant="outline">
          {run.modeLabel}
        </Badge>
        {stale ? (
          <Badge data-testid="eval-run-stale" variant="destructive">
            Stale run
          </Badge>
        ) : null}
        <span className="text-xs text-muted-foreground">
          {dateFormat.format(run.startedAt)} · {run.caseCount} cases ·{" "}
          <span className="font-mono">{run.datasetVersion}</span>
        </span>
      </div>

      {stale ? (
        <p className="text-xs text-muted-foreground">
          This run predates the current dataset or prompt versions.
          {run.stale.dataset ? " Dataset changed." : ""}
          {run.stale.prompts.length > 0
            ? ` Prompts changed: ${run.stale.prompts.join(", ")}.`
            : ""}
        </p>
      ) : null}

      {run.error !== null ? (
        <Card>
          <CardHeader>
            <CardTitle>Run failed</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-destructive">{run.error}</p>
          </CardContent>
        </Card>
      ) : null}

      {metrics === null ? (
        <Card>
          <CardContent className="py-4">
            <p className="text-sm text-muted-foreground">
              {run.status === "RUNNING"
                ? "The eval run is still in progress. Reload to refresh."
                : "Metrics are unavailable for this run."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <MetricCard
              label="Pass rate"
              value={`${metrics.passedCount}/${run.caseCount}`}
              hint={`${percentFormat.format(metrics.passRate)} of cases passed`}
              testId="eval-metric-pass-rate"
            />
            <MetricCard
              label="Field accuracy"
              value={decimalPercentFormat.format(metrics.fieldAccuracy)}
              hint={`${metrics.fieldCorrect}/${metrics.fieldScored} scored facts`}
              testId="eval-metric-field-accuracy"
            />
            <MetricCard
              label="Checklist F1"
              value={metrics.checklistF1.toFixed(2)}
              hint={`${metrics.checklistEvaluatedCases} evaluated cases`}
              testId="eval-metric-checklist-f1"
            />
            <MetricCard
              label="Escalation precision / recall"
              value={`${metrics.escalationPrecision.toFixed(2)} / ${metrics.escalationRecall.toFixed(2)}`}
              hint={`${decimalPercentFormat.format(metrics.escalationReasonAccuracy)} reason accuracy`}
              testId="eval-metric-escalation"
            />
            <MetricCard
              label="Average latency"
              value={formatLatency(metrics.avgLatencyMs)}
              hint="Wall clock per case"
              testId="eval-metric-latency"
            />
            <MetricCard
              label="Average cost"
              value={formatCost(metrics.avgCostUsdMicros)}
              hint={
                run.mode === "fixture"
                  ? "Fixture mode returns zero cost"
                  : "Live OpenRouter cost"
              }
              testId="eval-metric-cost"
            />
          </div>

          <Card size="sm">
            <CardHeader>
              <CardTitle>By category</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {[...categoryCounts.entries()].map(([label, counts]) => (
                <Badge key={label} variant="outline">
                  {label}: {counts.passed}/{counts.total}
                </Badge>
              ))}
            </CardContent>
          </Card>
        </>
      )}

      <CaseTable cases={run.cases} />

      <Card size="sm">
        <CardContent className="grid gap-2 py-3 text-xs text-muted-foreground md:grid-cols-2">
          <p>
            Dataset: <span className="font-mono">{run.datasetVersion}</span>
          </p>
          <p>
            Prompts:{" "}
            <span className="font-mono">
              {Object.entries(run.promptVersions)
                .map(([key, version]) => `${key}=${version}`)
                .join(" ")}
            </span>
          </p>
          <p>
            Models:{" "}
            <span className="font-mono">
              {Object.entries(run.models)
                .map(([key, value]) => `${key}=${value}`)
                .join(" ")}
            </span>
          </p>
          <p>
            Run: <span className="font-mono">{run.id}</span>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
