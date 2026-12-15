"use client";
/**
 * Shown when a page fails in the browser (used by app/(app)/error.tsx and app/global-error.tsx).
 * After a new deploy, a tab opened on the old version can ask for page files that no longer exist
 * ("ChunkLoadError"). That is fixed by loading the page again, so it reloads once by itself.
 * Any other error is shown with Try again / Reload and its reference, so it can be reported.
 */
import { useEffect, useState } from "react";

const RELOAD_KEY = "lbe-chunk-reload-at";

/** True when the browser failed to load page files, typically from a deploy that replaced them. */
export function isStaleBuildError(error: { name?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const text = `${error.name ?? ""} ${error.message ?? ""}`;
  return /ChunkLoadError|Loading (CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(text);
}

export function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const stale = isStaleBuildError(error);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    console.error("[app] page error:", error);
    if (!stale) return;
    // reload once; if the reload itself fails the same way within a minute, show the screen instead of looping
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last > 60_000) {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        setReloading(true);
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  }, [error, stale]);

  const ref = error.digest || (error.message ? error.message.slice(0, 160) : "");
  return (
    <div role="alert" className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <h1 className="text-xl font-semibold text-ink">{stale || reloading ? "Loading the latest version…" : "This page could not be shown"}</h1>
      <p className="text-sm text-ink-soft">
        {stale
          ? "The CRM was updated while this page was open. Reloading brings in the new version."
          : "Something went wrong while opening this page. Try again, or reload the page. If it keeps happening, send the reference below to Sirah Digital."}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {reset && !stale && (
          <button type="button" onClick={() => reset()} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            Try again
          </button>
        )}
        <button type="button" onClick={() => window.location.reload()} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
          Reload page
        </button>
        {/* a full page load, not client navigation, so the browser picks up the current version */}
        <button type="button" onClick={() => window.location.assign("/")} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
          Go to Home
        </button>
      </div>
      {ref && !stale && <p className="mt-3 break-all font-mono text-xs text-ink-faint">Reference: {ref}</p>}
    </div>
  );
}
