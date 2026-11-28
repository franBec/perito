import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listClaims } from "@/features/claims";
import { runQuery } from "@/lib/query";

const createdFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export default async function ClaimsPage() {
  const claims = await runQuery(listClaims());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 px-4 lg:px-6">
        <div>
          <h2 className="font-heading text-2xl font-medium tracking-tight">
            Claims
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Packet intake, documents and claim state.
          </p>
        </div>
        <Button asChild>
          <Link href="/claims/new">New claim</Link>
        </Button>
      </div>

      <div className="px-4 lg:px-6">
        <Card>
          <CardHeader>
            <CardTitle>All claims</CardTitle>
          </CardHeader>
          <CardContent>
            {claims.length === 0 ? (
              <p className="text-sm text-muted-foreground">No claims yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Claim</TableHead>
                    <TableHead>State</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {claims.map((claim) => (
                    <TableRow key={claim.id}>
                      <TableCell className="whitespace-normal">
                        <Link
                          href={`/claims/${claim.id}`}
                          className="font-medium hover:underline"
                        >
                          {claim.summary ?? "Untitled claim"}
                        </Link>
                        <p className="font-mono text-xs text-muted-foreground">
                          {claim.id}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{claim.stateLabel}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {createdFormat.format(claim.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
