import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  documentKindLabel,
  getClaimDetail,
  type ClaimDocument,
  type ClaimFactView,
  type ClaimRunView,
} from "@/features/claims";
import { runQuery } from "@/lib/query";

import { ClaimFactsTable } from "./claim-facts-table";

const euro = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "EUR",
});

const sizeFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 1,
});

const usdFormat = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 6,
  maximumFractionDigits: 6,
});

const integerFormat = new Intl.NumberFormat("en-GB");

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

function formatUsdMicros(micros: number | null): string {
  return micros === null ? "—" : usdFormat.format(micros / 1_000_000);
}

function formatLatency(ms: number): string {
  return `${integerFormat.format(ms)} ms`;
}

function documentsPresentLabel(documents: ClaimDocument[]): string {
  if (documents.length === 0) {
    return "none";
  }

  const counts = new Map<ClaimDocument["kind"], number>();

  for (const document of documents) {
    counts.set(document.kind, (counts.get(document.kind) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([kind, count]) =>
      count === 1
        ? documentKindLabel(kind)
        : `${count} × ${documentKindLabel(kind)}`,
    )
    .join(", ");
}

function runStatusVariant(
  status: ClaimRunView["status"],
): "secondary" | "destructive" | "outline" {
  if (status === "FAILED") {
    return "destructive";
  }

  if (status === "COMPLETED") {
    return "secondary";
  }

  return "outline";
}

function documentStatusVariant(
  document: ClaimDocument,
): "secondary" | "destructive" | "outline" {
  if (document.extractionStatus === "FAILED") {
    return "destructive";
  }

  if (document.extractionStatus === "READY") {
    return "secondary";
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

function documentTextHref(
  claimId: string,
  document: ClaimDocument,
): string | null {
  if (
    document.mime !== "application/pdf" ||
    document.extractionStatus !== "READY"
  ) {
    return null;
  }

  return `/claims/${claimId}/documents/${document.id}?page=1`;
}

function ExtractedFacts({
  claimId,
  state,
  facts,
  documents,
  latestRun,
}: {
  claimId: string;
  state: string;
  facts: ClaimFactView[];
  documents: ClaimDocument[];
  latestRun: ClaimRunView | null;
}) {
  const requiredFacts = facts.filter((fact) => fact.required);
  const requiredPresent = requiredFacts.filter(
    (fact) => fact.value !== null,
  ).length;
  const needsReview =
    facts.some((fact) => fact.needsReview) || state === "NEEDS_HUMAN";

  return (
    <Card data-testid="claim-facts">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Extracted facts</CardTitle>
        {facts.length > 0 ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {requiredPresent}/{requiredFacts.length} required
            </span>
            {needsReview ? (
              <Badge variant="destructive">Needs review</Badge>
            ) : null}
          </div>
        ) : needsReview ? (
          <Badge variant="destructive">Needs review</Badge>
        ) : null}
      </CardHeader>
      <CardContent>
        {facts.length === 0 ? (
          latestRun?.status === "FAILED" ? (
            <p className="text-sm text-muted-foreground">
              Fact extraction failed:{" "}
              {latestRun.error ?? "Unknown extraction error."}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Facts will appear after the PDF pages are ready.
            </p>
          )
        ) : (
          <>
            <ClaimFactsTable claimId={claimId} facts={facts} />
            <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
              Documents present: {documentsPresentLabel(documents)}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function TraceCard({ run }: { run: ClaimRunView | null }) {
  return (
    <Card data-testid="claim-trace">
      <CardHeader>
        <CardTitle>Trace</CardTitle>
      </CardHeader>
      <CardContent>
        {run === null ? (
          <p className="text-sm text-muted-foreground">
            No model calls yet. The worker writes a trace after the PDF pages
            are ready.
          </p>
        ) : (
          <details className="group" open={run.status !== "COMPLETED"}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <Badge variant={runStatusVariant(run.status)}>
                {run.status}
              </Badge>
              <span className="truncate font-mono text-xs text-muted-foreground">
                {run.model}
              </span>
              <span className="text-xs text-muted-foreground">
                {integerFormat.format(run.inputTokens + run.outputTokens)}{" "}
                tokens
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                {formatUsdMicros(run.costUsdMicros)}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatLatency(run.latencyMs)}
              </span>
              <span className="ml-auto text-xs text-muted-foreground group-open:hidden">
                Show
              </span>
              <span className="ml-auto hidden text-xs text-muted-foreground group-open:inline">
                Hide
              </span>
            </summary>
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-muted-foreground">
                <span>
                  Prompt{" "}
                  <span className="font-mono text-foreground">
                    {run.promptVersion}
                  </span>
                </span>
                <span>
                  Tokens{" "}
                  <span className="text-foreground">
                    {integerFormat.format(run.inputTokens)} in ·{" "}
                    {integerFormat.format(run.outputTokens)} out
                  </span>
                </span>
              </div>
              {run.error ? (
                <p className="text-sm text-destructive">{run.error}</p>
              ) : null}
              <div className="space-y-2 border-t pt-3">
                {run.calls.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No model calls recorded.
                  </p>
                ) : (
                  run.calls.map((call) => (
                    <details
                      key={call.id}
                      className="rounded-md border px-3 py-2"
                    >
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">
                          Attempt {call.attempt}
                        </span>
                        <span className="truncate font-mono text-xs text-muted-foreground">
                          {call.model}
                        </span>
                        <Badge
                          variant={
                            call.status === "FAILED"
                              ? "destructive"
                              : "secondary"
                          }
                        >
                          {call.status}
                        </Badge>
                        <span className="ml-auto text-xs text-muted-foreground">
                          {integerFormat.format(call.inputTokens)} in ·{" "}
                          {integerFormat.format(call.outputTokens)} out ·{" "}
                          {formatUsdMicros(call.costUsdMicros)} ·{" "}
                          {formatLatency(call.latencyMs)}
                        </span>
                      </summary>
                      {call.error ? (
                        <p className="mt-2 text-xs text-destructive">
                          {call.error}
                        </p>
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">
                          No error.
                        </p>
                      )}
                    </details>
                  ))
                )}
              </div>
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

function DocumentStatus({ document }: { document: ClaimDocument }) {
  if (document.mime !== "application/pdf") {
    return <span className="text-sm text-muted-foreground">—</span>;
  }

  return (
    <div className="space-y-1">
      <Badge variant={documentStatusVariant(document)}>
        {extractionLabel(document)}
      </Badge>
      {document.extractionStatus === "FAILED" ? (
        <p className="max-w-[14rem] whitespace-normal text-xs text-muted-foreground">
          {document.extractionError ?? "Unknown extraction error."}
        </p>
      ) : null}
    </div>
  );
}

function DocumentAction({
  claimId,
  document,
}: {
  claimId: string;
  document: ClaimDocument;
}) {
  const href = documentTextHref(claimId, document);

  if (href === null) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }

  return (
    <Link
      href={href}
      className="text-sm underline underline-offset-2 hover:text-muted-foreground"
    >
      View text
    </Link>
  );
}

function DocumentsCard({
  claimId,
  documents,
}: {
  claimId: string;
  documents: ClaimDocument[];
}) {
  return (
    <Card id="documents" className="scroll-mt-24">
      <CardHeader>
        <CardTitle>Documents</CardTitle>
      </CardHeader>
      <CardContent>
        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">No documents yet.</p>
        ) : (
          <>
            <div className="hidden lg:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[44%] text-xs font-normal text-muted-foreground">
                      Document
                    </TableHead>
                    <TableHead className="text-xs font-normal text-muted-foreground">
                      Pages
                    </TableHead>
                    <TableHead className="text-xs font-normal text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="text-right text-xs font-normal text-muted-foreground">
                      Action
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {documents.map((document) => (
                    <TableRow key={document.id}>
                      <TableCell className="whitespace-normal py-3">
                        <p className="truncate text-sm font-medium">
                          {document.filename}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {documentKindLabel(document.kind)} ·{" "}
                          {formatBytes(document.sizeBytes)}
                        </p>
                      </TableCell>
                      <TableCell className="py-3 text-sm">
                        {document.pageCount !== null
                          ? formatPageCount(document.pageCount)
                          : "—"}
                      </TableCell>
                      <TableCell className="whitespace-normal py-3">
                        <DocumentStatus document={document} />
                      </TableCell>
                      <TableCell className="py-3 text-right">
                        <DocumentAction
                          claimId={claimId}
                          document={document}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="divide-y lg:hidden">
              {documents.map((document) => (
                <li
                  key={document.id}
                  className="space-y-2 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="truncate text-sm font-medium">
                      {document.filename}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {documentKindLabel(document.kind)} ·{" "}
                      {formatBytes(document.sizeBytes)}
                      {document.pageCount !== null
                        ? ` · ${formatPageCount(document.pageCount)}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <DocumentStatus document={document} />
                    <DocumentAction
                      claimId={claimId}
                      document={document}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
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

      <ExtractedFacts
        claimId={claim.id}
        state={claim.state}
        facts={claim.facts}
        documents={claim.documents}
        latestRun={claim.latestRun}
      />

      <TraceCard run={claim.latestRun} />

      <DocumentsCard claimId={claim.id} documents={claim.documents} />
    </div>
  );
}
