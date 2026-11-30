import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  escalationReasonLabel,
  escalationStatusLabel,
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
  escalation,
}: {
  escalation: ClaimEscalationView;
}) {
  return (
    <Card data-testid="escalation-card" className="border-destructive/40">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Escalated to the advisor</CardTitle>
        <Badge variant="destructive">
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
        </div>
        {escalation.detail !== null ? (
          <p data-testid="escalation-detail" className="text-muted-foreground">
            {escalation.detail}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Opened {createdAtFormat.format(escalation.createdAt)}. No email or
          submission was sent. The advisor decides.
        </p>
      </CardContent>
    </Card>
  );
}
