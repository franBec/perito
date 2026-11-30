import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import type { ClaimAuditSummary } from "@/features/claims";

type AuditBadgeVariant = "secondary" | "outline" | "destructive";

function badgeCopy(audit: ClaimAuditSummary): {
  label: string;
  variant: AuditBadgeVariant;
} {
  switch (audit.status) {
    case "VERIFIED":
      return { label: "Audit verified", variant: "secondary" };
    case "VERIFIED_WITH_LEGACY_PREFIX":
      return { label: "Audit verified (legacy)", variant: "outline" };
    case "LEGACY":
      return { label: "Audit legacy", variant: "outline" };
    case "BROKEN":
      return { label: "Audit broken", variant: "destructive" };
  }
}

export function AuditBadge({
  claimId,
  audit,
}: {
  claimId: string;
  audit: ClaimAuditSummary;
}) {
  const copy = badgeCopy(audit);
  const title =
    audit.detail ??
    `${audit.checked} verified events${
      audit.legacy > 0 ? `, ${audit.legacy} legacy` : ""
    }`;

  return (
    <Link
      href={`/claims/${claimId}/audit`}
      data-testid="claim-audit-badge"
      title={title}
    >
      <Badge variant={copy.variant}>{copy.label}</Badge>
    </Link>
  );
}
