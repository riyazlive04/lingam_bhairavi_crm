"use client";
/**
 * When the user comes back to the CRM tab (or window), quietly refresh the current screen in the background
 * so changes made by colleagues show up, without a loading state (like Sirah OS's refetchOnWindowFocus).
 * router.refresh() re-renders on the server and keeps what is on screen, including typed form input,
 * and clears the 5-minute browser cache (next.config.ts staleTimes) so other screens load fresh too.
 * It goes through useRefresh, which makes sure the refreshed data actually lands on screen.
 */
import { useEffect, useRef } from "react";
import { useRefresh } from "./use-refresh";

/** Refresh only if the screen was last loaded at least this long ago. */
const MIN_AGE_MS = 30_000;

export function RefreshOnFocus() {
  const refresh = useRefresh();
  const last = useRef(Date.now());

  useEffect(() => {
    const maybeRefresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last.current < MIN_AGE_MS) return;
      last.current = Date.now();
      refresh();
    };
    document.addEventListener("visibilitychange", maybeRefresh);
    window.addEventListener("focus", maybeRefresh);
    return () => {
      document.removeEventListener("visibilitychange", maybeRefresh);
      window.removeEventListener("focus", maybeRefresh);
    };
  }, [refresh]);

  return null;
}
