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
  getClaimAudit,
  type ClaimAuditEventView,
  type ClaimAuditView,
} from "@/features/claims";
import { runQuery } from "@/lib/query";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Lisbon",
  dateStyle: "medium",
  timeStyle: "medium",
});

function statusCopy(status: ClaimAuditView["status"]): {
  label: string;
  variant: "secondary" | "outline" | "destructive";
} {
  switch (status) {
    case "VERIFIED":
      return { label: "Verified", variant: "secondary" };
    case "VERIFIED_WITH_LEGACY_PREFIX":
      return { label: "Verified with legacy prefix", variant: "outline" };
    case "LEGACY":
      return { label: "Legacy only", variant: "outline" };
    case "BROKEN":
      return { label: "Broken", variant: "destructive" };
  }
}

function rowVariant(
  status: ClaimAuditEventView["status"],
): "secondary" | "outline" | "destructive" {
  if (status === "BROKEN") {
    return "destructive";
  }

  if (status === "HASHED") {
    return "secondary";
  }

  return "outline";
}

function shortHash(value: string | null): string {
  return value === null ? "—" : `${value.slice(0, 12)}…`;
}

export default async function ClaimAuditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const audit = await runQuery(getClaimAudit(id));

  if (!audit) {
    notFound();
  }

  const copy = statusCopy(audit.status);

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href={`/claims/${audit.claim.id}`}
            className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Back to claim
          </Link>
          <h2 className="mt-2 font-heading text-2xl font-medium tracking-tight">
            Audit chain
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {audit.claim.clientName ?? "Unmatched claim"} ·{" "}
            <span className="font-mono text-xs">{audit.claim.id}</span>
          </p>
        </div>
        <Badge data-testid="audit-status" variant={copy.variant}>
          {copy.label}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Events checked</span>
            <span className="font-medium tabular-nums">{audit.checked}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Legacy events</span>
            <span className="font-medium tabular-nums">{audit.legacy}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Head count</span>
            <span className="font-medium tabular-nums">{audit.headCount}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Head hash</span>
            <span className="font-mono text-xs">
              {shortHash(audit.headHash)}
            </span>
          </div>
          {audit.detail ? (
            <p
              className={
                audit.status === "BROKEN"
                  ? "pt-2 text-sm text-destructive"
                  : "pt-2 text-sm text-muted-foreground"
              }
            >
              {audit.detail}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Events</CardTitle>
        </CardHeader>
        <CardContent>
          {audit.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No events recorded. The chain is empty.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[60px] text-xs font-normal text-muted-foreground">
                    Seq
                  </TableHead>
                  <TableHead className="text-xs font-normal text-muted-foreground">
                    Event
                  </TableHead>
                  <TableHead className="text-xs font-normal text-muted-foreground">
                    Actor
                  </TableHead>
                  <TableHead className="text-xs font-normal text-muted-foreground">
                    Hash
                  </TableHead>
                  <TableHead className="text-xs font-normal text-muted-foreground">
                    Prev
                  </TableHead>
                  <TableHead className="w-[110px] text-xs font-normal text-muted-foreground">
                    Status
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {audit.events.map((event) => (
                  <TableRow key={event.id} data-testid="audit-event">
                    <TableCell className="py-2 text-sm tabular-nums">
                      {event.seq}
                    </TableCell>
                    <TableCell className="whitespace-normal py-2 text-xs">
                      <p className="font-medium">{event.type}</p>
                      <p className="text-muted-foreground">
                        {timeFormat.format(event.createdAt)}
                      </p>
                    </TableCell>
                    <TableCell className="max-w-[12rem] truncate py-2 text-xs">
                      {event.actor}
                    </TableCell>
                    <TableCell className="py-2 font-mono text-xs">
                      {shortHash(event.hash)}
                    </TableCell>
                    <TableCell className="py-2 font-mono text-xs">
                      {shortHash(event.prevHash)}
                    </TableCell>
                    <TableCell className="py-2">
                      <Badge variant={rowVariant(event.status)}>
                        {event.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
