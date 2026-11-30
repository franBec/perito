import Link from "next/link";
import { notFound } from "next/navigation";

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
import {
  agentRunKindLabel,
  getClaimRunDetail,
  type ClaimRunStepView,
} from "@/features/claims";
import { runQuery } from "@/lib/query";

import {
  CallList,
  CallTable,
  MetricStrip,
  formatLatency,
  formatTimestamp,
  runStatusVariant,
} from "../../trace-parts";

function stepVariant(
  status: ClaimRunStepView["status"],
): "secondary" | "destructive" {
  return status === "FAILED" ? "destructive" : "secondary";
}

function StepJson({
  label,
  value,
}: {
  label: string;
  value: Record<string, unknown> | null;
}) {
  if (value === null) {
    return null;
  }

  return (
    <details className="rounded-md border p-2">
      <summary className="cursor-pointer text-xs text-muted-foreground">
        {label}
      </summary>
      <pre className="mt-2 overflow-x-auto text-xs">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

export default async function ClaimRunTracePage({
  params,
}: {
  params: Promise<{ id: string; runId: string }>;
}) {
  const { id, runId } = await params;
  const detail = await runQuery(getClaimRunDetail({ claimId: id, runId }));

  if (!detail) {
    notFound();
  }

  const { run } = detail;

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href={`/claims/${detail.claim.id}`}
            className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Back to claim
          </Link>
          <h2 className="mt-2 font-heading text-2xl font-medium tracking-tight">
            {agentRunKindLabel(run.kind)} trace
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {detail.claim.clientName ?? "Unmatched claim"} ·{" "}
            <span className="font-mono text-xs">{run.id}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            data-testid="trace-run-status"
            variant={runStatusVariant(run.status)}
          >
            {run.status}
          </Badge>
          <a
            href={`/api/claims/${detail.claim.id}/runs/${run.id}/trace`}
            data-testid="trace-download"
            className="text-sm underline underline-offset-2 hover:text-muted-foreground"
          >
            Download JSON
          </a>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle data-testid="trace-run-kind">
              {agentRunKindLabel(run.kind)}
            </CardTitle>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {run.model} · {run.promptVersion}
            </p>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <p>Started {formatTimestamp(run.startedAt)}</p>
            <p>Finished {formatTimestamp(run.finishedAt)}</p>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <MetricStrip run={run} />
          {run.error ? (
            <p className="text-sm text-destructive">{run.error}</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Steps</CardTitle>
        </CardHeader>
        <CardContent>
          {detail.steps.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No steps recorded for this run.
            </p>
          ) : (
            <ul className="space-y-3">
              {detail.steps.map((step) => (
                <li
                  key={step.id}
                  data-testid="trace-step"
                  className="space-y-2 rounded-md border p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">{step.name}</p>
                    <div className="flex items-center gap-2">
                      <Badge variant={stepVariant(step.status)}>
                        {step.status}
                      </Badge>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {formatLatency(step.latencyMs)}
                      </span>
                    </div>
                  </div>
                  {step.error ? (
                    <p className="text-xs text-destructive">{step.error}</p>
                  ) : null}
                  <div className="grid gap-2 lg:grid-cols-2">
                    <StepJson label="Input" value={step.input} />
                    <StepJson label="Output" value={step.output} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Model calls</CardTitle>
        </CardHeader>
        <CardContent>
          {run.calls.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No model calls recorded.
            </p>
          ) : (
            <>
              <div className="hidden lg:block">
                <CallTable run={run} />
              </div>
              <div className="lg:hidden">
                <CallList run={run} />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Run metadata</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs font-normal text-muted-foreground">
                  Field
                </TableHead>
                <TableHead className="text-xs font-normal text-muted-foreground">
                  Value
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                ["Kind", run.kind],
                ["Model", run.model],
                ["Prompt", run.promptVersion],
                ["Input tokens", String(run.inputTokens)],
                ["Output tokens", String(run.outputTokens)],
                ["Latency", formatLatency(run.latencyMs)],
                [
                  "Cost",
                  run.costUsdMicros === null
                    ? "—"
                    : `${run.costUsdMicros} USD micros`,
                ],
              ].map(([label, value]) => (
                <TableRow key={label}>
                  <TableCell className="py-2 text-xs text-muted-foreground">
                    {label}
                  </TableCell>
                  <TableCell className="py-2 text-xs">{value}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
