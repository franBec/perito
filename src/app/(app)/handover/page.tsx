import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ageLabel,
  escalationResolutionActionLabel,
  listHandover,
  type HandoverCaseView,
  type HandoverResolvedCaseView,
  type SlaState,
} from "@/features/claims";
import { runQuery } from "@/lib/query";
import { requireSession } from "@/lib/session";

import { HandoverActions } from "./handover-actions";

const createdAtFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

function slaVariant(state: SlaState): "secondary" | "destructive" | "outline" {
  if (state === "BREACHED") {
    return "destructive";
  }

  if (state === "DUE_SOON") {
    return "outline";
  }

  return "secondary";
}

function slaLabel(state: SlaState): string {
  if (state === "BREACHED") {
    return "Over SLA";
  }

  if (state === "DUE_SOON") {
    return "Due soon";
  }

  return "On time";
}

function EvidenceLinks({ item }: { item: HandoverCaseView }) {
  return (
    <div
      data-testid="handover-evidence"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
    >
      <span className="text-muted-foreground">Evidence:</span>
      {item.evidence.map((entry) =>
        entry.href === null ? (
          <span
            key={`${entry.kind}-${entry.label}`}
            className="text-muted-foreground"
          >
            {entry.label}
          </span>
        ) : (
          <Link
            key={`${entry.kind}-${entry.label}`}
            href={entry.href}
            className="underline underline-offset-2 hover:text-muted-foreground"
          >
            {entry.label}
          </Link>
        ),
      )}
    </div>
  );
}

function OpenCase({
  item,
  currentUserEmail,
  policies,
}: {
  item: HandoverCaseView;
  currentUserEmail: string;
  policies: Array<{ id: string; label: string }>;
}) {
  return (
    <li
      data-testid="handover-case"
      data-reason={item.reason}
      data-claim-id={item.claimId}
      className="space-y-3 py-4 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="handover-reason" className="text-sm font-medium">
              {item.reasonLabel}
            </span>
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
              {item.reason}
            </code>
            <Badge
              data-testid="handover-sla"
              variant={slaVariant(item.slaState)}
            >
              {slaLabel(item.slaState)}
            </Badge>
          </div>
          <p className="text-sm">
            <Link
              href={`/claims/${item.claimId}`}
              className="font-medium hover:underline"
            >
              {item.claimSummary ?? "Untitled claim"}
            </Link>
            <span className="text-muted-foreground">
              {item.clientName === null ? "" : ` · ${item.clientName}`}
              {item.policyNumber === null ? "" : ` · ${item.policyNumber}`}
              {` · ${item.claimStateLabel}`}
            </span>
          </p>
        </div>
        <span
          data-testid="handover-age"
          className="text-xs text-muted-foreground"
          title={createdAtFormat.format(item.createdAt)}
        >
          {ageLabel(item.ageMinutes)} old · SLA {item.slaHours}h
        </span>
      </div>

      {item.detail !== null ? (
        <p
          data-testid="handover-detail"
          className="text-sm text-muted-foreground"
        >
          {item.detail}
        </p>
      ) : null}

      <p data-testid="handover-recommended" className="text-sm">
        <span className="text-muted-foreground">Next step: </span>
        {item.recommendedAction}
      </p>

      <EvidenceLinks item={item} />

      <HandoverActions
        claimId={item.claimId}
        escalationId={item.escalationId}
        allowedActions={item.allowedActions.map((value) => ({
          value,
          label: escalationResolutionActionLabel(value),
        }))}
        policyOptions={policies}
        assignedTo={item.assignedTo}
        currentUserEmail={currentUserEmail}
      />
    </li>
  );
}

function ResolvedCase({ item }: { item: HandoverResolvedCaseView }) {
  return (
    <li
      data-testid="handover-resolved-row"
      data-reason={item.reason}
      className="space-y-1 py-3 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{item.reasonLabel}</span>
          <Badge variant="outline">
            {item.resolution === null
              ? "Resolved"
              : escalationResolutionActionLabel(item.resolution)}
          </Badge>
        </div>
        <span className="text-xs text-muted-foreground">
          {item.resolvedAt === null
            ? ""
            : createdAtFormat.format(item.resolvedAt)}
        </span>
      </div>
      <p className="text-sm">
        <Link
          href={`/claims/${item.claimId}`}
          className="font-medium hover:underline"
        >
          {item.claimSummary ?? "Untitled claim"}
        </Link>
        <span className="text-muted-foreground">
          {item.clientName === null ? "" : ` · ${item.clientName}`}
        </span>
      </p>
      {item.resolutionNote !== null ? (
        <p className="text-sm text-muted-foreground">{item.resolutionNote}</p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {item.resolvedBy === null
          ? "Resolved"
          : `Resolved by ${item.resolvedBy}`}
      </p>
    </li>
  );
}

export default async function HandoverPage() {
  const session = await requireSession();
  const queue = await runQuery(listHandover(session.user.email));

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-medium tracking-tight">
            Handover
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Cases Perito stopped. Read the evidence, decide, and resume.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" data-testid="handover-open-count">
            {queue.counts.open} open
          </Badge>
          <Badge variant="destructive" data-testid="handover-breached-count">
            {queue.counts.breached} over SLA
          </Badge>
          <Badge variant="outline" data-testid="handover-mine-count">
            {queue.counts.assignedToMe} assigned to you
          </Badge>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Waiting for a person</CardTitle>
        </CardHeader>
        <CardContent>
          {queue.open.length === 0 ? (
            <div
              data-testid="handover-empty"
              className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center"
            >
              <p className="font-medium">Nothing waiting</p>
              <p className="max-w-md text-sm text-muted-foreground">
                When the agent finds something a person must decide, the case
                stops here with the reason, the evidence and a recommended next
                step.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {queue.open.map((item) => (
                <OpenCase
                  key={item.escalationId}
                  item={item}
                  currentUserEmail={session.user.email}
                  policies={queue.policies}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {queue.resolved.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Recently resolved</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {queue.resolved.map((item) => (
                <ResolvedCase key={item.escalationId} item={item} />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
