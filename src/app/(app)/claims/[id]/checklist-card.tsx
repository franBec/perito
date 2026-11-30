import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  checklistItemStatusLabel,
  documentKindLabel,
  type ClaimChecklistItemView,
  type ClaimChecklistView,
  type ClaimState,
} from "@/features/claims";

const checkedAtFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function statusVariant(
  item: ClaimChecklistItemView,
): "secondary" | "destructive" | "outline" {
  if (item.status === "PRESENT") {
    return "secondary";
  }

  if (item.status === "NEEDS_REVIEW") {
    return item.required ? "destructive" : "outline";
  }

  if (item.status === "INVALID") {
    return "destructive";
  }

  return item.required ? "destructive" : "outline";
}

function emptyMessage(state: ClaimState): string {
  switch (state) {
    case "MATCHED":
    case "DOCS_CHECKED":
      return "The checklist is running.";
    case "DOCS_PENDING":
      return "The checklist is being recorded.";
    case "NEEDS_HUMAN":
      return "The checklist did not run because the claim needs human review.";
    case "RECEIVED":
    case "TRIAGED":
      return "The checklist runs after the policy matches.";
    default:
      return "The checklist has not been recorded for this claim.";
  }
}

function ChecklistRow({
  claimId,
  item,
}: {
  claimId: string;
  item: ClaimChecklistItemView;
}) {
  return (
    <li
      data-testid={`checklist-item-${item.key}`}
      className="space-y-1 py-3 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{item.label}</span>
          {item.required ? null : (
            <Badge variant="outline">Optional</Badge>
          )}
        </div>
        <Badge
          data-testid="checklist-item-status"
          variant={statusVariant(item)}
        >
          {checklistItemStatusLabel(item.status)}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {item.detail ??
            (item.evidence === null
              ? "Not attached"
              : documentKindLabel(item.evidence.kind))}
        </span>
        {item.evidence !== null ? (
          <Link
            data-testid={`checklist-evidence-${item.key}`}
            href={`/claims/${claimId}/documents/${item.evidence.documentId}`}
            className="max-w-[16rem] truncate underline underline-offset-2 hover:text-foreground"
            title={item.evidence.filename}
          >
            {item.evidence.filename}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

export function ChecklistCard({
  claimId,
  state,
  checklist,
}: {
  claimId: string;
  state: ClaimState;
  checklist: ClaimChecklistView;
}) {
  const hasItems = checklist.items.length > 0;

  return (
    <Card data-testid="document-checklist">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Document checklist</CardTitle>
        {hasItems ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="text-xs text-muted-foreground">
              {checklist.counts.requiredPresent}/{checklist.counts.required}{" "}
              required
            </span>
            <Badge
              data-testid="checklist-status"
              variant={
                checklist.status === "READY"
                  ? "secondary"
                  : checklist.status === "DOCS_PENDING"
                    ? "destructive"
                    : "outline"
              }
            >
              {checklist.status === "READY"
                ? "Complete"
                : checklist.status === "DOCS_PENDING"
                  ? "Documents pending"
                  : "Not checked"}
            </Badge>
          </div>
        ) : null}
      </CardHeader>
      <CardContent>
        {!hasItems ? (
          <p className="text-sm text-muted-foreground">
            {emptyMessage(state)}
          </p>
        ) : (
          <>
            <ul className="divide-y">
              {checklist.items.map((item) => (
                <ChecklistRow
                  key={item.key}
                  claimId={claimId}
                  item={item}
                />
              ))}
            </ul>
            {checklist.status === "DOCS_PENDING" ? (
              <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
                Required documents are missing. The client email step asks
                for them.
              </p>
            ) : checklist.status === "READY" ? (
              <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
                All required documents are present.
              </p>
            ) : null}
            {checklist.checkedAt !== null ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Checked {checkedAtFormat.format(checklist.checkedAt)}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
