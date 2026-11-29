import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  documentKindLabel,
  getClaimDetail,
  type ClaimDocument,
  type ClaimFactView,
  type ClaimRunView,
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

const usdFormat = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 6,
  maximumFractionDigits: 6,
});

const integerFormat = new Intl.NumberFormat("en-GB");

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
        <div
          key={page.pageNumber}
          id={`document-${document.id}-page-${page.pageNumber}`}
          className="scroll-mt-24 space-y-1"
        >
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

function FactCitation({ fact }: { fact: ClaimFactView }) {
  if (fact.citation === null) {
    return null;
  }

  return (
    <div className="space-y-1">
      <a
        href={`#document-${fact.citation.documentId}-page-${fact.citation.pageNumber}`}
        className="inline-block text-xs underline underline-offset-2"
      >
        {fact.citation.documentFilename} · page {fact.citation.pageNumber}
      </a>
      <details className="text-xs">
        <summary className="cursor-pointer select-none text-muted-foreground">
          Quote
        </summary>
        <blockquote className="mt-1 whitespace-pre-wrap break-words border-l-2 pl-2 text-muted-foreground">
          {fact.citation.quote}
        </blockquote>
      </details>
    </div>
  );
}

function ExtractedFacts({
  state,
  facts,
  documents,
  latestRun,
}: {
  state: string;
  facts: ClaimFactView[];
  documents: ClaimDocument[];
  latestRun: ClaimRunView | null;
}) {
  return (
    <Card data-testid="claim-facts">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Extracted facts</CardTitle>
        {state === "NEEDS_HUMAN" ? (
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
          <ul className="divide-y">
            {facts.map((fact) => (
              <li
                key={fact.field}
                className="space-y-1 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium">{fact.label}</p>
                    <p
                      className={
                        fact.value === null
                          ? "text-sm text-muted-foreground"
                          : "text-sm"
                      }
                    >
                      {fact.value ?? "Not found"}
                    </p>
                    <FactCitation fact={fact} />
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-xs text-muted-foreground">
                      {fact.confidence}%
                    </span>
                    {fact.needsReview ? (
                      <Badge variant="destructive">Needs review</Badge>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {facts.length > 0 ? (
          <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
            Documents present: {documentsPresentLabel(documents)}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function TraceCard({ run }: { run: ClaimRunView | null }) {
  return (
    <Card>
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
          <div className="space-y-3">
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Status</dt>
                <dd>
                  <Badge variant={runStatusVariant(run.status)}>
                    {run.status}
                  </Badge>
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Model</dt>
                <dd className="truncate font-mono text-xs">{run.model}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Prompt</dt>
                <dd className="font-mono text-xs">{run.promptVersion}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Tokens</dt>
                <dd className="text-right">
                  {integerFormat.format(run.inputTokens + run.outputTokens)} (
                  {integerFormat.format(run.inputTokens)} in ·{" "}
                  {integerFormat.format(run.outputTokens)} out)
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Cost</dt>
                <dd className="font-mono text-xs">
                  {formatUsdMicros(run.costUsdMicros)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Latency</dt>
                <dd>{formatLatency(run.latencyMs)}</dd>
              </div>
            </dl>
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
        state={claim.state}
        facts={claim.facts}
        documents={claim.documents}
        latestRun={claim.latestRun}
      />

      <TraceCard run={claim.latestRun} />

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
