"use client";
/** The "?" button in the top bar: opens help for this screen, with a soft pulse until first used. */
import { CircleHelp } from "lucide-react";
import clsx from "clsx";
import { useHelp } from "./help-provider";

export function HelpButton({ className }: { className?: string }) {
  const help = useHelp();
  if (!help) return null;
  const { openPanel, closePanel, panelOpen, pulse } = help;
  return (
    <span className={clsx("group relative inline-flex", className)}>
      <button
        type="button"
        data-help="topbar-help"
        onClick={() => (panelOpen ? closePanel() : openPanel())}
        onPointerEnter={() => { void help.load(); }}
        aria-label={pulse ? "Help for this screen (new tips here)" : "Help for this screen"}
        aria-haspopup="dialog"
        aria-expanded={panelOpen}
        aria-keyshortcuts="?"
        className={clsx("relative grid h-10 w-10 place-items-center rounded-lg transition-colors",
          panelOpen ? "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-200" : "text-ink-soft hover:bg-muted hover:text-ink")}
      >
        <CircleHelp className="h-5 w-5" aria-hidden />
        {pulse && (
          <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5" data-help-dot aria-hidden>
            <span className="help-ping absolute inset-0 rounded-full bg-brand-500" />
            <span className="absolute inset-0 rounded-full bg-brand-600 ring-2 ring-bg" />
          </span>
        )}
      </button>
      {/* tooltip (hover or keyboard focus, desktop only) */}
      <span role="presentation" className="pointer-events-none absolute right-0 top-full z-30 mt-1.5 hidden whitespace-nowrap rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 sm:block">
        Help for this screen <kbd className="ml-1 rounded border border-white/25 px-1 font-sans text-[10px]">?</kbd>
      </span>
    </span>
  );
}
