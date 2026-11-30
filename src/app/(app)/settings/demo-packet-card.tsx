"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { loadDemoPacketAction } from "../claims/actions";

export function DemoPacketCard() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onLoad() {
    setError(null);
    setPending(true);

    try {
      const result = await loadDemoPacketAction();

      if (!result.ok) {
        setError(result.error.fields?.files?.[0] ?? result.error.message);
        return;
      }

      router.push(`/claims/${result.data.id}`);
    } catch {
      setError("Could not load the demo packet.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card data-testid="demo-packet-card">
      <CardHeader>
        <CardTitle>Demo packet</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Creates a claim from the committed packet: policy PDF, two damage
          photos and the invoice. One click, no upload.
        </p>
        <Button
          type="button"
          data-testid="demo-packet-load"
          disabled={pending}
          onClick={onLoad}
        >
          {pending ? "Loading…" : "Load demo packet"}
        </Button>
        {error !== null ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
