"use client";

import { useMemo, useState } from "react";

import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ClaimFactView } from "@/features/claims";
import { cn } from "cn";

import {
  sortClaimFacts,
  type ClaimFactsSort,
  type ClaimFactsSortKey,
} from "./claim-facts-sort";

const SORT_LABELS: Record<ClaimFactsSortKey, string> = {
  field: "Fact",
  value: "Value",
  confidence: "Confidence",
  evidence: "Source",
};

function nextSort(
  current: ClaimFactsSort,
  key: ClaimFactsSortKey,
): ClaimFactsSort {
  if (current?.key === key) {
    return {
      key,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }

  return { key, direction: "asc" };
}

function citationHref(claimId: string, fact: ClaimFactView): string | null {
  if (fact.citation === null) {
    return null;
  }

  return `/claims/${claimId}/documents/${fact.citation.documentId}?page=${fact.citation.pageNumber}`;
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  align = "left",
  className,
}: {
  label: string;
  sortKey: ClaimFactsSortKey;
  sort: ClaimFactsSort;
  onSort: (key: ClaimFactsSortKey) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const active = sort?.key === sortKey;
  const direction = active ? sort.direction : null;
  const ariaSort =
    direction === "asc"
      ? "ascending"
      : direction === "desc"
        ? "descending"
        : "none";

  return (
    <TableHead
      aria-sort={ariaSort}
      className={cn(
        "w-auto px-2 text-xs font-normal text-muted-foreground",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "inline-flex h-8 w-full items-center gap-1 text-left text-xs text-muted-foreground hover:text-foreground",
          align === "right" && "justify-end",
        )}
      >
        {label}
        {direction === "asc" ? (
          <ArrowUp className="size-3" aria-hidden="true" />
        ) : direction === "desc" ? (
          <ArrowDown className="size-3" aria-hidden="true" />
        ) : (
          <ChevronsUpDown
            className="size-3 opacity-40"
            aria-hidden="true"
          />
        )}
      </button>
    </TableHead>
  );
}

function FactValue({ fact }: { fact: ClaimFactView }) {
  if (fact.value !== null) {
    return <span className="text-sm">{fact.value}</span>;
  }

  if (fact.required) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        Not found
        <Badge variant="destructive">Review</Badge>
      </span>
    );
  }

  return <span className="text-sm text-muted-foreground">—</span>;
}

function FactConfidence({ fact }: { fact: ClaimFactView }) {
  if (fact.value === null) {
    return (
      <span className="flex justify-end text-xs text-muted-foreground">
        —
      </span>
    );
  }

  const low = fact.needsReview;

  return (
    <span className="flex items-center justify-end gap-2">
      <span
        className={cn(
          "text-xs tabular-nums",
          low ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {fact.confidence}%
      </span>
      <span className="h-1 w-10 overflow-hidden rounded-full bg-muted">
        <span
          className={cn(
            "block h-full",
            low ? "bg-destructive" : "bg-foreground",
          )}
          style={{ width: `${fact.confidence}%` }}
        />
      </span>
    </span>
  );
}

function FactEvidence({
  claimId,
  fact,
}: {
  claimId: string;
  fact: ClaimFactView;
}) {
  const href = citationHref(claimId, fact);

  if (href === null || fact.citation === null) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  return (
    <div className="space-y-1">
      <a
        href={href}
        className="inline-block max-w-[13rem] truncate text-xs underline underline-offset-2"
        title={`${fact.citation.documentFilename} · page ${fact.citation.pageNumber}`}
      >
        {fact.citation.documentFilename} · p{fact.citation.pageNumber}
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

function MobileSort({
  sort,
  setSort,
}: {
  sort: ClaimFactsSort;
  setSort: (sort: ClaimFactsSort) => void;
}) {
  const value = sort?.key ?? "default";
  const direction = sort?.direction ?? "asc";

  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        Sort
        <select
          value={value}
          onChange={(event) => {
            const next = event.target.value;

            setSort(
              next === "default"
                ? null
                : {
                    key: next as ClaimFactsSortKey,
                    direction:
                      sort?.key === next ? sort.direction : "asc",
                  },
            );
          }}
          className="h-8 rounded-md border bg-background px-2 text-xs text-foreground"
        >
          <option value="default">Schema order</option>
          <option value="field">Fact A–Z</option>
          <option value="value">Value</option>
          <option value="confidence">Confidence</option>
          <option value="evidence">Source</option>
        </select>
      </label>
      <button
        type="button"
        disabled={sort === null}
        onClick={() => {
          if (sort !== null) {
            setSort({
              key: sort.key,
              direction: sort.direction === "asc" ? "desc" : "asc",
            });
          }
        }}
        className="inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs text-muted-foreground disabled:opacity-40"
      >
        {direction === "asc" ? (
          <ArrowUp className="size-3" aria-hidden="true" />
        ) : (
          <ArrowDown className="size-3" aria-hidden="true" />
        )}
        {direction === "asc" ? "Ascending" : "Descending"}
      </button>
    </div>
  );
}

export function ClaimFactsTable({
  claimId,
  facts,
}: {
  claimId: string;
  facts: ClaimFactView[];
}) {
  const [sort, setSort] = useState<ClaimFactsSort>(null);
  const sorted = useMemo(() => sortClaimFacts(facts, sort), [facts, sort]);

  return (
    <div>
      {sort !== null ? (
        <div className="mb-2 hidden items-center justify-end gap-2 text-xs text-muted-foreground lg:flex">
          <span>
            Sorted by {SORT_LABELS[sort.key]}{" "}
            {sort.direction === "asc" ? "↑" : "↓"}
          </span>
          <button
            type="button"
            onClick={() => setSort(null)}
            className="underline underline-offset-2 hover:text-foreground"
          >
            Reset order
          </button>
        </div>
      ) : null}

      <div className="hidden lg:block">
        <Table>
          <TableHeader>
            <TableRow>
              <SortHeader
                label="Fact"
                sortKey="field"
                sort={sort}
                onSort={(key) => setSort(nextSort(sort, key))}
                className="w-[170px]"
              />
              <SortHeader
                label="Value"
                sortKey="value"
                sort={sort}
                onSort={(key) => setSort(nextSort(sort, key))}
              />
              <SortHeader
                label="Confidence"
                sortKey="confidence"
                sort={sort}
                onSort={(key) => setSort(nextSort(sort, key))}
                align="right"
                className="w-[110px]"
              />
              <SortHeader
                label="Evidence"
                sortKey="evidence"
                sort={sort}
                onSort={(key) => setSort(nextSort(sort, key))}
                className="w-[220px]"
              />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((fact) => (
              <TableRow key={fact.field}>
                <TableHead
                  scope="row"
                  className="w-[170px] whitespace-normal px-2 py-2 align-top text-sm font-medium"
                >
                  {fact.label}
                </TableHead>
                <TableCell className="whitespace-normal px-2 py-2 align-top">
                  <FactValue fact={fact} />
                </TableCell>
                <TableCell className="px-2 py-2 align-top text-right">
                  <FactConfidence fact={fact} />
                </TableCell>
                <TableCell className="whitespace-normal px-2 py-2 align-top">
                  <FactEvidence claimId={claimId} fact={fact} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="lg:hidden">
        <MobileSort sort={sort} setSort={setSort} />
        <ul className="divide-y">
          {sorted.map((fact) => (
            <li
              key={fact.field}
              className="space-y-2 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium">{fact.label}</p>
                <FactConfidence fact={fact} />
              </div>
              <FactValue fact={fact} />
              <FactEvidence claimId={claimId} fact={fact} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
