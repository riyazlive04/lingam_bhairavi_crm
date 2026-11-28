"use client";
/**
 * StepPlayer: plays a help topic as an animated walkthrough over its captured screenshots
 * (HELP_CAPTURES), or over an illustrated wireframe when the topic has no capture yet. A captured
 * frame with no target box plays as a general caption (screenshot, no spotlight, no cursor).
 *
 * Visual language: the frame zooms gently toward the target (Ken Burns), a dark scrim with a
 * rounded cut-out spotlights it, a cursor glides there and clicks (ripple), types (caption
 * bubble) or points (pulse ring). Story bars under the frame show progress and jump to a step.
 * Keyboard: Left/Right arrows, Space to play or pause. Reduced motion: nothing moves, no
 * auto-advance, static highlight. All motion is CSS transitions plus one requestAnimationFrame
 * loop that writes straight to element styles (no re-render per frame).
 * Maintainer: Sirah Digital.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, MousePointerClick, Pause, Play, RotateCcw } from "lucide-react";
import clsx from "clsx";
import type { HelpCapture, HelpTopic } from "@/content/help/types";
import { HELP_CAPTURES } from "@/content/help/captures.generated";
import {
  WIRE_H, WIRE_W, actionLabel, cameraFor, easeInOut, nextStep, playerBehaviour, projectPoint, stepProgress,
  stepTiming, typedChars, wireKind, wireSlot, type Box, type Camera, type PlayerSpeed,
} from "./logic";
import { CursorArrow, Wireframe, boxStyle, useReducedMotion } from "./parts";

export type StepPlayerProps = {
  topic: HelpTopic;
  /** Defaults to HELP_CAPTURES[topic.id]. */
  capture?: HelpCapture | null;
  /** Screen title, drawn on the illustrated fallback. */
  screenTitle?: string;
  /** Screen route, picks the illustrated layout (list, form, detail, dashboard). */
  route?: string;
  autoPlay?: boolean;
  /** Shows "Show me on this page" on the end card. */
  onShowMe?: () => void;
  className?: string;
};

type Frame = { mode: "image" | "wire"; src: string | null; box: Box | null; w: number; h: number; label: string | null };

const START = { x: 0.5, y: 0.92 };
const MAX_LOOPS = 2;

export function StepPlayer({ topic, capture, screenTitle, route, autoPlay = true, onShowMe, className }: StepPlayerProps) {
  const cap = capture === undefined ? HELP_CAPTURES[topic.id] ?? null : capture;
  const reduced = useReducedMotion();
  const behaviour = playerBehaviour(reduced);
  const steps = topic.steps;
  const count = steps.length;
  const kind = wireKind(route ?? topic.capturePath);

  const frames = useMemo<Frame[]>(() => steps.map((s, n) => {
    const f = cap?.frames[n];
    // A captured frame without a box (target missing in that data state, or a general step) still
    // shows the screenshot, just without spotlight or cursor: a plain caption step.
    if (f) return { mode: "image", src: f.src, box: f.box, w: cap!.width, h: cap!.height, label: null };
    return { mode: "wire", src: null, box: wireSlot(s.target, n, kind), w: WIRE_W, h: WIRE_H, label: actionLabel(s.text) };
  }), [steps, cap, kind]);
  const stageW = cap?.width ?? WIRE_W, stageH = cap?.height ?? WIRE_H;

  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  const [speed, setSpeed] = useState<PlayerSpeed>(1);
  const [ended, setEnded] = useState(false);
  const [phase, setPhase] = useState<"move" | "action" | "read">("move");
  const [loops, setLoops] = useState(0);

  const elapsed = useRef(0);
  const phaseRef = useRef(phase);
  const cursorRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const typedRef = useRef<HTMLSpanElement>(null);

  const isPlaying = playing && behaviour.autoAdvance && !ended;
  const step = steps[i];
  const frame = frames[i];
  const cams = useMemo<Camera[]>(() => frames.map((f) => cameraFor(f.box, f.w, f.h)), [frames]);
  const cam = cams[i];
  const points = useMemo(() => frames.map((f, n) => f.box ? projectPoint(f.box.x + f.box.w / 2, f.box.y + f.box.h / 2, cams[n], f.w, f.h) : null), [frames, cams]);
  const target = points[i];
  const from = useMemo(() => {
    for (let n = i - 1; n >= 0; n--) if (points[n]) return points[n]!;
    return START;
  }, [i, points]);
  const timing = useMemo(() => stepTiming(step ?? { text: "", target: null }, speed), [step, speed]);
  const actionKind = step?.action?.kind ?? (step?.target ? "look" : "none");
  const typeText = step?.action?.kind === "type" ? step.action.text : "";

  /**
   * Write the frame at `ms` into the DOM (cursor, story bar, typed text). `settle` puts the cursor
   * and typing at their final state (paused on a fresh step, or reduced motion).
   */
  const paint = useCallback((ms: number, settle = false) => {
    const fill = fillRef.current;
    if (fill) fill.style.transform = `scaleX(${stepProgress(ms, timing.total)})`;
    const c = cursorRef.current;
    if (c) {
      const [m0, m1] = timing.move;
      const t = settle || !behaviour.animateCursor ? 1 : m1 <= m0 ? 1 : Math.min(1, Math.max(0, (ms - m0) / (m1 - m0)));
      const k = easeInOut(t);
      const p = target ? { x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k } : from;
      c.style.left = `${p.x * 100}%`;
      c.style.top = `${p.y * 100}%`;
      c.style.opacity = target ? "1" : "0";
    }
    if (typedRef.current) typedRef.current.textContent = typeText.slice(0, !settle && behaviour.animateCursor ? typedChars(typeText, ms, timing) : typeText.length);
    const ph = settle || !behaviour.animateCursor ? "read" : ms < timing.action[0] ? "move" : ms < timing.action[1] ? "action" : "read";
    if (ph !== phaseRef.current) { phaseRef.current = ph; setPhase(ph); }
  }, [timing, behaviour.animateCursor, target, from, typeText]);

  const goTo = useCallback((n: number) => {
    elapsed.current = 0;
    phaseRef.current = "move";
    setPhase("move");
    setEnded(false);
    setI(Math.max(0, Math.min(count - 1, n)));
  }, [count]);

  // One rAF loop per step while playing; static paint otherwise.
  useEffect(() => {
    if (!step) return;
    if (!isPlaying) {
      // Paused mid-step: freeze where it is. Paused on a fresh step, ended or reduced motion: show the result.
      const fresh = elapsed.current === 0;
      paint(ended ? timing.total : elapsed.current, ended || fresh || !behaviour.animateCursor);
      return;
    }
    let raf = 0;
    const t0 = performance.now() - elapsed.current;
    const tick = (now: number) => {
      const ms = now - t0;
      elapsed.current = ms;
      paint(ms);
      if (ms >= timing.total) {
        const nx = nextStep(i, count);
        if (nx === "end") { elapsed.current = timing.total; setEnded(true); }
        else goTo(nx);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, i, step, timing, paint, count, goTo, ended, behaviour.animateCursor]);

  // Loop: after the end card has been seen for a moment, play again (at most twice).
  useEffect(() => {
    if (!ended || !behaviour.loop || !playing || loops >= MAX_LOOPS) return;
    const id = window.setTimeout(() => { setLoops((l) => l + 1); goTo(0); }, 4500);
    return () => window.clearTimeout(id);
  }, [ended, behaviour.loop, playing, loops, goTo]);

  // Speed change keeps the position inside the current step.
  const changeSpeed = () => {
    const next: PlayerSpeed = speed === 1 ? 1.5 : 1;
    elapsed.current = elapsed.current * (speed / next);
    setSpeed(next);
  };
  const replay = () => { setLoops(0); setPlaying(true); goTo(0); };
  const toggle = () => { if (ended) replay(); else setPlaying((p) => !p); };
  const prev = () => goTo(i - 1);
  const next = () => { if (i === count - 1) { elapsed.current = timing.total; setEnded(true); } else goTo(i + 1); };

  const onKey = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "ArrowRight") { e.preventDefault(); next(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
    else if (e.key === " " && tag !== "BUTTON") { e.preventDefault(); toggle(); }
  };

  if (!count || !step || !frame) return null;

  // Mount the current image and its neighbours (preloads the next one).
  const layerSrcs = Array.from(new Set(frames.slice(Math.max(0, i - 1), i + 2).map((f) => f.src).filter((s): s is string => !!s)));
  const showSpot = !!frame.box;
  const anim = behaviour.transitions;
  const bubbleBelow = (target?.y ?? 0) < 0.68;

  return (
    <div
      className={clsx("help-player overflow-hidden rounded-2xl border border-line bg-surface shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600", className)}
      role="region"
      aria-roledescription="animated guide"
      aria-label={`Animated guide: ${topic.title}`}
      tabIndex={0}
      onKeyDown={onKey}
    >
      {/* stage */}
      <div className="help-stage" style={{ aspectRatio: `${stageW} / ${stageH}`, containerType: "inline-size" }}>
        <div
          className={clsx("help-camera", anim && "help-anim")}
          style={{ transform: `translate(${(cam.tx / stageW) * 100}%, ${(cam.ty / stageH) * 100}%) scale(${cam.scale})`, ["--help-cam-ms" as string]: `${timing.camera}ms` }}
        >
          {frames.some((f) => f.mode === "wire") && (
            <div className="absolute inset-0 transition-opacity duration-500" style={{ opacity: frame.mode === "wire" ? 1 : 0 }}>
              <Wireframe kind={kind} title={screenTitle ?? topic.title} focus={frame.mode === "wire" && frame.box ? { box: frame.box, label: frame.label } : null} />
            </div>
          )}
          {layerSrcs.map((src) => (
            // Plain img: tiny local webp files, CSP self; next/image would add nothing here.
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" draggable={false} loading="lazy" decoding="async" className="help-frame-img" style={{ opacity: frame.mode === "image" && frame.src === src ? 1 : 0 }} />
          ))}
          {showSpot ? (
            <div className={clsx("help-spot", anim && "help-anim", phase !== "move" && actionKind === "look" && anim && "help-ring")} style={boxStyle(pad(frame.box!, 6), frame.w, frame.h)} />
          ) : (
            <div className="help-spot-dim" />
          )}
        </div>

        {/* cursor, ripple and typing bubble live in frame space (not scaled by the camera) */}
        <div ref={cursorRef} className={clsx("help-cursor", phase === "action" && actionKind === "click" && "help-pressing")} style={{ marginLeft: -4, marginTop: -3, transition: "opacity 0.3s" }}>
          <CursorArrow className="h-7 w-7" />
        </div>
        {target && actionKind === "click" && phase !== "move" && anim && (
          <span key={`r${i}-${loops}`} className="help-ripple" style={{ left: `${target.x * 100}%`, top: `${target.y * 100}%` }} aria-hidden />
        )}
        {target && actionKind === "type" && (
          <div
            className={clsx("absolute z-[6] max-w-[70%] -translate-x-1/2 rounded-xl bg-gray-900/90 px-3 py-1.5 text-[13px] font-medium text-white shadow-lg ring-1 ring-white/10 transition-opacity duration-300 sm:text-sm", phase === "move" ? "opacity-0" : "opacity-100")}
            data-help-bubble=""
            style={{ left: `${Math.min(80, Math.max(20, target.x * 100))}%`, top: bubbleBelow ? `calc(${target.y * 100}% + 22px)` : undefined, bottom: bubbleBelow ? undefined : `calc(${(1 - target.y) * 100}% + 22px)` }}
            aria-hidden
          >
            <span className="mr-1.5 text-[11px] uppercase tracking-wide text-white/60">Type</span>
            <span ref={typedRef} className="whitespace-pre-wrap break-words" />
            {anim && <span className="help-caret" />}
          </div>
        )}

        {/* step number badge on the frame */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 z-[7] flex items-center gap-1.5 rounded-full bg-gray-950/75 py-1 pl-1 pr-2.5 text-xs font-semibold text-white backdrop-blur-sm" aria-hidden>
          <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-[13px]">{i + 1}</span>
          of {count}
        </div>
        {frame.mode === "wire" && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 z-[7] rounded-full bg-surface/90 px-2 py-0.5 text-[11px] font-medium text-ink-soft ring-1 ring-line" aria-hidden>Illustration</div>
        )}

        {ended && (
          <div className="help-fade absolute inset-0 z-[8] grid place-items-center bg-surface/85 p-4 text-center backdrop-blur-[3px]">
            <div className="max-w-xs">
              <CheckCircle2 className="mx-auto h-10 w-10 text-success" aria-hidden />
              <p className="mt-2 text-subheading text-ink">That is all. You can do it now.</p>
              <p className="mt-1 text-[13px] text-ink-soft">{topic.title} in {count} {count === 1 ? "step" : "steps"}.</p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={replay} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-700">
                  <RotateCcw className="icon-sm" aria-hidden /> Replay
                </button>
                {onShowMe && (
                  <button type="button" onClick={onShowMe} className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-muted">
                    <MousePointerClick className="icon-sm text-brand-600" aria-hidden /> Show me on this page
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* story bars: progress and step jump in one */}
      <div className="flex gap-1 px-2 pt-1" role="group" aria-label="Steps">
        {steps.map((s, n) => (
          <button
            key={n}
            type="button"
            onClick={() => goTo(n)}
            aria-label={`Step ${n + 1}: ${s.text}`}
            aria-current={n === i ? "step" : undefined}
            className="group flex h-11 min-w-0 flex-1 items-center"
          >
            <span className="relative block h-1.5 w-full overflow-hidden rounded-full bg-line group-hover:bg-line-strong">
              {(n < i || (n === i && ended)) && <span className="absolute inset-0 bg-brand-600" />}
              {n === i && !ended && <span ref={fillRef} className="help-bar-fill absolute inset-0 bg-brand-600" style={{ transform: "scaleX(0)" }} />}
            </span>
          </button>
        ))}
      </div>

      {/* caption */}
      <div className="flex items-start gap-3 px-4 pb-2" aria-live="polite" aria-atomic="true">
        <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-600 font-display text-lg font-bold text-white shadow-sm" aria-hidden>{i + 1}</span>
        <p className="min-w-0 flex-1">
          <span className="block text-overline uppercase text-brand-700 dark:text-brand-300">Step {i + 1} of {count}</span>
          <span className="mt-0.5 block text-[15px] font-semibold leading-snug text-ink sm:text-base">{step.text}</span>
        </p>
      </div>

      {/* controls */}
      <div className="flex items-center gap-1 border-t border-line px-2 py-1">
        <CtlButton label="Previous step" onClick={prev} disabled={i === 0}><ChevronLeft className="h-5 w-5" aria-hidden /></CtlButton>
        {behaviour.autoAdvance ? (
          <button type="button" onClick={toggle} aria-label={ended ? "Replay" : isPlaying ? "Pause" : "Play"}
            className="grid h-11 w-11 place-items-center rounded-full bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-950/60 dark:text-brand-200">
            {ended ? <RotateCcw className="h-5 w-5" aria-hidden /> : isPlaying ? <Pause className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5 translate-x-px" aria-hidden />}
          </button>
        ) : null}
        <CtlButton label={i === count - 1 ? "Finish" : "Next step"} onClick={next} disabled={ended}><ChevronRight className="h-5 w-5" aria-hidden /></CtlButton>
        <span className="min-w-0 flex-1 truncate px-1 text-caption text-ink-soft">
          {reduced ? "Use the arrows to move through the steps" : isPlaying ? "Playing" : ended ? "Finished" : "Paused"}
        </span>
        {behaviour.autoAdvance && (
          <button type="button" onClick={changeSpeed} aria-label={`Speed ${speed}x. Change speed`}
            className="h-11 min-w-11 rounded-lg px-2 text-sm font-semibold tabular-nums text-ink-soft hover:bg-muted hover:text-ink">
            {speed}x
          </button>
        )}
      </div>
    </div>
  );
}

function CtlButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className="grid h-11 w-11 place-items-center rounded-full text-ink-soft hover:bg-muted hover:text-ink disabled:opacity-35">
      {children}
    </button>
  );
}

const pad = (b: Box, p: number): Box => ({ x: b.x - p, y: b.y - p, w: b.w + p * 2, h: b.h + p * 2 });
