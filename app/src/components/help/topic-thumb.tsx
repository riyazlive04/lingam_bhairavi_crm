"use client";
/** Small preview of a help topic: its first captured frame, or the illustrated screen. */
import clsx from "clsx";
import { Play } from "lucide-react";
import type { HelpCapture, HelpTopic } from "@/content/help/types";
import { actionLabel, cameraFor, wireKind, wireSlot } from "./logic";
import { Wireframe, boxStyle } from "./parts";

export function TopicThumb({ topic, capture, route, screenTitle, className, playBadge = true }: {
  topic: HelpTopic; capture?: HelpCapture | null; route?: string; screenTitle?: string; className?: string; playBadge?: boolean;
}) {
  const frame = capture?.frames[0];
  const kind = wireKind(route ?? topic.capturePath);
  const first = topic.steps.find((s) => s.target) ?? topic.steps[0];
  const n = Math.max(0, topic.steps.indexOf(first));
  const wire = !frame ? wireSlot(first?.target ?? null, n, kind) : null;
  const box = frame?.box ?? null;
  const w = capture?.width ?? 1280, h = capture?.height ?? 800;
  const cam = cameraFor(frame ? box : null, w, h, 1.35);
  return (
    <span className={clsx("help-stage relative block overflow-hidden rounded-xl border border-line", className)} style={{ aspectRatio: `${w} / ${h}`, containerType: "inline-size" }} aria-hidden>
      <span className="help-camera" style={{ transform: `translate(${(cam.tx / w) * 100}%, ${(cam.ty / h) * 100}%) scale(${cam.scale})` }}>
        {frame ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={frame.src} alt="" loading="lazy" decoding="async" className="help-frame-img" />
        ) : (
          <Wireframe kind={kind} title={screenTitle ?? topic.title} focus={wire ? { box: wire, label: actionLabel(first?.text ?? "") } : null} />
        )}
        {(box || wire) && <span className="help-spot" style={{ ...boxStyle(box ?? wire!, w, h), boxShadow: "0 0 0 4000px rgb(9 11 16 / 0.35)" }} />}
      </span>
      {playBadge && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-surface/95 text-brand-600 shadow-md ring-1 ring-line transition-transform group-hover:scale-110">
            <Play className="h-4 w-4 translate-x-px fill-current" />
          </span>
        </span>
      )}
    </span>
  );
}
