"use client";
/**
 * HelpHub: the visual part of the help centre (/help). Role tabs (default: the user's role), a
 * search box over every topic, a "Start here" row of the most useful tasks for the role, and all
 * topics grouped by screen with a thumbnail. A topic opens in a modal that plays its animated
 * guide. Deep link: /help?topic=<id>. Maintainer: Sirah Digital.
 */
import dynamic from "next/dynamic";
import Link from "@/components/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, Lightbulb, PlayCircle, Search, Sparkles, X } from "lucide-react";
import clsx from "clsx";
import { ROLES, type Role } from "@/lib/constants";
import type { HelpScreen, HelpTopic } from "@/content/help/types";
import { HELP_SCREENS, helpForPath } from "@/content/help";
import { HELP_CAPTURES } from "@/content/help/captures.generated";
import { mobileTabsFor } from "../nav";
import { HELP_ROLE_ORDER, allTopics, featuredTopics, isStaticRoute, searchTopics, topicsForRole, type TopicHit } from "./logic";
import { useFocusTrap } from "./parts";
import { TopicThumb } from "./topic-thumb";
import { localizeScreen, localizeScreens, type HelpLang } from "@/content/help/i18n";
import { useHelpLang, useHelpTranslations } from "./lang";

const StepPlayer = dynamic(() => import("./step-player").then((m) => m.StepPlayer), {
  ssr: false,
  loading: () => <div className="skeleton aspect-[16/10] w-full rounded-2xl" />,
});

export function HelpHub({ userRole, initialRole, initialTopic, serverLang }: { userRole: Role; initialRole?: Role; initialTopic?: string; serverLang?: HelpLang }) {
  const [role, setRole] = useState<Role>(initialRole ?? userRole);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<TopicHit | null>(null);
  const searchId = useId();
  const [lang] = useHelpLang(serverLang);
  const tr = useHelpTranslations(lang);
  // Help text in the chosen language (English until the Tamil chunk has loaded); ids and routes never change.
  const screens = useMemo(() => localizeScreens(HELP_SCREENS, tr), [tr]);
  const byRoute = useMemo(() => new Map(screens.map((s) => [s.route, s])), [screens]);
  const loc = useMemo(() => (h: TopicHit): TopicHit => {
    const screen = byRoute.get(h.screen.route) ?? localizeScreen(h.screen, tr);
    return { screen, topic: screen.topics.find((t) => t.id === h.topic.id) ?? h.topic };
  }, [byRoute, tr]);

  useEffect(() => {
    if (!initialTopic) return;
    const hit = allTopics(HELP_SCREENS).find((h) => h.topic.id === initialTopic);
    if (hit) setOpen(hit);
  }, [initialTopic]);
  // The open topic follows the language too.
  const shown = open ? loc(open) : null;

  const featured = useMemo(() => featuredTopics(HELP_SCREENS, role, mobileTabsFor(role).map((t) => t.href), helpForPath, 5).map(loc), [role, loc]);
  const groups = useMemo(() => screens.map((s) => ({ screen: s, topics: topicsForRole(s.topics, role) })).filter((g) => g.topics.length), [screens, role]);
  const results = useMemo(() => {
    if (!q.trim()) return null;
    const hits = searchTopics(screens, q, role, 40);
    if (screens === HELP_SCREENS) return hits;
    // In Tamil, English words still find topics (the screens themselves are in English).
    const ids = new Set(hits.map((h) => h.topic.id));
    return [...hits, ...searchTopics(HELP_SCREENS, q, role, 40).filter((h) => !ids.has(h.topic.id)).map(loc)].slice(0, 40);
  }, [q, role, screens, loc]);
  const total = groups.reduce((n, g) => n + g.topics.length, 0);

  if (!HELP_SCREENS.some((s) => s.topics.length)) {
    return (
      <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center">
        <PlayCircle className="mx-auto h-10 w-10 text-brand-600" aria-hidden />
        <p className="mt-3 text-subheading text-ink">Step by step videos are on their way</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-soft">Until then, read the guide for your role below. It covers every daily task.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* search + role tabs */}
      <div className="rounded-3xl border border-line bg-surface p-4 shadow-sm sm:p-6">
        <label htmlFor={searchId} className="block font-display text-[1.15rem] font-bold text-ink sm:text-xl">What do you want to do?</label>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input
            id={searchId}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="For example: make a quotation, record a payment"
            className="h-13 w-full rounded-2xl border border-line-strong bg-surface-2 pl-12 pr-4 text-[15px] text-ink shadow-xs placeholder:text-ink-faint focus:border-brand-500 focus:bg-surface focus:outline-none focus:ring-4 focus:ring-brand-500/15"
            autoComplete="off"
          />
        </div>
        <div className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Show tasks for">
          {HELP_ROLE_ORDER.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={r === role}
              onClick={() => setRole(r)}
              className={clsx("inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors",
                r === role ? "bg-brand-600 text-white shadow-sm" : "border border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink")}
            >
              {r === "admin" ? "Owner (all tasks)" : ROLES[r]}
              {r === userRole && <span className={clsx("rounded-full px-1.5 text-[10px] font-bold uppercase", r === role ? "bg-white/20" : "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300")}>You</span>}
            </button>
          ))}
        </div>
      </div>

      {results ? (
        <section aria-live="polite" aria-label="Search results">
          <h2 className="mb-3 text-subheading text-ink">{results.length ? `${results.length} ${results.length === 1 ? "answer" : "answers"} for "${q.trim()}"` : `No answers for "${q.trim()}"`}</h2>
          {results.length ? (
            <TopicGrid hits={results} onOpen={setOpen} showScreen />
          ) : (
            <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-sm text-ink-soft">Try a shorter word, like &quot;quote&quot;, &quot;payment&quot; or &quot;stock&quot;. Or pick another role above.</p>
          )}
        </section>
      ) : (
        <>
          {featured.length > 0 && (
            <section aria-labelledby="help-start">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-accent-500" aria-hidden />
                <h2 id="help-start" className="text-subheading text-ink">Start here</h2>
                <span className="text-caption text-ink-soft">The {featured.length} most useful things for {role === "admin" ? "the owner" : ROLES[role]}</span>
              </div>
              <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {featured.map((h, n) => (
                  <li key={h.topic.id}>
                    <button type="button" onClick={() => setOpen(h)} className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-xs transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:hover:border-brand-900">
                      <span className="relative block p-2 pb-0">
                        <TopicThumb topic={h.topic} capture={HELP_CAPTURES[h.topic.id]} route={h.screen.route} screenTitle={h.screen.title} />
                        <span className="absolute left-4 top-4 grid h-7 w-7 place-items-center rounded-full bg-brand-600 text-[13px] font-bold text-white shadow-sm" aria-hidden>{n + 1}</span>
                      </span>
                      <span className="block p-3">
                        <span className="block text-[15px] font-semibold leading-snug text-ink">{h.topic.title}</span>
                        <span className="mt-0.5 block text-caption text-ink-soft">{h.screen.title} · {h.topic.steps.length} steps</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section aria-label="All tasks by screen" className="space-y-6">
            <p className="text-sm text-ink-soft">{total} {total === 1 ? "task" : "tasks"} across {groups.length} {groups.length === 1 ? "screen" : "screens"}. Tap any card to watch it.</p>
            {groups.map((g) => (
              <div key={g.screen.route}>
                <div className="mb-2.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <h3 className="text-subheading text-ink">{g.screen.title}</h3>
                    <p className="max-w-3xl text-[13px] text-ink-soft">{g.screen.intro}</p>
                  </div>
                  {isStaticRoute(g.screen.route) && (
                    <Link href={g.screen.route} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
                      Open {g.screen.title} <ArrowRight className="icon-sm" aria-hidden />
                    </Link>
                  )}
                </div>
                <TopicGrid hits={g.topics.map((t) => ({ screen: g.screen, topic: t }))} onOpen={setOpen} />
              </div>
            ))}
          </section>
        </>
      )}

      {shown && <TopicModal hit={shown} onClose={() => setOpen(null)} />}
    </div>
  );
}

function TopicGrid({ hits, onOpen, showScreen }: { hits: TopicHit[]; onOpen: (h: TopicHit) => void; showScreen?: boolean }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {hits.map((h) => (
        <li key={h.topic.id}>
          <button type="button" onClick={() => onOpen(h)}
            className="group flex h-full w-full items-start gap-3 rounded-2xl border border-line bg-surface p-2.5 text-left shadow-xs transition hover:border-brand-200 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:hover:border-brand-900">
            <TopicThumb topic={h.topic} capture={HELP_CAPTURES[h.topic.id]} route={h.screen.route} screenTitle={h.screen.title} className="w-28 shrink-0" />
            <span className="min-w-0 flex-1 py-0.5">
              <span className="block text-[15px] font-semibold leading-snug text-ink">{h.topic.title}</span>
              <span className="mt-0.5 line-clamp-2 block text-[13px] leading-relaxed text-ink-soft">{h.topic.summary}</span>
              <span className="mt-1 block text-caption text-ink-faint">{showScreen ? `${h.screen.title} · ` : ""}{h.topic.steps.length} steps</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function TopicModal({ hit, onClose }: { hit: { screen: HelpScreen; topic: HelpTopic }; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useFocusTrap(ref, true);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, [onClose]);
  const { screen, topic } = hit;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div className="help-fade absolute inset-0 bg-gray-950/55 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="ui-pop relative flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-lg sm:rounded-3xl">
        <div className="flex shrink-0 items-start gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="text-overline uppercase text-brand-700 dark:text-brand-300">{screen.title}</p>
            <h2 id={titleId} className="font-display text-[1.2rem] font-bold leading-7 text-ink">{topic.title}</h2>
            <p className="text-[13px] text-ink-soft">{topic.summary}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="-mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink-soft hover:bg-muted hover:text-ink">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5">
          <StepPlayer topic={topic} route={screen.route} screenTitle={screen.title} />
          {!!topic.tips?.length && (
            <ul className="space-y-1.5 rounded-xl bg-warning-soft p-3 text-[13px] text-ink">
              {topic.tips.map((tip) => <li key={tip} className="flex gap-2"><Lightbulb className="mt-0.5 icon-sm text-warning" aria-hidden /><span>{tip}</span></li>)}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-caption text-ink-soft">Tip: on the {screen.title} screen, press the <strong className="font-semibold text-ink">?</strong> button at the top and choose <strong className="font-semibold text-ink">Show me on this page</strong>.</p>
            {isStaticRoute(screen.route) && (
              <Link href={screen.route} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-700">
                Go to {screen.title} <ArrowRight className="icon-sm" aria-hidden />
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
