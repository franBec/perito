import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ClaimRunView } from "@/features/claims";

const usdFormat = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 6,
  maximumFractionDigits: 6,
});

const integerFormat = new Intl.NumberFormat("en-GB");

export function formatUsdMicros(micros: number | null): string {
  return micros === null ? "—" : usdFormat.format(micros / 1_000_000);
}

export function formatLatency(ms: number): string {
  return `${integerFormat.format(ms)} ms`;
}

export function formatTokens(value: number): string {
  return integerFormat.format(value);
}

export function formatTimestamp(value: Date | null): string {
  if (value === null) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Lisbon",
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(value);
}

export function runStatusVariant(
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

export function callStatusVariant(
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

export function MetricStrip({ run }: { run: ClaimRunView }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md bg-border sm:grid-cols-4">
      <Metric
        label="Tokens"
        value={formatTokens(run.inputTokens + run.outputTokens)}
      />
      <Metric label="Cost" value={formatUsdMicros(run.costUsdMicros)} />
      <Metric label="Latency" value={formatLatency(run.latencyMs)} />
      <Metric label="Calls" value={formatTokens(run.calls.length)} />
    </div>
  );
}

export function CallTable({ run }: { run: ClaimRunView }) {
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
          <TableRow key={call.id} data-testid="trace-call">
            <TableCell className="py-2 text-sm tabular-nums">
              {call.attempt}
            </TableCell>
            <TableCell className="max-w-[16rem] py-2">
              <span className="block truncate text-xs" title={call.model}>
                {call.model}
              </span>
            </TableCell>
            <TableCell className="py-2">
              <Badge variant={callStatusVariant(call.status)}>
                {call.status}
              </Badge>
            </TableCell>
            <TableCell className="py-2 text-right text-xs tabular-nums">
              {formatTokens(call.inputTokens)} /{" "}
              {formatTokens(call.outputTokens)}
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

export function CallList({ run }: { run: ClaimRunView }) {
  return (
    <ul className="divide-y">
      {run.calls.map((call) => (
        <li
          key={call.id}
          data-testid="trace-call"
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
            {formatTokens(call.inputTokens)} in ·{" "}
            {formatTokens(call.outputTokens)} out ·{" "}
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
