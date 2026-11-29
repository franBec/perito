import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  documentKindLabel,
  getDocumentText,
  type DocumentTextView,
} from "@/features/claims";
import { runQuery } from "@/lib/query";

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

function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function pageHref(
  claimId: string,
  documentId: string,
  pageNumber: number,
): string {
  return `/claims/${claimId}/documents/${documentId}?page=${pageNumber}`;
}

function statusLabel(document: DocumentTextView): string {
  if (document.extractionStatus === "READY") {
    return "Text ready";
  }

  if (document.extractionStatus === "FAILED") {
    return "Extraction failed";
  }

  return "Extraction pending";
}

function statusVariant(
  document: DocumentTextView,
): "secondary" | "destructive" | "outline" {
  if (document.extractionStatus === "FAILED") {
    return "destructive";
  }

  if (document.extractionStatus === "READY") {
    return "secondary";
  }

  return "outline";
}

export default async function DocumentTextPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; documentId: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { id, documentId } = await params;
  const { page } = await searchParams;
  const requestedPage = parsePage(page);
  const document = await runQuery(
    getDocumentText({
      claimId: id,
      documentId,
      pageNumber: requestedPage,
    }),
  );

  if (!document) {
    notFound();
  }

  const selectedPage = document.selectedPage;
  const selectedPageNumber = selectedPage?.pageNumber ?? 1;
  const previousPage =
    selectedPage !== null && selectedPageNumber > 1
      ? selectedPageNumber - 1
      : null;
  const nextPage =
    selectedPage !== null && selectedPageNumber < document.pages.length
      ? selectedPageNumber + 1
      : null;
  const isPdf = document.mime === "application/pdf";

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={`/claims/${id}#documents`}
            className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            ← Back to claim
          </Link>
          <h2 className="mt-2 truncate font-heading text-2xl font-medium tracking-tight">
            {document.filename}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {documentKindLabel(document.kind)} ·{" "}
            {formatBytes(document.sizeBytes)}
            {document.pageCount !== null
              ? ` · ${document.pageCount === 1 ? "1 page" : `${document.pageCount} pages`}`
              : ""}
          </p>
        </div>
        {isPdf ? (
          <Badge variant={statusVariant(document)}>
            {statusLabel(document)}
          </Badge>
        ) : null}
      </div>

      {!isPdf ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              Only PDF documents have a text layer.
            </p>
          </CardContent>
        </Card>
      ) : document.extractionStatus === "PENDING" ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              Text extraction pending.
            </p>
          </CardContent>
        </Card>
      ) : document.extractionStatus === "FAILED" ? (
        <Card>
          <CardContent className="space-y-2 pt-6">
            <p className="text-sm text-muted-foreground">
              Text extraction failed.
            </p>
            <p className="text-sm">
              {document.extractionError ?? "Unknown extraction error."}
            </p>
          </CardContent>
        </Card>
      ) : document.pages.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              No text layer found in this PDF.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
          <nav
            aria-label="Document pages"
            className="max-h-36 overflow-auto lg:sticky lg:top-20 lg:max-h-[calc(100vh-12rem)] lg:self-start"
          >
            <p className="mb-2 text-xs text-muted-foreground">Pages</p>
            <ul className="grid grid-cols-6 gap-1 lg:grid-cols-4">
              {document.pages.map((documentPage) => {
                const active =
                  documentPage.pageNumber === selectedPageNumber;

                return (
                  <li key={documentPage.pageNumber}>
                    <Link
                      href={pageHref(id, documentId, documentPage.pageNumber)}
                      aria-current={active ? "page" : undefined}
                      className={
                        active
                          ? "flex h-8 items-center justify-center rounded-md bg-muted text-xs font-medium tabular-nums text-foreground"
                          : "flex h-8 items-center justify-center rounded-md text-xs tabular-nums text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                      }
                    >
                      {documentPage.pageNumber}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <Card>
            <CardHeader className="flex flex-row items-end justify-between gap-3">
              <CardTitle>Page {selectedPageNumber}</CardTitle>
              <p className="text-xs text-muted-foreground">
                {selectedPage?.charCount ?? 0} chars
              </p>
            </CardHeader>
            <CardContent>
              <div className="max-h-[60vh] overflow-auto rounded-md bg-muted/40 p-4 lg:max-h-[calc(100vh-18rem)]">
                <p className="whitespace-pre-wrap break-words text-sm leading-6">
                  {selectedPage?.text.length ? (
                    selectedPage.text
                  ) : (
                    <span className="text-muted-foreground">
                      No text on this page.
                    </span>
                  )}
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 text-sm">
                {previousPage !== null ? (
                  <Link
                    href={pageHref(id, documentId, previousPage)}
                    className="underline underline-offset-2 hover:text-muted-foreground"
                  >
                    Previous page
                  </Link>
                ) : (
                  <span />
                )}
                {nextPage !== null ? (
                  <Link
                    href={pageHref(id, documentId, nextPage)}
                    className="underline underline-offset-2 hover:text-muted-foreground"
                  >
                    Next page
                  </Link>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
