"use client";
/**
 * router.refresh() that always lands on screen.
 *
 * With the React build bundled in Next 15.5, a background router.refresh() can get stuck: the new data arrives,
 * but React marks the update as suspended and never retries it, so the old screen stays until the user happens to
 * cause another update (opening a menu, typing). Any new update clears that state. So while a refresh started here
 * is still pending, this hook makes a tiny state update every 300 ms; the refresh then lands as soon as its data has
 * arrived. The nudges stop when the refresh is on screen (isPending turns false), or after 30 seconds.
 */
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const NUDGE_MS = 300;
const GIVE_UP_MS = 30_000;

export function useRefresh() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [, setNudge] = useState(0);

  useEffect(() => {
    if (!isPending) return;
    const every = window.setInterval(() => setNudge((n) => n + 1), NUDGE_MS);
    const stop = window.setTimeout(() => window.clearInterval(every), GIVE_UP_MS);
    return () => { window.clearInterval(every); window.clearTimeout(stop); };
  }, [isPending]);

  return useCallback(() => startTransition(() => router.refresh()), [router]);
}
