"use client";
/**
 * Keeps a live screen (the dashboard) in step with changes made by other people.
 *
 * Screens are kept in the browser for 5 minutes (next.config.ts staleTimes), which makes going back instant but
 * means a screen can show numbers from before a colleague's change. Your own saves are never affected: every save
 * clears that memory. For a screen that has to stay current, this component:
 *  - when the screen is shown with data older than `maxAgeSec`, shows it at once and refreshes it quietly in the
 *    background (stale-while-revalidate, like Sirah OS's refetch on mount);
 *  - while the screen stays open and the tab is visible, refreshes it every `everySec` (like Sirah OS's
 *    30-60 second polling on its live panels).
 * The refresh keeps what is on screen until the new data arrives, so there is no loading state or flicker.
 * It goes through useRefresh, which makes sure the refreshed data actually lands on screen.
 */
import { useEffect, useState } from "react";
import { useRefresh } from "./use-refresh";

export function KeepFresh({ renderedAt, maxAgeSec = 5, everySec = 60 }: {
  /** Date.now() on the server when the page was rendered. */
  renderedAt: number;
  maxAgeSec?: number;
  everySec?: number;
}) {
  const refresh = useRefresh();
  // The render time the screen was shown with. Checked once, when the screen is shown, never again after the
  // refresh it triggers, so a wrong PC clock cannot cause a refresh loop.
  const [shownWith] = useState(renderedAt);

  useEffect(() => {
    if (Date.now() - shownWith > maxAgeSec * 1000) refresh();
  }, [refresh, shownWith, maxAgeSec]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, everySec * 1000);
    return () => window.clearInterval(id);
  }, [refresh, everySec]);

  return null;
}
