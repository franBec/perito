import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ageLabel,
  escalationReasonLabel,
  escalationResolutionActionLabel,
  escalationStatusLabel,
  handoverRecommendedAction,
  handoverSlaHours,
  minutesSince,
  slaStateFor,
  type ClaimEscalationView,
} from "@/features/claims";

const createdAtFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

export function EscalationCard({
  claimId,
  escalation,
}: {
  claimId: string;
  escalation: ClaimEscalationView;
}) {
  const slaHours = handoverSlaHours(escalation.reason);
  const ageMinutes = minutesSince(escalation.createdAt, new Date());
  const slaState = slaStateFor(ageMinutes, slaHours);
  const isOpen = escalation.status === "OPEN";

  return (
    <Card
      id="escalation"
      data-testid="escalation-card"
      className="scroll-mt-24 border-destructive/40"
    >
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Escalated to the advisor</CardTitle>
        <Badge variant={isOpen ? "destructive" : "outline"}>
          {escalationStatusLabel(escalation.status)}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="escalation-reason" className="font-medium">
            {escalationReasonLabel(escalation.reason)}
          </span>
          <code
            data-testid="escalation-code"
            className="rounded bg-muted px-1.5 py-0.5 text-xs"
          >
            {escalation.reason}
          </code>
          <Badge variant="outline" data-testid="escalation-age">
            {ageLabel(ageMinutes)} old · SLA {slaHours}h
            {slaState === "BREACHED" ? " · over SLA" : ""}
          </Badge>
        </div>

        {escalation.detail !== null ? (
          <p data-testid="escalation-detail" className="text-muted-foreground">
            {escalation.detail}
          </p>
        ) : null}

        <div data-testid="escalation-recommended" className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Recommended next step
          </p>
          <p>{handoverRecommendedAction(escalation.reason)}</p>
        </div>

        {escalation.assignedTo !== null ? (
          <p className="text-xs text-muted-foreground">
            Assigned to {escalation.assignedTo}
          </p>
        ) : null}

        <div
          data-testid="escalation-evidence"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-xs"
        >
          <span className="text-muted-foreground">Evidence:</span>
          <Link
            href={`/claims/${claimId}#claim-facts`}
            className="underline underline-offset-2 hover:text-muted-foreground"
          >
            Facts
          </Link>
          <Link
            href={`/claims/${claimId}#policy`}
            className="underline underline-offset-2 hover:text-muted-foreground"
          >
            Policy
          </Link>
          <Link
            href={`/claims/${claimId}/timeline`}
            className="underline underline-offset-2 hover:text-muted-foreground"
          >
            Timeline
          </Link>
          {escalation.runId !== null ? (
            <Link
              href={`/claims/${claimId}/runs/${escalation.runId}`}
              className="underline underline-offset-2 hover:text-muted-foreground"
            >
              Trace
            </Link>
          ) : null}
        </div>

        {isOpen ? (
          <div className="border-t pt-3">
            <p className="text-xs text-muted-foreground">
              Opened {createdAtFormat.format(escalation.createdAt)}. No email or
              submission was sent. The advisor decides.
            </p>
            <Link
              href="/handover"
              data-testid="escalation-handover-link"
              className="mt-2 inline-block text-sm underline underline-offset-2 hover:text-muted-foreground"
            >
              Resolve in handover
            </Link>
          </div>
        ) : (
          <div
            data-testid="escalation-resolution"
            className="space-y-1 border-t pt-3 text-xs text-muted-foreground"
          >
            <p className="text-sm text-foreground">
              {escalation.resolution === null
                ? "Resolved"
                : escalationResolutionActionLabel(escalation.resolution)}
            </p>
            {escalation.resolutionNote !== null ? (
              <p>{escalation.resolutionNote}</p>
            ) : null}
            <p>
              {escalation.resolvedBy === null
                ? "Resolved by an advisor"
                : `Resolved by ${escalation.resolvedBy}`}
              {escalation.resolvedAt === null
                ? ""
                : ` · ${createdAtFormat.format(escalation.resolvedAt)}`}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
