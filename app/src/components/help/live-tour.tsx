"use client";
/**
 * LiveTour ("Show me on this page"): spotlights the real elements marked data-help="<target>",
 * one step at a time, with a gliding cursor, a pulse ring and a step card beside the element
 * (docked at the bottom on phones). Clicks pass through to the page, so people can follow along.
 * Missing targets are skipped gracefully with a note. Esc exits, arrows move.
 * Maintainer: Sirah Digital.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Compass, Info, X } from "lucide-react";
import clsx from "clsx";
import type { HelpTopic } from "@/content/help/types";
import { isTypingTarget } from "./logic";
import { CursorArrow, useReducedMotion } from "./parts";

type Rect = { x: number; y: number; w: number; h: number };
const PAD = 6;
const CARD_W = 340;

/**
 * First VISIBLE element for a data-help id. Pages may render a desktop copy and a phone copy (for
 * example inside the More menu), so a match needs a non-zero box and must not be hidden by
 * display:none, visibility:hidden or opacity 0 (on itself or an ancestor). Same rule as the capture script.
 */
export function findHelpTarget(id: string | null): HTMLElement | null {
  if (!id || typeof document === "undefined") return null;
  const sel = `[data-help="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/"/g, '\\"')}"]`;
  const all = Array.from(document.querySelectorAll<HTMLElement>(sel));
  return all.find((el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cv = (el as HTMLElement & { checkVisibility?: (o: object) => boolean }).checkVisibility;
    if (cv) return cv.call(el, { visibilityProperty: true, opacityProperty: true });
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none";
  }) ?? null;
}

const rectOf = (el: HTMLElement): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

export function LiveTour({ topic, onExit, onBackToHelp }: { topic: HelpTopic; onExit: () => void; onBackToHelp?: () => void }) {
  const steps = topic.steps;
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const reduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const elRef = useRef<HTMLElement | null>(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  // Find the target, bring it into view, then follow it while the page scrolls or resizes.
  useLayoutEffect(() => {
    const el = findHelpTarget(step?.target ?? null);
    elRef.current = el;
    setMissing(!!step?.target && !el);
    if (!el) { setRect(null); return; }
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: reduced ? "auto" : "smooth" });
    setRect(rectOf(el));
  }, [step, reduced]);

  useEffect(() => {
    let raf = 0;
    let prev = "";
    const loop = () => {
      const el = elRef.current;
      const v = { w: window.innerWidth, h: window.innerHeight };
      const r = el && el.isConnected ? rectOf(el) : null;
      const key = r ? `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)},${v.w},${v.h}` : `none,${v.w},${v.h}`;
      if (key !== prev) { prev = key; setRect(r); setVp(v); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const next = useCallback(() => { if (last) onExit(); else setI((n) => n + 1); }, [last, onExit]);
  const back = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onExit(); return; }
      if (isTypingTarget(document.activeElement as HTMLElement | null)) return;
      if (e.key === "ArrowRight") { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); back(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back, onExit]);

  // Move focus to the step card so screen readers announce it.
  useEffect(() => { cardRef.current?.focus({ preventScroll: true }); }, [i]);

  if (!step) return null;

  const phone = vp.w > 0 && vp.w < 640;
  const spot = rect ? { x: rect.x - PAD, y: rect.y - PAD, w: rect.w + PAD * 2, h: rect.h + PAD * 2 } : null;
  const cursor = rect ? { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 } : null;
  const card = !phone && spot ? placeCard(spot, vp) : null;

  return (
    <div className="fixed inset-0 z-[65]" style={{ pointerEvents: "none" }}>
      {spot ? (
        <div className={clsx("help-tour-spot", !reduced && "help-anim", !reduced && "help-ring")}
          style={{ left: spot.x, top: spot.y, width: spot.w, height: spot.h }} aria-hidden />
      ) : (
        <div className="help-fade absolute inset-0" style={{ background: "var(--help-scrim)" }} aria-hidden />
      )}
      {cursor && !reduced && (
        <div className="help-tour-cursor" style={{ transform: `translate(${cursor.x - 4}px, ${cursor.y - 3}px)` }} aria-hidden>
          <CursorArrow className="h-8 w-8" />
        </div>
      )}

      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="false"
        aria-label={`Guided tour: ${topic.title}`}
        className={clsx("ui-pop fixed rounded-2xl border border-line bg-surface p-4 shadow-lg focus:outline-none",
          card ? "" : "inset-x-3 bottom-[calc(var(--bottom-nav-h)+0.75rem)] mx-auto max-w-md sm:bottom-6")}
        style={{ pointerEvents: "auto", ...(card ? { left: card.x, top: card.y, width: CARD_W } : {}) }}
      >
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 font-display text-base font-bold text-white" aria-hidden>{i + 1}</span>
          <div className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
            <p className="flex items-center gap-1.5 text-overline uppercase text-brand-700 dark:text-brand-300">
              <Compass className="icon-xs" aria-hidden /> Step {i + 1} of {steps.length}
              <span className="truncate normal-case tracking-normal text-ink-faint">· {topic.title}</span>
            </p>
            <p className="mt-1 text-[15px] font-semibold leading-snug text-ink">{step.text}</p>
            {missing && (
              <p className="mt-2 flex gap-1.5 rounded-lg bg-info-soft px-2.5 py-2 text-[13px] text-info">
                <Info className="mt-0.5 icon-sm" aria-hidden />
                <span>We cannot see this part on the page right now. It may be further on, inside a tab, or on the next screen.</span>
              </p>
            )}
          </div>
          <button type="button" onClick={onExit} aria-label="End tour" className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink-soft hover:bg-muted hover:text-ink">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="mr-auto flex gap-1" aria-hidden>
            {steps.map((_, n) => <span key={n} className={clsx("h-1.5 rounded-full transition-all", n === i ? "w-5 bg-brand-600" : n < i ? "w-1.5 bg-brand-300" : "w-1.5 bg-line-strong")} />)}
          </div>
          {i > 0 && (
            <button type="button" onClick={back} className="inline-flex h-11 items-center gap-1 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-muted">
              <ArrowLeft className="icon-sm" aria-hidden /> Back
            </button>
          )}
          {last && onBackToHelp && (
            <button type="button" onClick={onBackToHelp} className="inline-flex h-11 items-center rounded-xl px-3 text-sm font-medium text-ink-soft hover:bg-muted hover:text-ink">Help</button>
          )}
          <button type="button" onClick={next} className="inline-flex h-11 items-center gap-1 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-700">
            {last ? <><Check className="icon-sm" aria-hidden /> Done</> : <>Next <ArrowRight className="icon-sm" aria-hidden /></>}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Card beside the spotlight: below, then above, then right, then left; always inside the viewport. */
function placeCard(s: Rect, vp: { w: number; h: number }) {
  const m = 12, cardH = 190;
  const clampX = (x: number) => Math.max(m, Math.min(vp.w - CARD_W - m, x));
  const clampY = (y: number) => Math.max(m, Math.min(vp.h - cardH - m, y));
  if (s.y + s.h + m + cardH < vp.h) return { x: clampX(s.x), y: s.y + s.h + m };
  if (s.y - m - cardH > 0) return { x: clampX(s.x), y: s.y - m - cardH };
  if (s.x + s.w + m + CARD_W < vp.w) return { x: s.x + s.w + m, y: clampY(s.y) };
  if (s.x - m - CARD_W > 0) return { x: s.x - m - CARD_W, y: clampY(s.y) };
  return { x: clampX(vp.w - CARD_W - m), y: clampY(vp.h - cardH - m) };
}
