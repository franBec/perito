"use client";

import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { agentRunKindLabel, type ClaimRunView } from "@/features/claims";

import {
  CallList,
  CallTable,
  MetricStrip,
  runStatusVariant,
} from "./trace-parts";

export function TraceCard({
  claimId,
  run,
}: {
  claimId: string;
  run: ClaimRunView | null;
}) {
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
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <Badge variant={runStatusVariant(run.status)}>{run.status}</Badge>
          <Link
            href={`/claims/${claimId}/runs/${run.id}`}
            data-testid="claim-trace-open"
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Open trace
          </Link>
          <a
            href={`/api/claims/${claimId}/runs/${run.id}/trace`}
            data-testid="claim-trace-download"
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Download JSON
          </a>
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
