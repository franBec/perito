import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getClaimDetail } from "@/features/claims";
import { runQuery } from "@/lib/query";

const euro = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "EUR",
});

function formatFranquia(cents: number): string {
  return euro.format(cents / 100);
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

export default async function ClaimDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const claim = await runQuery(getClaimDetail(id));

  if (!claim) {
    notFound();
  }

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Claim</p>
          <h2 className="font-heading text-2xl font-medium tracking-tight">
            {claim.client?.name ?? "Unmatched claim"}
          </h2>
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            {claim.id}
          </p>
        </div>
        <Badge variant="secondary">{claim.stateLabel}</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Client</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {claim.client ? (
              <>
                <DetailRow label="Name" value={claim.client.name} />
                <DetailRow label="Email" value={claim.client.email} />
                <DetailRow label="Phone" value={claim.client.phone} />
              </>
            ) : (
              <p className="text-muted-foreground">Client not matched yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Policy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {claim.policy ? (
              <>
                <DetailRow label="Insurer" value={claim.policy.insurer} />
                <DetailRow
                  label="Policy number"
                  value={claim.policy.policyNumber}
                />
                <DetailRow label="Plate" value={claim.policy.plate} />
                <DetailRow
                  label="Franquia"
                  value={formatFranquia(claim.policy.franquiaCents)}
                />
              </>
            ) : (
              <p className="text-muted-foreground">Policy not matched yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm">{claim.summary ?? "No summary yet."}</p>
        </CardContent>
      </Card>
    </div>
  );
}
