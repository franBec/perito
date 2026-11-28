import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  documentKindLabel,
  getClaimDetail,
  type ClaimDocument,
} from "@/features/claims";
import { runQuery } from "@/lib/query";

const euro = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "EUR",
});

const sizeFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 1,
});

function formatFranquia(cents: number): string {
  return euro.format(cents / 100);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${sizeFormat.format(bytes / 1024)} KB`;
  }

  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function formatPageCount(pageCount: number): string {
  return pageCount === 1 ? "1 page" : `${pageCount} pages`;
}

function extractionLabel(document: ClaimDocument): string {
  if (document.extractionStatus === "READY") {
    return "Text ready";
  }

  if (document.extractionStatus === "FAILED") {
    return "Extraction failed";
  }

  return "Extraction pending";
}

function DocumentExtraction({ document }: { document: ClaimDocument }) {
  if (document.mime !== "application/pdf") {
    return null;
  }

  if (document.extractionStatus === "PENDING") {
    return (
      <p className="mt-2 text-sm text-muted-foreground">
        Text extraction pending.
      </p>
    );
  }

  if (document.extractionStatus === "FAILED") {
    return (
      <p className="mt-2 text-sm text-muted-foreground">
        Text extraction failed:{" "}
        {document.extractionError ?? "Unknown extraction error."}
      </p>
    );
  }

  if (document.pages.length === 0) {
    return (
      <p className="mt-2 text-sm text-muted-foreground">
        No text layer found in this PDF.
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-4 border-t pt-3">
      {document.pages.map((page) => (
        <div key={page.pageNumber} className="space-y-1">
          <p className="font-mono text-xs text-muted-foreground">
            Page {page.pageNumber} · {page.charCount} chars
          </p>
          <p className="whitespace-pre-wrap break-words text-sm">
            {page.preview.length > 0 ? (
              page.preview
            ) : (
              <span className="text-muted-foreground">
                No text on this page.
              </span>
            )}
          </p>
        </div>
      ))}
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

      <Card>
        <CardHeader>
          <CardTitle>Documents</CardTitle>
        </CardHeader>
        <CardContent>
          {claim.documents.length === 0 ? (
            <p className="text-sm text-muted-foreground">No documents yet.</p>
          ) : (
            <ul className="divide-y">
              {claim.documents.map((document) => (
                <li
                  key={document.id}
                  className="space-y-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {document.filename}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {documentKindLabel(document.kind)} · {document.mime} ·{" "}
                        {formatBytes(document.sizeBytes)}
                        {document.pageCount !== null &&
                        document.pageCount > 0
                          ? ` · ${formatPageCount(document.pageCount)}`
                          : ""}
                      </p>
                    </div>
                    {document.mime === "application/pdf" ? (
                      <Badge
                        variant={
                          document.extractionStatus === "FAILED"
                            ? "destructive"
                            : "secondary"
                        }
                      >
                        {extractionLabel(document)}
                      </Badge>
                    ) : null}
                  </div>
                  <DocumentExtraction document={document} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
