"use client";
/** Refreshes the page every few seconds while a sync handed to the Tally PC is running. Maintainer: Sirah Digital. */
import { useEffect } from "react";
import { useRefresh } from "@/components/use-refresh";

export function AutoRefresh({ active, everyMs = 4000 }: { active: boolean; everyMs?: number }) {
  const refresh = useRefresh();
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(refresh, everyMs);
    return () => window.clearInterval(t);
  }, [active, everyMs, refresh]);
  return null;
}
