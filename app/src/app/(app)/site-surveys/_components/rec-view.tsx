/**
 * Recommendation checklist: one row per fire protection system with a big badge, then water and pump figures.
 * No hooks: used by the survey page (server) and the live preview in the questionnaire (client).
 * Maintainer: Sirah Digital.
 */
import { CircleCheck, CircleHelp, CircleMinus } from "lucide-react";
import { StatusPill } from "@/components/patterns";
import { cx } from "@/components/ui";
import {
  figureText, notesText, systemStatusLabel, type Cell, type NbcSystemKey, type RecFigure, type RecSystem, type SystemStatus,
} from "@/lib/nbc";

const SEM: Record<SystemStatus, "success" | "warning" | "neutral"> = {
  required: "success", required_note: "warning", not_required: "neutral", not_decided: "warning",
};
const BADGE: Record<SystemStatus, string> = { required: "Required", required_note: "Required", not_required: "Not required", not_decided: "Check" };

/** The status after the owner's decision (approved surveys) or the recommendation. */
export function effectiveStatus(s: RecSystem, final?: Partial<Record<NbcSystemKey, Cell>>): SystemStatus {
  const f = final?.[s.key];
  if (!f) return s.status;
  if (f === "NR") return "not_required";
  return s.status === "required_note" ? "required_note" : "required";
}

export function SystemChecklist({ systems, final, changed = [], compact = false, source = "NBC", differs = [] }: {
  systems: RecSystem[]; final?: Partial<Record<NbcSystemKey, Cell>>; changed?: NbcSystemKey[]; compact?: boolean;
  /** rule source named in the notes, e.g. "TN Fire Act" */
  source?: string;
  /** systems the other rule source answers differently */
  differs?: NbcSystemKey[];
}) {
  return (
    <ul className="divide-y divide-line" data-help="survey-systems">
      {systems.map((s) => {
        const st = effectiveStatus(s, final);
        const Icon = st === "not_required" ? CircleMinus : st === "not_decided" ? CircleHelp : CircleCheck;
        const sub = st === "required_note" ? systemStatusLabel(st, s.notes, source, s.cond)
          : st === "not_decided" ? `No ${source} rule applied. Owner to decide.`
          : null;
        const wasChanged = changed.includes(s.key);
        const differ = differs.includes(s.key);
        return (
          <li key={s.key} className={cx("flex items-center gap-3", compact ? "py-2" : "py-3")}>
            <Icon className={cx("icon-md shrink-0", st === "not_required" ? "text-ink-faint" : st === "required" ? "text-success" : "text-warning")} aria-hidden />
            <div className="min-w-0 flex-1">
              <div className={cx("font-medium", st === "not_required" ? "text-ink-soft" : "text-ink")}>{s.label}</div>
              {(sub || wasChanged || differ || (s.columnNote && st !== "not_required" && !compact)) && (
                <div className="text-caption text-ink-soft">
                  {sub}
                  {wasChanged && <span className="text-warning">{sub ? " · " : ""}Changed by the owner</span>}
                  {differ && <span className="text-warning">{sub || wasChanged ? " · " : ""}Differs between NBC and state rules</span>}
                  {s.columnNote && st !== "not_required" && !compact && <span>{sub || wasChanged || differ ? " · " : ""}Column note: {source} Note {s.columnNote}</span>}
                </div>
              )}
            </div>
            <StatusPill semantic={SEM[st]} label={BADGE[st]} className={compact ? undefined : "px-3 py-1 text-sm"} />
          </li>
        );
      })}
    </ul>
  );
}

export function FigureList({ figures, source = "NBC" }: { figures: RecFigure[]; source?: string }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2" data-help="survey-water">
      {figures.map((f) => (
        <div key={f.key} className="rounded-xl border border-line p-3">
          <dt className="text-caption text-ink-soft">{f.label}</dt>
          <dd className={cx("mt-0.5 text-base font-semibold tabular-nums", f.status === "not_required" ? "text-ink-soft" : "text-ink")}>{figureText(f, source)}</dd>
          {f.printed && f.status === "value" && <dd className="text-caption text-ink-faint">As printed: {f.printed}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function noteListText(nums: string[]) {
  return nums.length ? `NBC ${notesText(nums)}` : "";
}
