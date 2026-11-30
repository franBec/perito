import Link from "next/link";
import { notFound } from "next/navigation";

import { AutoRefresh } from "@/components/auto-refresh";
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
  claimWaitingForWorker,
  documentKindLabel,
  getClaimAudit,
  getClaimDetail,
  type ClaimDocument,
  type ClaimFactView,
  type ClaimRunView,
} from "@/features/claims";
import { runQuery } from "@/lib/query";

import { AuditBadge } from "./audit-badge";
import { ClaimFactsTable } from "./claim-facts-table";
import { ClaimFormCard } from "./claim-form-card";
import { ClaimSubmissionCard } from "./claim-submission-card";
import { ChecklistCard } from "./checklist-card";
import { ClientEmailCard } from "./client-email-card";
import { CoverageCard } from "./coverage-card";
import { EscalationCard } from "./escalation-card";
import { PolicyCard } from "./policy-card";
import { TraceCard } from "./trace-card";

const sizeFormat = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 1,
});

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${sizeFormat.format(bytes / 1024)} KB`;
  }

  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`;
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
  factsRun,
}: {
  claimId: string;
  state: string;
  facts: ClaimFactView[];
  documents: ClaimDocument[];
  factsRun: ClaimRunView | null;
}) {
  const requiredFacts = facts.filter((fact) => fact.required);
  const requiredPresent = requiredFacts.filter(
    (fact) => fact.value !== null,
  ).length;
  const needsReview =
    facts.some((fact) => fact.needsReview) || state === "NEEDS_HUMAN";

  return (
    <Card id="claim-facts" data-testid="claim-facts" className="scroll-mt-24">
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
          factsRun?.status === "FAILED" ? (
            <p className="text-sm text-muted-foreground">
              Fact extraction failed:{" "}
              {factsRun.error ?? "Unknown extraction error."}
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

function DocumentStatus({ document }: { document: ClaimDocument }) {
  if (document.kind === "CLAIM_FORM") {
    return <Badge variant="secondary">Generated</Badge>;
  }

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
  if (document.kind === "CLAIM_FORM") {
    return (
      <a
        href={`/api/claims/${claimId}/documents/${document.id}/file`}
        target="_blank"
        rel="noreferrer"
        className="text-sm underline underline-offset-2 hover:text-muted-foreground"
      >
        Open PDF
      </a>
    );
  }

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
                        <DocumentAction claimId={claimId} document={document} />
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
                    <DocumentAction claimId={claimId} document={document} />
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
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ outage?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const [claim, audit] = await Promise.all([
    runQuery(getClaimDetail(id)),
    runQuery(getClaimAudit(id)),
  ]);

  if (!claim || !audit) {
    notFound();
  }

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <AutoRefresh active={claimWaitingForWorker(claim)} />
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
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Badge data-testid="claim-state" variant="secondary">
            {claim.stateLabel}
          </Badge>
          {claim.isEval ? (
            <Badge data-testid="claim-eval-badge" variant="outline">
              Eval case
            </Badge>
          ) : null}
          <AuditBadge claimId={claim.id} audit={audit} />
          <Link
            href={`/claims/${claim.id}/timeline`}
            data-testid="claim-timeline-link"
            className="text-sm underline underline-offset-2 hover:text-muted-foreground"
          >
            Timeline
          </Link>
        </div>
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
            <CardTitle>Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm">{claim.summary ?? "No summary yet."}</p>
          </CardContent>
        </Card>
      </div>

      <PolicyCard
        claimId={claim.id}
        policy={claim.policy}
        match={claim.policyMatch}
        clauses={claim.policyClauses}
      />

      <ChecklistCard
        claimId={claim.id}
        state={claim.state}
        checklist={claim.checklist}
      />

      <ClientEmailCard
        claimId={claim.id}
        state={claim.state}
        email={claim.email}
        friendlyStatementPresent={claim.checklist.items.some(
          (item) =>
            item.key === "FRIENDLY_STATEMENT" && item.status === "PRESENT",
        )}
      />

      <CoverageCard
        claimId={claim.id}
        state={claim.state}
        policy={claim.policy}
        coverage={claim.coverage}
      />

      <ClaimFormCard claimId={claim.id} state={claim.state} form={claim.form} />

      <ClaimSubmissionCard
        claimId={claim.id}
        state={claim.state}
        submission={claim.submission}
        initialSimulateOutage={query.outage === "1"}
      />

      {claim.escalation !== null ? (
        <EscalationCard claimId={claim.id} escalation={claim.escalation} />
      ) : null}

      <ExtractedFacts
        claimId={claim.id}
        state={claim.state}
        facts={claim.facts}
        documents={claim.documents}
        factsRun={claim.runs.find((run) => run.kind === "CLAIM_FACTS") ?? null}
      />

      {claim.runs.length === 0 ? (
        <TraceCard claimId={claim.id} run={null} />
      ) : (
        claim.runs.map((run) => (
          <TraceCard key={run.id} claimId={claim.id} run={run} />
        ))
      )}

      <DocumentsCard claimId={claim.id} documents={claim.documents} />
    </div>
  );
}
