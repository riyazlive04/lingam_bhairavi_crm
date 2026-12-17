"use client";
import { useMemo, useState } from "react";
import { Check, CheckCheck, Search } from "lucide-react";
import { Input, Select, cx } from "@/components/ui";
import { FormFooter, SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { CHECK_RESULTS, type CheckResult } from "@/lib/amc-extinguishers";
import { saveExtinguisherChecks } from "../extinguisher-actions";

export type ChecklistUnit = { id: number; no: string; location: string; type: string; capacity: string; refillDue: string; overdue: boolean };
type Answer = { result: CheckResult | null; remarks: string; open?: boolean };
const ISSUES = (Object.keys(CHECK_RESULTS) as CheckResult[]).filter((k) => k !== "ok");

/**
 * Monthly extinguisher check for one visit, built for a phone on site: one row per unit grouped by site, OK in one
 * tap, Mark all OK per site, an issue picker with a remark, a search box for long lists, save pinned at the bottom.
 */
export function ExtinguisherChecklist(p: {
  contractId: number; visitId: number; groups: { site: string; units: ChecklistUnit[] }[];
  existing: { assetId: number; result: string; remarks: string | null }[]; today: string; serviceDate: string; visitDone: boolean; cancelHref: string;
}) {
  const [answers, setAnswers] = useState<Record<number, Answer>>(() => {
    const init: Record<number, Answer> = {};
    for (const c of p.existing) init[c.assetId] = { result: (c.result in CHECK_RESULTS ? c.result : "other") as CheckResult, remarks: c.remarks ?? "" };
    return init;
  });
  const [q, setQ] = useState("");
  const set = (id: number, patch: Partial<Answer>) =>
    setAnswers((a) => ({ ...a, [id]: { result: a[id]?.result ?? null, remarks: a[id]?.remarks ?? "", ...patch } }));
  const all = useMemo(() => p.groups.flatMap((g) => g.units), [p.groups]);
  const checked = all.filter((u) => answers[u.id]?.result != null).length;
  const issues = all.filter((u) => { const r = answers[u.id]?.result; return r != null && r !== "ok"; }).length;
  const pct = all.length ? Math.round((checked / all.length) * 100) : 0;
  const needle = q.trim().toLowerCase();
  const match = (u: ChecklistUnit) => !needle || `${u.no} ${u.location} ${u.type} ${u.capacity}`.toLowerCase().includes(needle);
  const payload = all.map((u) => ({ assetId: u.id, result: answers[u.id]?.result ?? null, remarks: (answers[u.id]?.remarks ?? "").trim() }));

  return (
    <form action={saveExtinguisherChecks} className="space-y-4">
      <input type="hidden" name="contractId" value={p.contractId} />
      <input type="hidden" name="visitId" value={p.visitId} />
      <input type="hidden" name="checks" value={JSON.stringify(payload)} />

      <div data-help="amc-ext-progress" className="sticky top-16 z-10 space-y-2 rounded-xl border border-line bg-surface/95 px-4 py-2.5 shadow-sm backdrop-blur-md" aria-live="polite">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span><span className="font-semibold text-ink tabular-nums">{checked} of {all.length}</span> <span className="text-ink-soft">checked</span></span>
          {issues > 0 && <span className="font-medium text-danger tabular-nums">{issues} need{issues === 1 ? "s" : ""} attention</span>}
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-brand-600 transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <label className="relative block">
          <span className="sr-only">Find an extinguisher</span>
          <Search className="icon-sm pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
          <Input data-help="amc-ext-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find by cylinder no. or location" className="h-10 pl-9" />
        </label>
      </div>

      {p.groups.map((g, gi) => {
        const shown = g.units.filter(match);
        if (!shown.length) return null;
        const done = g.units.filter((u) => answers[u.id]?.result != null).length;
        return (
          <SectionCard key={g.site} title={g.site} description={`${done} of ${g.units.length} checked`} flush
            actions={
              <button type="button" data-help={gi === 0 ? "amc-ext-mark-all" : undefined}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-brand-700 hover:bg-muted dark:text-brand-300"
                onClick={() => setAnswers((a) => { const n = { ...a }; for (const u of g.units) if (n[u.id]?.result == null) n[u.id] = { result: "ok", remarks: n[u.id]?.remarks ?? "" }; return n; })}>
                <CheckCheck className="icon-sm" aria-hidden /> Mark all OK
              </button>
            }>
            <ul className="divide-y divide-line">
              {shown.map((u, ui) => {
                const first = gi === 0 && ui === 0;
                const a = answers[u.id];
                const issue = a?.result != null && a.result !== "ok";
                return (
                  <li key={u.id} className={cx("px-4 py-3 sm:px-5", issue && "bg-danger-soft")}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink">{u.no || "No number"} <span className="font-normal text-ink-soft">· {[u.type, u.capacity].filter(Boolean).join(" ")}</span></div>
                        <div className="truncate text-caption text-ink-soft">{u.location}{u.refillDue && <> · <span className={u.overdue ? "font-medium text-danger" : undefined}>refill due {u.refillDue}</span></>}</div>
                      </div>
                      <div className="flex shrink-0 gap-2" role="group" aria-label={`${u.no || u.location}: result`}>
                        <button type="button" data-help={first ? "amc-ext-ok" : undefined} aria-pressed={a?.result === "ok"}
                          onClick={() => set(u.id, { result: a?.result === "ok" ? null : "ok" })}
                          className={cx("inline-flex h-11 min-w-16 items-center justify-center gap-1 rounded-lg border px-3 text-sm font-semibold transition",
                            a?.result === "ok" ? "border-success bg-success-soft text-success ring-1 ring-inset ring-success" : "border-line bg-surface text-ink-soft hover:border-line-strong")}>
                          <Check className="icon-sm" aria-hidden /> OK
                        </button>
                        <Select data-help={first ? "amc-ext-issue" : undefined} aria-label={`${u.no || u.location}: issue`} value={issue ? a!.result! : ""}
                          onChange={(e) => set(u.id, { result: (e.target.value || null) as CheckResult | null })}
                          className={cx("h-11 w-28", issue && "border-danger font-semibold text-danger")}>
                          <option value="">Issue</option>
                          {ISSUES.map((k) => <option key={k} value={k}>{CHECK_RESULTS[k]}</option>)}
                        </Select>
                      </div>
                    </div>
                    {(issue || a?.remarks || a?.open) && (
                      <Input data-help={first ? "amc-ext-remark" : undefined} className="mt-2.5 h-11" value={a?.remarks ?? ""} maxLength={300}
                        placeholder={issue ? "Remark, e.g. not at location, pressure low" : "Remark"} aria-label={`${u.no || u.location}: remark`}
                        onChange={(e) => set(u.id, { remarks: e.target.value })} />
                    )}
                    {a?.result === "ok" && !a.remarks && !a.open && (
                      <button type="button" className="mt-1 inline-flex h-9 items-center rounded-md px-1 text-caption font-medium text-ink-soft hover:text-brand-700 dark:hover:text-brand-300"
                        onClick={() => set(u.id, { open: true })}>Add remark</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        );
      })}
      {needle && !all.some(match) && <p className="text-center text-sm text-ink-soft">No extinguisher matches &quot;{q}&quot;.</p>}

      <FormFooter cancelHref={p.cancelHref} stackOnMobile
        note={<label className="flex items-center gap-2">Service date
          <Input data-help="amc-ext-date" type="date" name="doneDate" required defaultValue={p.serviceDate} max={p.today} className="h-10 w-40" /></label>}>
        <SubmitButton variant="secondary" pendingText="Saving…">Save progress</SubmitButton>
        <SubmitButton data-help="amc-ext-finish" name="finish" value="1" pendingText="Saving…">{p.visitDone ? "Save checks" : "Save and finish visit"}</SubmitButton>
      </FormFooter>
    </form>
  );
}
