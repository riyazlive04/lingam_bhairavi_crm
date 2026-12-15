"use client";
/**
 * First-login welcome for new joiners (2 Dec 2026 meeting: "new joiners must get up to speed quickly").
 * Offers the role's training video, "Show me on this page" (the live tour) and the printable SOP.
 * "Start" marks it seen for this user in this browser (localStorage); "Later" hides it until the next
 * sign-in or tab (sessionStorage). It waits for the login digest ("Start my day") to be dismissed first,
 * so the two never stack. The Help page's "Replay the welcome" button reopens it.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, MousePointerClick, PlayCircle, Printer, Sparkles, X } from "lucide-react";
import type { Role } from "@/lib/constants";
import { buttonClass } from "../ui";
import { useHelp } from "../help/help-provider";
import { topicsForRole } from "../help/logic";
import { WELCOME_REPLAY_EVENT, digestPending, shouldShowWelcome, welcomeFor, welcomeLaterKey, welcomeSeenKey } from "./logic";

const read = (s: Storage | undefined, k: string) => { try { return s?.getItem(k) ?? null; } catch { return null; } };
const write = (s: Storage | undefined, k: string, v: string) => { try { s?.setItem(k, v); } catch { /* storage blocked */ } };

export function WelcomeDialog({ userId, userName, role }: { userId: number; userName: string; role: Role }) {
  const [open, setOpen] = useState(false);
  const help = useHelp();
  const panelRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const w = welcomeFor(role);

  // Decide whether to open, re-checking once a second until the digest is out of the way.
  useEffect(() => {
    const began = Date.now();
    let timer: number | undefined;
    const check = () => {
      const show = shouldShowWelcome({
        seen: read(window.localStorage, welcomeSeenKey(userId)) === "1",
        later: read(window.sessionStorage, welcomeLaterKey(userId)) === "1",
        digestOnScreen: !!document.querySelector('[data-help="digest-panel"]'),
        digestCookie: digestPending(document.cookie),
        waitedMs: Date.now() - began,
      });
      if (show) { setOpen(true); return; }
      // Nothing more to wait for once it has been seen or put off.
      if (read(window.localStorage, welcomeSeenKey(userId)) === "1" || read(window.sessionStorage, welcomeLaterKey(userId)) === "1") return;
      timer = window.setTimeout(check, 1000);
    };
    timer = window.setTimeout(check, 1200);
    return () => window.clearTimeout(timer);
  }, [userId]);

  // Help page: "Replay the welcome".
  useEffect(() => {
    const onReplay = () => setOpen(true);
    window.addEventListener(WELCOME_REPLAY_EVENT, onReplay);
    return () => window.removeEventListener(WELCOME_REPLAY_EVENT, onReplay);
  }, []);

  const start = useCallback(() => { write(window.localStorage, welcomeSeenKey(userId), "1"); setOpen(false); }, [userId]);
  const later = useCallback(() => { write(window.sessionStorage, welcomeLaterKey(userId), "1"); setOpen(false); }, [userId]);

  const showMe = useCallback(async () => {
    start();
    if (!help) return;
    const data = await help.load();
    const screen = data.match(window.location.pathname);
    const topic = screen ? topicsForRole(screen.topics, role)[0] : undefined;
    if (topic) help.startTour(topic); else help.openPanel();
  }, [help, role, start]);

  // Focus, Escape (= Later), focus trap and scroll lock, as in the digest dialog.
  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    startRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); later(); }
      else if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; prevFocus?.focus?.(); };
  }, [open, later]);

  if (!open) return null;
  const first = userName.replace(/\s*\(.*\)\s*$/, "").split(/\s+/)[0] || userName;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="ui-fade absolute inset-0 bg-gray-950/55 backdrop-blur-[2px]" onClick={later} aria-hidden />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="welcome-title" aria-describedby="welcome-desc" data-help="welcome-panel"
        className="ui-pop relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-lg sm:rounded-3xl">
        <header className="relative shrink-0 overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-5 pb-5 pt-5 text-white sm:px-6">
          <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-accent-400/25 blur-2xl" aria-hidden />
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-white/75"><Sparkles className="icon-xs" aria-hidden /> Welcome</p>
              <h2 id="welcome-title" className="mt-1 font-display text-xl font-bold sm:text-2xl">Welcome to the LBE CRM, {first}</h2>
              <p id="welcome-desc" className="mt-1 text-sm text-white/85">Three quick ways to learn your daily work. It takes a few minutes, and you can come back to it any time from Help.</p>
            </div>
            <button type="button" onClick={later} aria-label="Close welcome" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white">
              <X className="icon-lg" aria-hidden />
            </button>
          </div>
        </header>

        <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-bg/60 px-4 py-4 sm:px-6">
          <li className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
            <h3 className="flex items-center gap-2 text-subheading text-ink">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300"><PlayCircle className="icon-sm" aria-hidden /></span>
              1. Watch your training video
            </h3>
            {w.video ? (
              <>
                <p className="mt-1 text-sm text-ink-soft">{w.video.title} role · {Math.ceil(w.video.seconds / 60)} min · {w.video.tasks.length} tasks, with captions on screen.</p>
                <video controls preload="none" poster={w.video.poster} src={w.video.src} className="mt-3 aspect-[1280/976] w-full rounded-lg bg-black"
                  aria-label={`Training video for ${w.video.title}`} />
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-soft">There is no video for your role yet. The Help page has short videos for every task.</p>
            )}
          </li>
          <li className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
            <h3 className="flex items-center gap-2 text-subheading text-ink">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300"><MousePointerClick className="icon-sm" aria-hidden /></span>
              2. Let us point at each button
            </h3>
            <p className="mt-1 text-sm text-ink-soft">We walk you through this screen step by step. On any screen, press <strong className="font-semibold text-ink">?</strong> for help with that screen.</p>
            <button type="button" onClick={() => { void showMe(); }} className={buttonClass("secondary", "sm", "mt-3")}>
              <MousePointerClick className="icon-sm" aria-hidden /> Show me on this page
            </button>
          </li>
          <li className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
            <h3 className="flex items-center gap-2 text-subheading text-ink">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300"><BookOpen className="icon-sm" aria-hidden /></span>
              3. Keep the step by step guide
            </h3>
            <p className="mt-1 text-sm text-ink-soft">Every daily task for the {w.sopTitle} role, written out. Print it or save it as a PDF.</p>
            <a href={w.sopHref} target="_blank" rel="noopener" className={buttonClass("secondary", "sm", "mt-3")}>
              <Printer className="icon-sm" aria-hidden /> Open the {w.sopTitle} guide <span className="sr-only">(opens in a new tab)</span>
            </a>
          </li>
        </ol>

        <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-line bg-surface px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-end sm:px-6">
          <button type="button" onClick={later} className={buttonClass("ghost", "lg", "max-sm:w-full")}>Later</button>
          <button ref={startRef} type="button" onClick={start} className={buttonClass("primary", "lg", "max-sm:w-full")}>
            Start <ArrowRight className="icon-sm" aria-hidden />
          </button>
        </footer>
      </div>
    </div>
  );
}
