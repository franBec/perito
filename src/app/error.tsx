"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    logger.error("Unhandled render error", {
      cause: error,
      digest: error.digest,
    });
  }, [error]);

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 px-6">
      <div className="w-full max-w-md space-y-4 text-center">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="text-sm text-muted-foreground">
          The desk hit an unexpected error. Try again. If it repeats, share the
          reference below.
        </p>
        {error.digest ? (
          <p className="font-mono text-xs text-muted-foreground">
            Reference: {error.digest}
          </p>
        ) : null}
        <Button onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
