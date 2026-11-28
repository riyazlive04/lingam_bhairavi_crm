"use client";
/**
 * Small shared pieces of the help system: the animated cursor arrow, the reduced-motion hook,
 * the illustrated wireframe screen (fallback when no screenshot exists yet) and a focus trap.
 * Maintainer: Sirah Digital.
 */
import { useEffect, useState, type RefObject } from "react";
import clsx from "clsx";
import { WIRE_H, WIRE_SLOTS, WIRE_W, formField, tile, type Box, type WireKind } from "./logic";

/** Pointer arrow. The tip is at (4, 3) so callers offset by that much. */
export function CursorArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden focusable="false">
      <path d="M4 3 L4 22.5 L9.2 17.6 L12.6 25 L16.2 23.4 L12.9 16.2 L20 16.2 Z" fill="#ffffff" stroke="#111827" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/** True when the user asked the OS for less motion. Updates live. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keep Tab and Shift+Tab inside `ref` while `active`. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !ref.current) return;
      const f = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => x.getClientRects().length > 0);
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      const inside = ref.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ref, active]);
}

/** Box in virtual pixels to CSS percentages of the 1280 x 800 canvas. */
export function boxStyle(b: Box, w = WIRE_W, h = WIRE_H): React.CSSProperties {
  return { left: `${(b.x / w) * 100}%`, top: `${(b.y / h) * 100}%`, width: `${(b.w / w) * 100}%`, height: `${(b.h / h) * 100}%` };
}

/** Font size in virtual pixels; the stage is a size container, so text scales with the frame. */
const fs = (px: number): React.CSSProperties => ({ fontSize: `${(px / WIRE_W) * 100}cqw`, lineHeight: 1.2 });

function Bar({ b, className }: { b: Box; className?: string }) {
  return <div className={clsx("absolute rounded-[0.4cqw]", className ?? "bg-line")} style={boxStyle(b)} />;
}

/**
 * A friendly, generic drawing of a CRM screen (sidebar, top bar, header, content) using tokens,
 * so it follows light and dark mode. `focus` puts a readable label on the highlighted element.
 */
export function Wireframe({ kind, title, focus }: { kind: WireKind; title: string; focus?: { box: Box; label: string | null } | null }) {
  const rows = [0, 1, 2, 3, 4, 5];
  const isPrimary = (b: Box) => b === WIRE_SLOTS.primary || b === WIRE_SLOTS.save;
  return (
    <div className="absolute inset-0 select-none bg-bg text-ink" aria-hidden>
      {/* sidebar */}
      <div className="absolute inset-y-0 left-0 border-r border-line bg-sidebar" style={{ width: `${(220 / WIRE_W) * 100}%` }}>
        <div className="absolute rounded-[0.6cqw] bg-brand-600" style={boxStyle({ x: 24, y: 22, w: 40, h: 40 })} />
        <Bar b={{ x: 76, y: 30, w: 110, h: 12 }} className="bg-line-strong" />
        <Bar b={{ x: 76, y: 48, w: 72, h: 8 }} />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
          <Bar key={n} b={{ x: 24, y: 124 + n * 34, w: n === 1 ? 172 : 140 - (n % 3) * 18, h: 20 }} className={n === 1 ? "bg-brand-100 dark:bg-brand-950/70" : "bg-muted"} />
        ))}
      </div>
      {/* top bar */}
      <div className="absolute border-b border-line bg-surface" style={boxStyle({ x: 220, y: 0, w: 1060, h: 68 })} />
      <Bar b={{ x: 260, y: 28, w: 160, h: 12 }} className="bg-line-strong" />
      <div className="absolute rounded-full border border-line bg-surface" style={boxStyle(WIRE_SLOTS.topSearch)} />
      <div className="absolute grid place-items-center rounded-full border border-line bg-surface font-bold text-ink-soft" style={{ ...boxStyle(WIRE_SLOTS.topHelp), ...fs(20) }}>?</div>
      <div className="absolute rounded-full bg-muted" style={boxStyle(WIRE_SLOTS.bell)} />
      {/* page header */}
      <div className="absolute truncate font-display font-bold" style={{ ...boxStyle(WIRE_SLOTS.title), ...fs(30) }}>{title}</div>
      {kind !== "form" && (
        <>
          <div className="absolute grid place-items-center rounded-[0.6cqw] bg-brand-600 font-semibold text-white" style={{ ...boxStyle(WIRE_SLOTS.primary), ...fs(16) }}>+ New</div>
          <div className="absolute rounded-[0.6cqw] border border-line bg-surface" style={boxStyle(WIRE_SLOTS.secondary)} />
        </>
      )}

      {kind === "list" && (
        <>
          <Bar b={{ x: 260, y: 150, w: 300, h: 10 }} />
          <div className="absolute flex gap-[1.5cqw]" style={boxStyle(WIRE_SLOTS.tabs)}>
            {[0, 1, 2, 3].map((n) => <div key={n} className={clsx("h-full flex-1 rounded-[0.4cqw]", n === 0 ? "border-b-2 border-brand-600 bg-muted" : "bg-muted/60")} />)}
          </div>
          <div className="absolute rounded-[0.6cqw] border border-line bg-surface" style={boxStyle(WIRE_SLOTS.search)} />
          <div className="absolute rounded-[0.6cqw] border border-line bg-surface" style={boxStyle(WIRE_SLOTS.filter)} />
          {rows.map((n) => {
            const y = WIRE_SLOTS.row.y + n * 64;
            return (
              <div key={n}>
                <div className="absolute rounded-[0.6cqw] border border-line bg-surface" style={boxStyle({ ...WIRE_SLOTS.row, y })} />
                <div className="absolute rounded-full bg-accent-100 dark:bg-accent-600/25" style={boxStyle({ x: 276, y: y + 12, w: 28, h: 28 })} />
                <Bar b={{ x: 320, y: y + 14, w: 220 - (n % 3) * 30, h: 10 }} className="bg-line-strong" />
                <Bar b={{ x: 320, y: y + 32, w: 140, h: 8 }} />
                <Bar b={{ x: 700, y: y + 20, w: 120, h: 10 }} />
                <div className={clsx("absolute rounded-full", ["bg-info-soft", "bg-success-soft", "bg-warning-soft"][n % 3])} style={boxStyle({ ...WIRE_SLOTS.status, y: y + 12 })} />
                <Bar b={{ x: 1180, y: y + 22, w: 30, h: 8 }} />
              </div>
            );
          })}
        </>
      )}

      {kind === "form" && (
        <>
          <div className="absolute rounded-[0.8cqw] border border-line bg-surface" style={boxStyle({ x: 240, y: 168, w: 1000, h: 520 })} />
          <Bar b={{ x: 260, y: 188, w: 200, h: 14 }} className="bg-line-strong" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
            const f = formField(n);
            return (
              <div key={n}>
                <Bar b={{ x: f.x, y: f.y - 18, w: 120, h: 9 }} />
                <div className="absolute rounded-[0.5cqw] border border-line-strong bg-surface" style={boxStyle(f)} />
              </div>
            );
          })}
          <div className="absolute grid place-items-center rounded-[0.6cqw] bg-brand-600 font-semibold text-white" style={{ ...boxStyle(WIRE_SLOTS.save), ...fs(16) }}>Save</div>
          <div className="absolute rounded-[0.6cqw] border border-line bg-surface" style={boxStyle({ x: 920, y: 712, w: 124, h: 48 })} />
        </>
      )}

      {kind === "detail" && (
        <>
          <div className="absolute rounded-full bg-info-soft" style={boxStyle({ x: 660, y: 110, w: 100, h: 28 })} />
          <div className="absolute flex gap-[1.5cqw]" style={boxStyle(WIRE_SLOTS.tabs)}>
            {[0, 1, 2, 3].map((n) => <div key={n} className={clsx("h-full flex-1 rounded-[0.4cqw]", n === 0 ? "border-b-2 border-brand-600 bg-muted" : "bg-muted/60")} />)}
          </div>
          <div className="absolute rounded-[0.8cqw] border border-line bg-surface" style={boxStyle({ x: 260, y: 224, w: 620, h: 520 })} />
          {[0, 1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n}>
              <Bar b={{ x: 284, y: 252 + n * 66, w: 120, h: 9 }} />
              <Bar b={{ x: 284, y: 270 + n * 66, w: 300 - (n % 3) * 50, h: 12 }} className="bg-line-strong" />
            </div>
          ))}
          <div className="absolute rounded-[0.8cqw] border border-line bg-surface" style={boxStyle(WIRE_SLOTS.summary)} />
          {[0, 1, 2, 3].map((n) => <Bar key={n} b={{ x: 924, y: 252 + n * 40, w: n === 3 ? 180 : 260, h: 12 }} className={n === 3 ? "bg-line-strong" : undefined} />)}
        </>
      )}

      {kind === "dashboard" && (
        <>
          {[0, 1, 2, 3].map((n) => {
            const t = tile(n);
            return (
              <div key={n}>
                <div className="absolute rounded-[0.8cqw] border border-line bg-surface" style={boxStyle(t)} />
                <Bar b={{ x: t.x + 18, y: t.y + 20, w: 100, h: 9 }} />
                <Bar b={{ x: t.x + 18, y: t.y + 50, w: 140, h: 20 }} className="bg-line-strong" />
              </div>
            );
          })}
          <div className="absolute rounded-[0.8cqw] border border-line bg-surface" style={boxStyle({ x: 260, y: 300, w: 640, h: 440 })} />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
            const h = [160, 220, 120, 260, 200, 300, 180, 240][n];
            return <div key={n} className="absolute rounded-t-[0.4cqw] bg-chart-1/70" style={boxStyle({ x: 300 + n * 72, y: 700 - h, w: 40, h })} />;
          })}
          <div className="absolute rounded-[0.8cqw] border border-line bg-surface" style={boxStyle({ x: 920, y: 300, w: 320, h: 440 })} />
          {[0, 1, 2, 3, 4, 5].map((n) => <Bar key={n} b={{ x: 944, y: 330 + n * 64, w: 240 - (n % 2) * 60, h: 12 }} />)}
        </>
      )}

      {focus?.label && (
        <div
          className={clsx("absolute grid place-items-center overflow-hidden rounded-[0.6cqw] px-[0.6cqw] text-center font-semibold",
            isPrimary(focus.box) ? "bg-brand-600 text-white" : "bg-surface text-ink ring-1 ring-line-strong")}
          style={{ ...boxStyle(focus.box), ...fs(focus.box.h < 36 ? 13 : 16) }}
        >
          <span className="line-clamp-2">{focus.label}</span>
        </div>
      )}
    </div>
  );
}
