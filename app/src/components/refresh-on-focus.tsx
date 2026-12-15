"use client";
/**
 * When the user comes back to the CRM tab (or window), quietly refresh the current screen in the background
 * so changes made by colleagues show up, without a loading state (like Sirah OS's refetchOnWindowFocus).
 * router.refresh() re-renders on the server and keeps what is on screen, including typed form input,
 * and clears the 5-minute browser cache (next.config.ts staleTimes) so other screens load fresh too.
 */
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Refresh only if the screen was last loaded at least this long ago. */
const MIN_AGE_MS = 30_000;

export function RefreshOnFocus() {
  const router = useRouter();
  const last = useRef(Date.now());

  useEffect(() => {
    const maybeRefresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last.current < MIN_AGE_MS) return;
      last.current = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", maybeRefresh);
    window.addEventListener("focus", maybeRefresh);
    return () => {
      document.removeEventListener("visibilitychange", maybeRefresh);
      window.removeEventListener("focus", maybeRefresh);
    };
  }, [router]);

  return null;
}
