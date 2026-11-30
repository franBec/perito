import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  coverageClauseRoleLabel,
  coverageVerdictLabel,
  type ClaimCoverageView,
  type ClaimDetailPolicy,
  type ClaimState,
} from "@/features/claims";

const euro = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "EUR",
});

function statusLabel(coverage: ClaimCoverageView): string {
  if (coverage.status === "NONE") {
    return "Not started";
  }

  if (coverage.status === "PENDING") {
    return "Pending";
  }

  if (coverage.status === "ESCALATED") {
    return "Escalated";
  }

  if (coverage.status === "FAILED") {
    return "Failed";
  }

  if (coverage.status === "OVERRIDDEN") {
    return "Advisor decision";
  }

  return coverageVerdictLabel(coverage.status);
}

function statusVariant(
  status: ClaimCoverageView["status"],
): "secondary" | "destructive" | "outline" {
  if (status === "COVERED") {
    return "secondary";
  }

  if (status === "NOT_COVERED" || status === "FAILED") {
    return "destructive";
  }

  return "outline";
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function CitationItem({
  claimId,
  citation,
}: {
  claimId: string;
  citation: ClaimCoverageView["citations"][number];
}) {
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">
            Cláusula {citation.clauseRef}
          </span>
          <span className="text-sm font-medium">{citation.title}</span>
          <Badge variant="outline">
            {coverageClauseRoleLabel(citation.role)}
          </Badge>
        </div>
        <Link
          href={`/claims/${claimId}/documents/${citation.documentId}?page=${citation.pageNumber}`}
          className="text-xs underline underline-offset-2 hover:text-muted-foreground"
          title={`${citation.documentFilename} · page ${citation.pageNumber}`}
        >
          {citation.documentFilename} · p{citation.pageNumber}
        </Link>
      </div>
      <blockquote className="border-l-2 pl-3 text-xs leading-5 text-muted-foreground">
        {citation.quote}
      </blockquote>
    </li>
  );
}

function emptyMessage(state: ClaimState): string {
  if (state === "NEEDS_HUMAN") {
    return "The claim needs human review before the coverage pre-check.";
  }

  return "The coverage pre-check runs after the document checklist is complete.";
}

export function CoverageCard({
  claimId,
  state,
  policy,
  coverage,
}: {
  claimId: string;
  state: ClaimState;
  policy: ClaimDetailPolicy | null;
  coverage: ClaimCoverageView;
}) {
  return (
    <Card data-testid="coverage-card">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Coverage pre-check</CardTitle>
        <Badge
          data-testid="coverage-status"
          variant={statusVariant(coverage.status)}
        >
          {statusLabel(coverage)}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p
          data-testid="coverage-advisor-label"
          className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
        >
          Pre-check for advisor review. Perito does not give final advice; the
          advisor decides.
        </p>

        {coverage.status === "NONE" ? (
          <p className="text-muted-foreground">{emptyMessage(state)}</p>
        ) : null}

        {coverage.status === "PENDING" ? (
          <p className="text-muted-foreground">
            The coverage pre-check is running. It cites the policy clauses
            before it answers.
          </p>
        ) : null}

        {coverage.status === "FAILED" ? (
          <p className="text-destructive">
            The coverage pre-check failed:{" "}
            {coverage.error ?? "Unknown coverage pre-check error."}
          </p>
        ) : null}

        {coverage.status === "ESCALATED" ? (
          <p className="text-muted-foreground">
            The coverage pre-check stopped before an answer. The advisor
            decides.
          </p>
        ) : null}

        {coverage.status === "OVERRIDDEN" ? (
          <p data-testid="coverage-override" className="text-muted-foreground">
            Perito did not confirm coverage. An advisor recorded a decision and
            continued. This is not a coverage opinion from Perito.
          </p>
        ) : null}

        {coverage.summary !== null ? (
          <p data-testid="coverage-summary">{coverage.summary}</p>
        ) : null}

        {policy !== null || coverage.notificationDeadline !== null ? (
          <div className="space-y-2 border-t pt-3">
            {policy !== null ? (
              <div data-testid="coverage-franquia">
                <DetailRow
                  label="Franquia (from the policy record)"
                  value={euro.format(policy.franquiaCents / 100)}
                />
              </div>
            ) : null}
            {coverage.franchiseCitation !== null ? (
              <Link
                href={`/claims/${claimId}/documents/${coverage.franchiseCitation.documentId}?page=${coverage.franchiseCitation.pageNumber}`}
                className="block text-xs underline underline-offset-2 hover:text-muted-foreground"
              >
                Franquia cited in Cláusula{" "}
                {coverage.franchiseCitation.clauseRef}
              </Link>
            ) : null}
            {coverage.notificationDeadline !== null ? (
              <div data-testid="coverage-deadline">
                <DetailRow
                  label="Notification deadline"
                  value={coverage.notificationDeadline}
                />
              </div>
            ) : null}
            {coverage.deadlineCitation !== null ? (
              <Link
                href={`/claims/${claimId}/documents/${coverage.deadlineCitation.documentId}?page=${coverage.deadlineCitation.pageNumber}`}
                className="block text-xs underline underline-offset-2 hover:text-muted-foreground"
              >
                Deadline cited in Cláusula {coverage.deadlineCitation.clauseRef}
              </Link>
            ) : null}
          </div>
        ) : null}

        {coverage.citations.length > 0 ? (
          <section data-testid="coverage-citations" className="border-t pt-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Cited clauses</h3>
              <span className="text-xs text-muted-foreground">
                {coverage.citations.length === 1
                  ? "1 clause"
                  : `${coverage.citations.length} clauses`}
              </span>
            </div>
            <ul className="mt-2 divide-y">
              {coverage.citations.map((citation) => (
                <CitationItem
                  key={`${citation.clauseRef}-${citation.role}`}
                  claimId={claimId}
                  citation={citation}
                />
              ))}
            </ul>
          </section>
        ) : null}

        {coverage.confidence !== null ? (
          <p className="text-xs text-muted-foreground">
            Confidence: {coverage.confidence}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
