import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ageLabel,
  listPendingApprovals,
  type ApprovalQueueItemView,
  type SlaState,
} from "@/features/claims";
import { runQuery } from "@/lib/query";

import { ApprovalDecision } from "./approval-decision";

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

function ApprovalItem({ item }: { item: ApprovalQueueItemView }) {
  return (
    <li
      data-testid="approval-item"
      data-approval-type={item.type}
      data-claim-id={item.claimId}
      className="space-y-3 py-4 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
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
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" data-testid="approval-type">
              {item.typeLabel}
            </Badge>
            <Badge
              data-testid="approval-sla"
              variant={slaVariant(item.slaState)}
            >
              {slaLabel(item.slaState)}
            </Badge>
            {item.stale ? (
              <Badge variant="destructive" data-testid="approval-stale">
                Claim moved
              </Badge>
            ) : null}
          </div>
        </div>
        <span
          data-testid="approval-age"
          className="text-xs text-muted-foreground"
          title={createdAtFormat.format(item.createdAt)}
        >
          {ageLabel(item.ageMinutes)} old · SLA {item.slaHours}h
        </span>
      </div>

      {item.email !== null ? (
        <div className="space-y-1 text-sm">
          <p data-testid="approval-subject" className="font-medium">
            {item.email.subject}
          </p>
          <p className="text-muted-foreground">To: {item.email.to}</p>
          <p
            data-testid="approval-body-preview"
            className="line-clamp-3 whitespace-pre-line text-muted-foreground"
          >
            {item.email.body}
          </p>
          <Link
            href={`/claims/${item.claimId}#client-email`}
            className="text-xs underline underline-offset-2 hover:text-muted-foreground"
          >
            Edit the draft on the claim
          </Link>
        </div>
      ) : null}

      {item.submission !== null ? (
        <div className="space-y-1 text-sm">
          <p data-testid="approval-form" className="font-medium">
            {item.submission.filename ?? "Claim form"}
          </p>
          <p className="text-xs text-muted-foreground">
            Pinned SHA-256 {item.submission.sha256Short} ·{" "}
            {item.submission.fieldCount} fields ·{" "}
            {item.submission.templateVersion}
          </p>
          <Link
            href={`/claims/${item.claimId}#claim-submission`}
            className="text-xs underline underline-offset-2 hover:text-muted-foreground"
          >
            Review the form on the claim
          </Link>
        </div>
      ) : null}

      <ApprovalDecision item={item} />
    </li>
  );
}

function QueueSection({
  title,
  items,
  emptyCopy,
}: {
  title: string;
  items: ApprovalQueueItemView[];
  emptyCopy: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyCopy}</p>
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <ApprovalItem key={item.approvalId} item={item} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default async function ApprovalsPage() {
  const queue = await runQuery(listPendingApprovals());
  const emails = queue.pending.filter((item) => item.type === "EMAIL_SEND");
  const submissions = queue.pending.filter(
    (item) => item.type === "CLAIM_SUBMIT",
  );

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-medium tracking-tight">
            Approvals
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Human gates for client emails and claim submissions. Nothing is sent
            without a decision here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" data-testid="approval-count">
            {queue.counts.pending} waiting
          </Badge>
          <Badge variant="destructive" data-testid="approval-breached-count">
            {queue.counts.breached} over SLA
          </Badge>
        </div>
      </div>

      {queue.pending.length === 0 ? (
        <Card>
          <CardContent>
            <div
              data-testid="approval-empty"
              className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 text-center"
            >
              <p className="font-medium">Nothing waiting</p>
              <p className="max-w-md text-sm text-muted-foreground">
                When the agent needs a decision, it stops here with the reason,
                the evidence and a proposed next action.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <QueueSection
            title="Client emails"
            items={emails}
            emptyCopy="No client email is waiting for a decision."
          />
          <QueueSection
            title="Submission approvals"
            items={submissions}
            emptyCopy="No submission is waiting for a decision."
          />
        </div>
      )}
    </div>
  );
}
