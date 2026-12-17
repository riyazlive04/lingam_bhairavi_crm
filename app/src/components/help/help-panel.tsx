"use client";
/**
 * HelpPanel: right-side slide-over (bottom sheet on phones) with this screen's tasks for the
 * user's role. Each task card can play its animated guide inline ("Watch") or run a live tour on
 * the real page ("Show me on this page"). Focus trapped, Esc closes, remembers its scroll per screen.
 * Loaded on demand by HelpProvider. Maintainer: Sirah Digital.
 */
import dynamic from "next/dynamic";
import Link from "@/components/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronDown, ExternalLink, LifeBuoy, MousePointerClick, Play, Square, X, Lightbulb, Compass } from "lucide-react";
import clsx from "clsx";
import { ROLES, type Role } from "@/lib/constants";
import type { HelpScreen, HelpTopic } from "@/content/help/types";
import { HELP_CAPTURES } from "@/content/help/captures.generated";
import { HELP_ROLE_ORDER, defaultRoleFilter, topicsForRole, type HelpRoleFilter } from "./logic";
import { useFocusTrap } from "./parts";
import { SUPPORT_URL } from "./constants";
import { TopicThumb } from "./topic-thumb";
import { HelpLangToggle, useHelpLang } from "./lang";

const StepPlayer = dynamic(() => import("./step-player").then((m) => m.StepPlayer), {
  ssr: false,
  loading: () => <div className="skeleton aspect-[16/10] w-full rounded-2xl" />,
});

const scrollMemory = new Map<string, number>();

export type HelpPanelProps = {
  open: boolean;
  onClose: () => void;
  role: Role;
  path: string;
  screen: HelpScreen | null;
  loaded: boolean;
  /** Topic id to expand and play when the panel opens. */
  watch?: string;
  onStartTour: (topic: HelpTopic) => void;
};

export function HelpPanel({ open, onClose, role, path, screen, loaded, watch, onStartTour }: HelpPanelProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState<HelpRoleFilter>(defaultRoleFilter(role));
  const [playing, setPlaying] = useState<string | null>(watch ?? null);
  const memKey = screen?.route ?? path;

  useFocusTrap(panelRef, open);

  useEffect(() => { if (open) setPlaying(watch ?? null); }, [open, watch]);
  useEffect(() => { setFilter(defaultRoleFilter(role)); }, [role, memKey]);

  // Focus, Esc, scroll lock and scroll memory while open.
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const body = bodyRef.current;
    const raf = requestAnimationFrame(() => {
      closeRef.current?.focus({ preventScroll: true });
      if (body) body.scrollTop = scrollMemory.get(memKey) ?? 0;
    });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      if (body) scrollMemory.set(memKey, body.scrollTop);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
    };
  }, [open, onClose, memKey]);

  const all = useMemo(() => screen?.topics ?? [], [screen]);
  const topics = useMemo(() => topicsForRole(all, filter), [all, filter]);
  const guideRole = filter === "all" ? role : filter;
  const [lang] = useHelpLang();

  if (!open) return null;

  const roleLabel = filter === "all" ? "everyone" : ROLES[filter];

  return (
    <div className="fixed inset-0 z-[60]">
      <div className="help-fade absolute inset-0 bg-gray-950/40 backdrop-blur-[1px]" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="help-panel absolute inset-x-0 bottom-0 flex max-h-[90dvh] flex-col rounded-t-3xl border-t border-line bg-surface shadow-lg sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[27rem] sm:rounded-none sm:rounded-l-3xl sm:border-l sm:border-t-0 lg:w-[30rem]"
      >
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-line-strong sm:hidden" aria-hidden />

        {/* header */}
        <div className="shrink-0 border-b border-line px-4 pb-3 pt-3 sm:px-5 sm:pt-5">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300" aria-hidden>
              <Compass className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-overline uppercase text-brand-700 dark:text-brand-300">Help for this screen</p>
              <h2 id={titleId} className="font-display text-[1.25rem] font-bold leading-7 text-ink">{screen?.title ?? "This screen"}</h2>
            </div>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close help"
              className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink-soft hover:bg-muted hover:text-ink">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <HelpLangToggle className="mt-3" />
          {screen?.intro && <p lang={lang} className="mt-2 text-[14px] leading-relaxed text-ink-soft">{screen.intro}</p>}
          {screen && all.length > 0 && (
            <label className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface-2 py-1 pl-3 pr-1 text-[13px] text-ink-soft focus-within:border-brand-500">
              <span className="shrink-0">Showing help for</span>
              <span className="relative inline-flex min-w-0 items-center">
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as HelpRoleFilter)}
                  className="h-9 min-w-0 appearance-none truncate rounded-full bg-brand-50 pl-3 pr-8 text-[13px] font-semibold text-brand-800 focus:outline-none dark:bg-brand-950/60 dark:text-brand-100"
                  aria-label="Show help for which role"
                >
                  <option value="all">Everyone</option>
                  {HELP_ROLE_ORDER.filter((r) => r !== "admin").map((r) => (
                    <option key={r} value={r}>{ROLES[r]}{r === role ? " (you)" : ""}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 h-4 w-4 text-brand-700 dark:text-brand-200" aria-hidden />
              </span>
            </label>
          )}
        </div>

        {/* body */}
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {!loaded ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading help">
              {[0, 1, 2].map((n) => <div key={n} className="skeleton h-24 w-full rounded-2xl" />)}
            </div>
          ) : !screen || all.length === 0 ? (
            <EmptyHelp role={role} />
          ) : topics.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong p-5 text-center">
              <p className="text-subheading text-ink">Nothing for {roleLabel} on this screen yet</p>
              <p className="mt-1 text-sm text-ink-soft">Other teams have {all.length === 1 ? "a task" : `${all.length} tasks`} here you can look at.</p>
              <button type="button" onClick={() => setFilter("all")} className="mt-3 inline-flex h-11 items-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-muted">
                Show all tasks
              </button>
            </div>
          ) : (
            <>
              <p className="mb-3 text-[13px] text-ink-soft">
                {topics.length === 1 ? "1 thing" : `${topics.length} things`} you can do here. Press <strong className="font-semibold text-ink">Watch</strong> to see how.
              </p>
              <ol className="space-y-3">
                {topics.map((t, n) => (
                  <TopicCard
                    key={t.id}
                    n={n + 1}
                    topic={t}
                    screen={screen}
                    expanded={playing === t.id}
                    onToggle={() => setPlaying((p) => (p === t.id ? null : t.id))}
                    onTour={() => onStartTour(t)}
                  />
                ))}
              </ol>
            </>
          )}
        </div>

        {/* footer */}
        <div className="shrink-0 space-y-1 border-t border-line bg-surface-2 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:rounded-bl-3xl sm:px-4">
          <Link href={`/help?role=${guideRole}#guide`} onClick={onClose}
            className="flex min-h-11 items-center gap-2.5 rounded-xl px-2 text-sm font-semibold text-ink hover:bg-muted">
            <BookOpen className="icon-sm text-brand-600" aria-hidden />
            Open the full guide for {filter === "all" ? "your role" : ROLES[guideRole]}
          </Link>
          <a href={SUPPORT_URL} target="_blank" rel="noopener"
            className="flex min-h-11 items-center gap-2.5 rounded-xl px-2 text-sm text-ink-soft hover:bg-muted hover:text-ink">
            <LifeBuoy className="icon-sm text-ink-faint" aria-hidden />
            Still stuck? Contact Sirah Digital
            <ExternalLink className="icon-xs" aria-hidden /><span className="sr-only">(opens in a new tab)</span>
          </a>
        </div>
      </div>
    </div>
  );
}

function TopicCard({ n, topic, screen, expanded, onToggle, onTour }: {
  n: number; topic: HelpTopic; screen: HelpScreen; expanded: boolean; onToggle: () => void; onTour: () => void;
}) {
  const cap = HELP_CAPTURES[topic.id] ?? null;
  const regionId = useId();
  return (
    <li className={clsx("overflow-hidden rounded-2xl border bg-surface transition-shadow",
      expanded ? "border-brand-200 shadow-md dark:border-brand-900" : "border-line shadow-xs hover:shadow-sm")}>
      <div className="flex gap-3 p-3">
        <button type="button" onClick={onToggle} className="group w-[6.5rem] shrink-0 self-start" aria-label={`Watch: ${topic.title}`} tabIndex={-1}>
          <TopicThumb topic={topic} capture={cap} route={screen.route} screenTitle={screen.title} playBadge={!expanded} />
        </button>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold leading-snug text-ink">
            <span className="sr-only">Task {n}: </span>{topic.title}
          </h3>
          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{topic.summary}</p>
          <p className="mt-1 text-caption text-ink-faint">{topic.steps.length} {topic.steps.length === 1 ? "step" : "steps"}</p>
        </div>
      </div>

      {expanded && (
        <div id={regionId} className="space-y-3 px-3 pb-3">
          <StepPlayer topic={topic} capture={cap} route={screen.route} screenTitle={screen.title} onShowMe={onTour} />
          {!!topic.tips?.length && (
            <ul className="space-y-1.5 rounded-xl bg-warning-soft p-3 text-[13px] text-ink">
              {topic.tips.map((tip) => (
                <li key={tip} className="flex gap-2"><Lightbulb className="mt-0.5 icon-sm text-warning" aria-hidden /><span>{tip}</span></li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 border-t border-line bg-surface-2 p-2">
        <button type="button" onClick={onToggle} aria-expanded={expanded} aria-controls={expanded ? regionId : undefined}
          className={clsx("inline-flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold",
            expanded ? "border border-line bg-surface text-ink hover:bg-muted" : "bg-brand-600 text-white shadow-sm hover:bg-brand-700")}>
          {expanded ? <Square className="h-3.5 w-3.5 fill-current" aria-hidden /> : <Play className="h-4 w-4 fill-current" aria-hidden />}
          {expanded ? "Close video" : "Watch"}
        </button>
        <button type="button" onClick={onTour}
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2 text-sm font-semibold text-ink hover:bg-muted">
          <MousePointerClick className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
          <span className="truncate">Show me on this page</span>
        </button>
      </div>
    </li>
  );
}

function EmptyHelp({ role }: { role: Role }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong px-5 py-8 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-600/15 dark:text-accent-400" aria-hidden>
        <Lightbulb className="h-6 w-6" />
      </span>
      <p className="mt-3 text-subheading text-ink">Help for this screen is on its way</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-ink-soft">We are still making the step by step videos for this page. Your role guide explains it in the meantime.</p>
      <div className="mt-4 flex flex-col items-center gap-2">
        <Link href={`/help?role=${role}#guide`} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-700">
          <BookOpen className="icon-sm" aria-hidden /> Read the {ROLES[role]} guide
        </Link>
        <Link href="/help" className="inline-flex h-11 items-center px-3 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">Browse all help videos</Link>
      </div>
    </div>
  );
}
