import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type OutageCandidate = {
  claimId: string;
  label: string;
  ageMinutes: number;
};

export function InsurerOutageCard({
  approvals,
}: {
  approvals: OutageCandidate[];
}) {
  return (
    <Card data-testid="demo-outage-card">
      <CardHeader>
        <CardTitle>Simulate insurer outage</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          The outage flag is durable on the submission row. Approving with the
          outage makes the mock gateway return 503 on the first attempt; the
          worker retries with the same idempotency key and writes one receipt.
        </p>

        {approvals.length === 0 ? (
          <p className="text-muted-foreground">
            No submission is waiting for approval. The outage choice appears on
            the submission card when a form is ready.
          </p>
        ) : (
          <ul className="divide-y">
            {approvals.map((approval) => (
              <li
                key={approval.claimId}
                data-testid="demo-outage-claim"
                className="space-y-2 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/claims/${approval.claimId}`}
                    className="font-medium hover:underline"
                  >
                    {approval.label}
                  </Link>
                  <Badge variant="outline">
                    {approval.ageMinutes < 1
                      ? "just now"
                      : `${Math.round(approval.ageMinutes)} min old`}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  <Link
                    href={`/claims/${approval.claimId}?outage=1#claim-submission`}
                    data-testid="demo-outage-with"
                    className="underline underline-offset-2 hover:text-muted-foreground"
                  >
                    Review with outage
                  </Link>
                  <Link
                    href={`/claims/${approval.claimId}#claim-submission`}
                    data-testid="demo-outage-without"
                    className="underline underline-offset-2 hover:text-muted-foreground"
                  >
                    Review without outage
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
