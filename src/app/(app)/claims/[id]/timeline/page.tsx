import Link from "next/link";
import { notFound } from "next/navigation";

import { AutoRefresh } from "@/components/auto-refresh";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  claimStateWaitingForWorker,
  getClaimTimeline,
  type ClaimTimelineView,
} from "@/features/claims";
import { runQuery } from "@/lib/query";

import { AuditBadge } from "../audit-badge";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Lisbon",
  dateStyle: "medium",
  timeStyle: "medium",
});

function toneVariant(
  tone: ClaimTimelineView["events"][number]["tone"],
): "secondary" | "outline" | "destructive" {
  if (tone === "danger") {
    return "destructive";
  }

  if (tone === "success") {
    return "secondary";
  }

  return "outline";
}

export default async function ClaimTimelinePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const parsed = Number.parseInt(query.before ?? "", 10);
  const beforeSeq = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  const timeline = await runQuery(getClaimTimeline({ claimId: id, beforeSeq }));

  if (!timeline) {
    notFound();
  }

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <AutoRefresh active={claimStateWaitingForWorker(timeline.claim.state)} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href={`/claims/${timeline.claim.id}`}
            className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Back to claim
          </Link>
          <h2 className="mt-2 font-heading text-2xl font-medium tracking-tight">
            Case timeline
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {timeline.claim.clientName ?? "Unmatched claim"} ·{" "}
            <span className="font-mono text-xs">{timeline.claim.id}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{timeline.claim.stateLabel}</Badge>
          <AuditBadge claimId={timeline.claim.id} audit={timeline.audit} />
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <CardTitle>Events</CardTitle>
          <span className="text-xs text-muted-foreground">
            {timeline.total} {timeline.total === 1 ? "event" : "events"}
          </span>
        </CardHeader>
        <CardContent>
          {timeline.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No events yet. The worker writes the first event after intake.
            </p>
          ) : (
            <ol data-testid="timeline-list" className="divide-y">
              {timeline.events.map((event) => (
                <li
                  key={event.id}
                  data-testid="timeline-event"
                  className="flex gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <Badge
                    variant={toneVariant(event.tone)}
                    className="mt-0.5 h-fit shrink-0 text-[10px] uppercase tracking-wide"
                  >
                    {event.seq}
                  </Badge>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-medium">{event.label}</p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {timeFormat.format(event.createdAt)}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {event.actorLabel}
                      {event.detail ? ` · ${event.detail}` : ""}
                    </p>
                    {event.runId ? (
                      <Link
                        href={`/claims/${timeline.claim.id}/runs/${event.runId}`}
                        data-testid="timeline-run-link"
                        className="inline-block text-xs underline underline-offset-2 hover:text-muted-foreground"
                      >
                        Open trace
                      </Link>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          )}

          {timeline.nextBeforeSeq !== null ? (
            <div className="mt-4 border-t pt-4">
              <Link
                href={`/claims/${timeline.claim.id}/timeline?before=${timeline.nextBeforeSeq}`}
                className="text-sm underline underline-offset-2 hover:text-muted-foreground"
              >
                Older events
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
