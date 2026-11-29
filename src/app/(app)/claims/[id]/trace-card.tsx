"use client";

import { useState } from "react";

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
import { agentRunKindLabel, type ClaimRunView } from "@/features/claims";

const usdFormat = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 6,
  maximumFractionDigits: 6,
});

const integerFormat = new Intl.NumberFormat("en-GB");

function formatUsdMicros(micros: number | null): string {
  return micros === null ? "—" : usdFormat.format(micros / 1_000_000);
}

function formatLatency(ms: number): string {
  return `${integerFormat.format(ms)} ms`;
}

function runStatusVariant(
  status: ClaimRunView["status"],
): "secondary" | "destructive" | "outline" {
  if (status === "FAILED") {
    return "destructive";
  }

  if (status === "COMPLETED") {
    return "secondary";
  }

  return "outline";
}

function callStatusVariant(
  status: ClaimRunView["calls"][number]["status"],
): "secondary" | "destructive" {
  return status === "FAILED" ? "destructive" : "secondary";
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-medium tabular-nums">{value}</p>
    </div>
  );
}

function MetricStrip({ run }: { run: ClaimRunView }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md bg-border sm:grid-cols-4">
      <Metric
        label="Tokens"
        value={integerFormat.format(run.inputTokens + run.outputTokens)}
      />
      <Metric label="Cost" value={formatUsdMicros(run.costUsdMicros)} />
      <Metric label="Latency" value={formatLatency(run.latencyMs)} />
      <Metric label="Calls" value={integerFormat.format(run.calls.length)} />
    </div>
  );
}

function CallTable({ run }: { run: ClaimRunView }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-[64px] text-xs font-normal text-muted-foreground">
            Attempt
          </TableHead>
          <TableHead className="text-xs font-normal text-muted-foreground">
            Model
          </TableHead>
          <TableHead className="w-[110px] text-xs font-normal text-muted-foreground">
            Status
          </TableHead>
          <TableHead className="w-[120px] text-right text-xs font-normal text-muted-foreground">
            Tokens in / out
          </TableHead>
          <TableHead className="w-[96px] text-right text-xs font-normal text-muted-foreground">
            Cost
          </TableHead>
          <TableHead className="w-[100px] text-right text-xs font-normal text-muted-foreground">
            Latency
          </TableHead>
          <TableHead className="text-xs font-normal text-muted-foreground">
            Error
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {run.calls.map((call) => (
          <TableRow key={call.id}>
            <TableCell className="py-2 text-sm tabular-nums">
              {call.attempt}
            </TableCell>
            <TableCell className="max-w-[16rem] py-2">
              <span
                className="block truncate text-xs"
                title={call.model}
              >
                {call.model}
              </span>
            </TableCell>
            <TableCell className="py-2">
              <Badge variant={callStatusVariant(call.status)}>
                {call.status}
              </Badge>
            </TableCell>
            <TableCell className="py-2 text-right text-xs tabular-nums">
              {integerFormat.format(call.inputTokens)} /{" "}
              {integerFormat.format(call.outputTokens)}
            </TableCell>
            <TableCell className="py-2 text-right text-xs tabular-nums">
              {formatUsdMicros(call.costUsdMicros)}
            </TableCell>
            <TableCell className="py-2 text-right text-xs tabular-nums">
              {formatLatency(call.latencyMs)}
            </TableCell>
            <TableCell className="max-w-[14rem] whitespace-normal py-2 text-xs">
              {call.error ? (
                <span className="text-destructive">{call.error}</span>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function CallList({ run }: { run: ClaimRunView }) {
  return (
    <ul className="divide-y">
      {run.calls.map((call) => (
        <li
          key={call.id}
          className="space-y-1 py-3 first:pt-0 last:pb-0"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">
              Attempt {call.attempt}
            </span>
            <Badge variant={callStatusVariant(call.status)}>
              {call.status}
            </Badge>
          </div>
          <p
            className="truncate text-xs text-muted-foreground"
            title={call.model}
          >
            {call.model}
          </p>
          <p className="text-xs tabular-nums text-muted-foreground">
            {integerFormat.format(call.inputTokens)} in ·{" "}
            {integerFormat.format(call.outputTokens)} out ·{" "}
            {formatUsdMicros(call.costUsdMicros)} ·{" "}
            {formatLatency(call.latencyMs)}
          </p>
          {call.error ? (
            <p className="text-xs text-destructive">{call.error}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function TraceCard({ run }: { run: ClaimRunView | null }) {
  const [open, setOpen] = useState(
    run !== null && run.status !== "COMPLETED",
  );

  if (run === null) {
    return (
      <Card data-testid="claim-trace">
        <CardHeader>
          <CardTitle>Trace</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No model calls yet. The worker writes a trace after the PDF pages
            are ready.
          </p>
        </CardContent>
      </Card>
    );
  }

  const hasCalls = run.calls.length > 0;

  return (
    <Card data-testid="claim-trace">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>Trace</CardTitle>
          <p
            className="mt-1 truncate text-xs text-muted-foreground"
            title={`${agentRunKindLabel(run.kind)} · ${run.model} · ${run.promptVersion}`}
          >
            {agentRunKindLabel(run.kind)} · {run.model} · {run.promptVersion}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant={runStatusVariant(run.status)}>
            {run.status}
          </Badge>
          {hasCalls ? (
            <button
              type="button"
              onClick={() => setOpen((current) => !current)}
              className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              {open ? "Hide calls" : "Show calls"}
            </button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <MetricStrip run={run} />
        {run.error ? (
          <p className="text-sm text-destructive">{run.error}</p>
        ) : null}
        {open ? (
          hasCalls ? (
            <>
              <div className="hidden lg:block">
                <CallTable run={run} />
              </div>
              <div className="lg:hidden">
                <CallList run={run} />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No model calls recorded.
            </p>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}
