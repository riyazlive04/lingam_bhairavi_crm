"use client";
/** Stock count import: step 1 upload and preview, step 2 choose for new and ambiguous rows and apply (checked again on the server). */
import { useActionState, useMemo, useState } from "react";
import { ClipboardList, Upload } from "lucide-react";
import { Button, Field, Input, Table, Td, Th, cx } from "@/components/ui";
import { Callout, SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { fmtDate, qty } from "@/lib/format";
import type { CountChoice } from "@/lib/stock-count";
import type { CountPreviewRow } from "@/lib/stock-count-server";
import { applyStockCountAction, previewStockCountAction } from "./actions";
import type { CountPreviewState } from "./types";

const INITIAL: CountPreviewState = { status: "idle" };
const SHOW = 300;
type View = "all" | "changes" | "new" | "ambiguous" | "same";

const signed = (n: number) => `${n > 0 ? "+" : ""}${qty(n)}`;

function defaultChoice(r: CountPreviewRow, canCreate: boolean): CountChoice {
  if (r.status === "matched") return "auto";
  if (r.status === "new") return canCreate ? "create" : "skip";
  return "skip";
}

export function StockCountImport({ today, canCreate }: { today: string; canCreate: boolean }) {
  const [state, formAction, pending] = useActionState(previewStockCountAction, INITIAL);
  return (
    <div className="space-y-6">
      <SectionCard title="1. Upload the count" icon={ClipboardList}
        description="The first sheet row may be a title; the header row needs Item Description and Stock Qty (Make, UOM and an item code are used when present).">
        <form action={formAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Stock count Excel (.xlsx)" required>
            <Input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
          </Field>
          <Field label="Count date" required hint="Stock on this date is set to the counted quantity. Movements after it stay as they are.">
            <Input type="date" name="date" defaultValue={today} max={today} required />
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}><Upload className="icon-sm" aria-hidden /> {pending ? "Reading…" : "Preview count"}</Button>
          </div>
        </form>
        {state.status === "error" && <Callout tone="danger" className="mt-4">{state.message}</Callout>}
      </SectionCard>
      {state.status === "ready" && <Review key={`${state.fileName}|${state.date}|${state.rows.length}`} state={state} canCreate={canCreate && state.canCreate} />}
    </div>
  );
}

function Review({ state, canCreate }: { state: Extract<CountPreviewState, { status: "ready" }>; canCreate: boolean }) {
  const [choices, setChoices] = useState<Record<string, CountChoice>>(() => Object.fromEntries(state.rows.map((r) => [r.key, defaultChoice(r, canCreate)])));
  const [view, setView] = useState<View>("all");
  const [all, setAll] = useState(false);
  const setChoice = (key: string, c: CountChoice) => setChoices((p) => ({ ...p, [key]: c }));
  const setAllNew = (c: CountChoice) => setChoices((p) => ({ ...p, ...Object.fromEntries(state.rows.filter((r) => r.status === "new").map((r) => [r.key, c])) }));

  /** difference shown for a row with the current choice (ambiguous rows: against the chosen item) */
  const diffOf = (r: CountPreviewRow): number | null => {
    const c = choices[r.key];
    if (c === "skip") return null;
    if (r.status === "ambiguous") {
      const cand = r.candidates.find((x) => x.id === c);
      return cand ? Math.round((r.qty - cand.onHand) * 10000) / 10000 : null;
    }
    return r.diff;
  };
  const rows = useMemo(() => state.rows.filter((r) => {
    if (view === "new") return r.status === "new";
    if (view === "ambiguous") return r.status === "ambiguous";
    if (view === "changes") return r.status !== "matched" || (r.diff != null && r.diff !== 0);
    if (view === "same") return r.status === "matched" && r.diff === 0;
    return true;
  }), [state.rows, view]);
  const createCount = state.rows.filter((r) => r.status === "new" && choices[r.key] === "create").length;
  const pickedAmbiguous = state.rows.filter((r) => r.status === "ambiguous" && typeof choices[r.key] === "number").length;
  const same = state.rows.filter((r) => r.status === "matched" && r.diff === 0).length;
  const posted = state.rows.map((r) => ({ sheet: r.sheet, rowNo: r.rowNo, code: r.code, description: r.description, make: r.make, qty: r.qty, uom: r.uom, choice: choices[r.key] ?? "skip" }));
  const pills: { id: View; label: string; n: number }[] = [
    { id: "all", label: "All rows", n: state.rows.length },
    { id: "changes", label: "Changes", n: state.rows.filter((r) => r.status !== "matched" || (r.diff != null && r.diff !== 0)).length },
    { id: "new", label: "New items", n: state.counts.new },
    { id: "ambiguous", label: "Ambiguous", n: state.counts.ambiguous },
    { id: "same", label: "Already matching", n: same },
  ];

  return (
    <SectionCard title="2. Check and apply" description={`${state.fileName}: ${state.rows.length} rows read, count date ${fmtDate(state.date)}`}>
      <div className="space-y-4">
        <ul className="grid gap-2 text-sm sm:grid-cols-4">
          <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.counts.matched}</b>matched to items</li>
          <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.counts.new}</b>not in the item master ({createCount} to add)</li>
          <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.counts.ambiguous}</b>ambiguous ({pickedAmbiguous} chosen)</li>
          <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.counts.changes}</b>stock changes</li>
        </ul>
        {state.warnings.length > 0 && (
          <Callout tone="warning" title="Rows not read">
            <ul className="list-disc space-y-1 pl-5">{state.warnings.slice(0, 30).map((w, i) => <li key={i}>{w}</li>)}</ul>
            {state.warnings.length > 30 && <p className="mt-1">and {state.warnings.length - 30} more</p>}
          </Callout>
        )}
        {state.sheets.some((s) => s.note) && (
          <Callout tone="info">{state.sheets.filter((s) => s.note).map((s) => `${s.name}: ${s.note}`).join(". ")}</Callout>
        )}
        {state.counts.laterMoves > 0 && (
          <Callout tone="info" title="Movements after the count date">
            {state.counts.laterMoves} items have stock movements after {fmtDate(state.date)}. Their stock on the count date is set to the count and the later movements stay, so stock today is the count plus those movements.
          </Callout>
        )}
        {!canCreate && state.counts.new > 0 && (
          <Callout tone="warning">Rows not in the item master are skipped: adding items needs item master access. Ask the owner to add them, then import again.</Callout>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {pills.map((p) => (
            <button key={p.id} type="button" onClick={() => setView(p.id)} aria-pressed={view === p.id}
              className={cx("rounded-full border px-3 py-1 text-sm", view === p.id ? "border-brand-600 bg-brand-50 text-brand-800 dark:bg-brand-800/30 dark:text-brand-100" : "border-line text-ink-soft hover:bg-muted")}>
              {p.label} <span className="text-ink-faint">{p.n}</span>
            </button>
          ))}
          {canCreate && state.counts.new > 0 && (
            <span className="ml-auto flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setAllNew("create")}>Add all new</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setAllNew("skip")}>Skip all new</Button>
            </span>
          )}
        </div>
        <Table tall>
          <thead>
            <tr>
              <Th>Row</Th><Th>Description (file)</Th><Th>Make</Th><Th className="text-right">Counted</Th><Th>CRM item</Th>
              <Th className="text-right">CRM on {fmtDate(state.date)}</Th><Th className="text-right">Difference</Th><Th>Action</Th>
            </tr>
          </thead>
          <tbody>
            {(all ? rows : rows.slice(0, SHOW)).map((r) => {
              const c = choices[r.key];
              const d = diffOf(r);
              const chosen = r.status === "ambiguous" ? r.candidates.find((x) => x.id === c) ?? null : r.item;
              return (
                <tr key={r.key} className={cx(c === "skip" && "opacity-60")}>
                  <Td className="whitespace-nowrap text-caption text-ink-soft">{r.rowNo}</Td>
                  <Td className="max-w-[22rem]">
                    <span className="line-clamp-2" title={r.description}>{r.description}</span>
                    {r.code && <span className="font-mono text-caption text-ink-faint">{r.code}</span>}
                    {r.sameAs.length > 0 && <span className="block text-caption text-ink-soft">Same item as row {r.sameAs.join(", ")}: quantities added</span>}
                  </Td>
                  <Td>{r.make ?? ""}</Td>
                  <Td className="whitespace-nowrap text-right">{qty(r.qty)} <span className="text-caption text-ink-faint">{r.uom}</span></Td>
                  <Td className="max-w-[18rem]">
                    {r.status === "matched" && r.item && (
                      <>
                        <span className="line-clamp-2">{r.item.name}</span>
                        <span className="font-mono text-caption text-ink-faint">{r.item.code}{r.item.make ? ` · ${r.item.make}` : ""}</span>
                        {r.makeDiffers && <span className="block text-caption text-warning">Make differs from the item</span>}
                        {r.uomDiffers && <span className="block text-caption text-warning">Item unit is {r.item.uom}</span>}
                      </>
                    )}
                    {r.status === "new" && <span className="text-ink-soft">{c === "create" ? "New item (no prices)" : "Not in the item master"}</span>}
                    {r.status === "ambiguous" && (
                      <select aria-label={`Item for row ${r.rowNo}`} value={typeof c === "number" ? String(c) : "skip"}
                        onChange={(e) => setChoice(r.key, e.target.value === "skip" ? "skip" : Number(e.target.value))}
                        className="w-full rounded-md border border-line bg-surface px-2 py-1 text-sm text-ink">
                        <option value="skip">Several items match: choose one or skip</option>
                        {r.candidates.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}{x.make ? ` · ${x.make}` : ""}</option>)}
                      </select>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-right">{chosen ? qty(chosen.onHand) : r.status === "new" ? "0" : "-"}</Td>
                  <Td className={cx("whitespace-nowrap text-right font-medium", d != null && d < 0 && "text-danger", d != null && d > 0 && "text-success")}>
                    {d == null ? "-" : d === 0 ? <span className="font-normal text-ink-faint">0</span> : signed(d)}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {r.status === "new" && canCreate ? (
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={c === "create"} onChange={(e) => setChoice(r.key, e.target.checked ? "create" : "skip")} className="h-4 w-4 accent-brand-600" />
                        Add item
                      </label>
                    ) : r.status === "matched" ? (
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={c !== "skip"} onChange={(e) => setChoice(r.key, e.target.checked ? "auto" : "skip")} className="h-4 w-4 accent-brand-600" />
                        {r.diff == null ? "Added above" : r.diff === 0 ? "No change" : r.movement === "opening" ? "Opening stock" : "Adjust"}
                      </label>
                    ) : (
                      <span className="text-caption text-ink-soft">{c === "skip" ? "Skip" : "Adjust"}</span>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        {!all && rows.length > SHOW && <Button type="button" variant="secondary" size="sm" onClick={() => setAll(true)}>Show all {rows.length} rows</Button>}
        <form action={applyStockCountAction} className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <input type="hidden" name="rows" value={JSON.stringify(posted)} />
          <input type="hidden" name="date" value={state.date} />
          <input type="hidden" name="fileName" value={state.fileName} />
          <SubmitButton pendingText="Applying…" confirm={`Set stock on ${fmtDate(state.date)} to this count? Adjustments are added as new stock movements; past movements are not changed.`}>
            Apply stock count
          </SubmitButton>
          <span className="text-caption text-ink-soft">Applying the same file again changes nothing. To change a quantity, fix the file and preview again.</span>
        </form>
      </div>
    </SectionCard>
  );
}
