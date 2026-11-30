"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Refreshes server data while the worker owns the claim. It stops when the
 * server-rendered `active` flag turns false, when the tab is hidden, or after
 * `maxDurationMs` so a stalled pipeline does not poll forever.
 */
export function AutoRefresh({
  active,
  intervalMs = 2500,
  maxDurationMs = 120_000,
}: {
  active: boolean;
  intervalMs?: number;
  maxDurationMs?: number;
}) {
  const router = useRouter();
  const lastRefresh = useRef(0);

  useEffect(() => {
    if (!active) {
      return;
    }

    const startedAt = Date.now();

    const tick = () => {
      if (Date.now() - startedAt > maxDurationMs) {
        window.clearInterval(timer);

        return;
      }

      if (document.visibilityState !== "visible") {
        return;
      }

      const now = Date.now();

      if (now - lastRefresh.current < 1000) {
        return;
      }

      lastRefresh.current = now;
      router.refresh();
    };

    const timer = window.setInterval(tick, intervalMs);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        tick();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [active, intervalMs, maxDurationMs, router]);

  return null;
}
