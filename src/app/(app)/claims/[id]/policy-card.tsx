import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  coverageTopicLabel,
  policyMatchDetailLabel,
  policyMatchMethodLabel,
  type ClaimDetailPolicy,
  type ClaimPolicyClausesView,
  type ClaimPolicyMatchView,
} from "@/features/claims";

const euro = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "EUR",
});

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatFranquia(cents: number): string {
  return euro.format(cents / 100);
}

function formatDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);

  return Number.isNaN(parsed.getTime()) ? iso : dateFormat.format(parsed);
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function ClauseItem({
  claimId,
  clause,
}: {
  claimId: string;
  clause: ClaimPolicyClausesView["items"][number];
}) {
  const href = `/claims/${claimId}/documents/${clause.documentId}?page=${clause.pageNumber}`;

  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">
            Cláusula {clause.clauseRef}
          </span>
          <span className="text-sm font-medium">{clause.title}</span>
          {clause.title === coverageTopicLabel(clause.coverageTopic) ? null : (
            <Badge variant="outline">
              {coverageTopicLabel(clause.coverageTopic)}
            </Badge>
          )}
        </div>
        <a
          href={href}
          className="text-xs underline underline-offset-2 hover:text-muted-foreground"
          title={`${clause.documentFilename} · page ${clause.pageNumber}`}
        >
          {clause.documentFilename} · p{clause.pageNumber}
        </a>
      </div>
      <blockquote className="border-l-2 pl-3 text-xs leading-5 text-muted-foreground">
        {clause.quote}
      </blockquote>
    </li>
  );
}

function ClauseSection({
  claimId,
  clauses,
}: {
  claimId: string;
  clauses: ClaimPolicyClausesView;
}) {
  if (clauses.status === "NONE") {
    return null;
  }

  if (clauses.status === "READY") {
    return (
      <section
        data-testid="policy-clauses"
        className="mt-4 border-t pt-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Coverage clauses</h3>
          <span className="text-xs text-muted-foreground">
            {clauses.items.length === 1
              ? "1 clause"
              : `${clauses.items.length} clauses`}
          </span>
        </div>
        <ul className="mt-2 divide-y">
          {clauses.items.map((clause) => (
            <ClauseItem
              key={clause.id}
              claimId={claimId}
              clause={clause}
            />
          ))}
        </ul>
      </section>
    );
  }

  let message: string;

  if (clauses.status === "FAILED") {
    message = `Clause extraction failed: ${clauses.error ?? "Unknown clause extraction error."}`;
  } else if (clauses.skippedReason === "NO_POLICY_DOCUMENT") {
    message =
      "No policy PDF in the packet. Add one to get clause citations.";
  } else if (clauses.skippedReason === "NO_POLICY_TEXT") {
    message =
      "The policy PDF has no text layer, so no clause citations were extracted.";
  } else if (!clauses.hasPolicyDocument) {
    message =
      "No policy PDF in the packet. Add one to get clause citations.";
  } else {
    message = "Coverage clauses are being extracted.";
  }

  return (
    <section data-testid="policy-clauses" className="mt-4 border-t pt-4">
      <h3 className="text-sm font-medium">Coverage clauses</h3>
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
    </section>
  );
}

function UnmatchedPolicy({ match }: { match: ClaimPolicyMatchView }) {
  if (match.status !== "UNMATCHED") {
    return <p className="text-muted-foreground">Policy not matched yet.</p>;
  }

  return (
    <div className="space-y-2">
      <p className="font-medium">No policy matched — {match.reason}</p>
      {match.detail !== null ? (
        <p className="text-muted-foreground">
          {policyMatchDetailLabel(match.detail)}
        </p>
      ) : null}
      {match.policyNumber !== null ? (
        <p className="text-muted-foreground">
          Extracted policy number:{" "}
          <span className="font-mono text-xs">{match.policyNumber}</span>
        </p>
      ) : null}
      <p className="text-muted-foreground">The claim needs human review.</p>
    </div>
  );
}

export function PolicyCard({
  claimId,
  policy,
  match,
  clauses,
}: {
  claimId: string;
  policy: ClaimDetailPolicy | null;
  match: ClaimPolicyMatchView;
  clauses: ClaimPolicyClausesView;
}) {
  return (
    <Card data-testid="policy-card">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Policy</CardTitle>
        {policy !== null ? (
          <Badge variant="secondary">Matched</Badge>
        ) : match.status === "UNMATCHED" ? (
          <Badge variant="destructive">Unmatched</Badge>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {policy !== null ? (
          <>
            <DetailRow label="Insurer" value={policy.insurer} />
            <DetailRow label="Policy number" value={policy.policyNumber} />
            <DetailRow label="Plate" value={policy.plate} />
            <DetailRow
              label="Franquia"
              value={formatFranquia(policy.franquiaCents)}
            />
            <DetailRow
              label="Period"
              value={`${formatDate(policy.startsOn)} – ${formatDate(policy.endsOn)}`}
            />
            {policy.matchedBy !== null ? (
              <DetailRow
                label="Matched by"
                value={policyMatchMethodLabel(policy.matchedBy)}
              />
            ) : null}
            <ClauseSection claimId={claimId} clauses={clauses} />
          </>
        ) : (
          <UnmatchedPolicy match={match} />
        )}
      </CardContent>
    </Card>
  );
}
