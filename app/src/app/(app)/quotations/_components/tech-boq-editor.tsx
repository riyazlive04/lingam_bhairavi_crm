"use client";
/**
 * v6: the site engineer builds the BOQ here (no prices): change quantities, descriptions, units and remarks,
 * remove lines, add lines by hand or add every line of a BOQ template. Sales prices new lines on the quotation.
 *
 * v10 (client meeting, 26 Dec 2026): a wide Description column, remarks empty by default, and the save keeps the
 * engineer where they were. Saving goes through useActionState with a submit handler (not a form action), so React
 * does not reset the form and nothing navigates: after a save the page data refreshes in place (scroll kept); after
 * a failed save every typed value stays in the boxes.
 *
 * 31 Dec 2026 (client): "Add whole categories" offers the old Master BOQ and the new master list (the client's own
 * files, imported on Items > Master list) side by side. Ticking an Old category adds the old lines; ticking a New one
 * adds every item of that category from the new list (linked to the item, so Sales gets its prices).
 */
import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { ListPlus, Plus } from "lucide-react";
import { Button, Input, inputClass } from "@/components/ui";
import { SectionCard } from "@/components/patterns";
import { FlashToast } from "@/components/flash-toast";
import { saveTechBoqLines } from "../tech-boq-edit-actions";
import { stockHintText, type StockHints } from "@/lib/stock-hint";

export type EditorLine = { id: number; boqRef: string | null; description: string; qty: number; uom: string; remarks: string | null; itemId?: number | null;
  /** v10: for a typed line, the item it most likely means (its stock is shown, read only) */
  guess?: { itemId: number; code: string } | null };
export type TemplateOption = { id: number; name: string; lines: number; added?: boolean };
export type MasterCatOption = { key: string; name: string; lines: number; added?: boolean };

const isOldMaster = (t: TemplateOption) => t.name.startsWith("Master BOQ:");

/** rows for a description box: long descriptions open up instead of being cut off in a one-line input */
const descRows = (s: string) => Math.min(6, Math.max(2, Math.ceil(s.length / 70) + (s.match(/\n/g)?.length ?? 0)));

export function TechBoqEditor({ quotationId, lines, templates, itemNames, masterCats = [], stock = {} }: {
  quotationId: number; lines: EditorLine[]; templates: TemplateOption[]; itemNames: string[]; masterCats?: MasterCatOption[];
  /** 31 Dec 2026 (client): free stock per item id, read only, for lines linked to an item; empty for people who may not read stock */
  stock?: StockHints;
}) {
  const [state, save, pending] = useActionState(saveTechBoqLines, null);
  const [extra, setExtra] = useState(1);
  // after a successful save the new-line rows and category ticks start empty again (they are now saved lines);
  // savedAt changes only on success, and adjusting state while rendering is React's pattern for this
  const savedAt = state?.savedAt ?? 0;
  const [seenSave, setSeenSave] = useState(savedAt);
  if (seenSave !== savedAt) { setSeenSave(savedAt); setExtra(1); }

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => save(fd));
  };

  return (
    <SectionCard id="build-boq" title="Build the BOQ" description="Change quantities, add or remove lines, or add whole categories from the Master BOQ. No prices here: Sales prices new lines on the quotation." icon={ListPlus}>
      {state && (state.ok || state.err) && <FlashToast key={state.at} kind={state.ok ? "ok" : "err"} message={(state.ok ?? state.err) as string} />}
      <form method="post" onSubmit={onSubmit} className="space-y-4" aria-busy={pending}>
        <input type="hidden" name="id" value={quotationId} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] table-fixed text-sm">
            <colgroup>
              <col className="w-12" /><col /><col className="w-24" /><col className="w-20" /><col className="w-44" /><col className="w-16" />
            </colgroup>
            <thead>
              <tr className="text-left text-caption text-ink-soft">
                <th className="py-1 pr-2">Sl</th><th className="py-1 pr-2">Description</th><th className="py-1 pr-2">Qty</th>
                <th className="py-1 pr-2">Unit</th><th className="py-1 pr-2">Remarks</th><th className="py-1 text-center">Remove</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.id} className="border-t border-line align-top">
                  <td className="py-1.5 pr-2 pt-3.5 text-ink-soft">{l.boqRef || i + 1}</td>
                  <td className="py-1.5 pr-2">
                    <textarea name={`desc_${l.id}`} defaultValue={l.description} maxLength={2000} rows={descRows(l.description)} aria-label="Description"
                      className={`${inputClass} resize-y leading-snug`} />
                    {l.itemId != null && stock[l.itemId] && (
                      <p data-stock-hint className={`mt-0.5 text-caption font-medium ${stock[l.itemId].free > 0 ? "text-ink-soft" : "text-warning"}`}>{stockHintText(stock[l.itemId])}</p>
                    )}
                    {l.itemId == null && l.guess && stock[l.guess.itemId] && (
                      <p data-stock-guess className="mt-0.5 text-caption">
                        <span className="text-ink-soft">Looks like {l.guess.code}: </span>
                        <span data-stock-hint className={`font-medium ${stock[l.guess.itemId].free > 0 ? "text-ink-soft" : "text-warning"}`}>{stockHintText(stock[l.guess.itemId])}</span>
                      </p>
                    )}
                  </td>
                  <td className="py-1.5 pr-2"><Input name={`qty_${l.id}`} type="number" inputMode="decimal" step="any" min={0} defaultValue={l.qty} aria-label="Quantity" /></td>
                  <td className="py-1.5 pr-2"><Input name={`uom_${l.id}`} defaultValue={l.uom} maxLength={20} aria-label="Unit" /></td>
                  <td className="py-1.5 pr-2"><Input name={`rem_${l.id}`} defaultValue={l.remarks ?? ""} maxLength={1000} aria-label="Remarks" /></td>
                  <td className="py-1.5 text-center"><input type="checkbox" name={`del_${l.id}`} className="mt-2.5 h-4 w-4 accent-danger" aria-label={`Remove ${l.description}`} /></td>
                </tr>
              ))}
              {Array.from({ length: extra }, (_, i) => (
                <tr key={`${savedAt}-n${i}`} className="border-t border-line align-top bg-surface-2/50">
                  <td className="py-1.5 pr-2 pt-3 text-caption text-ink-soft">New</td>
                  <td className="py-1.5 pr-2"><Input name="new_desc" list="tech-boq-items" placeholder="Item name or description" maxLength={2000} aria-label="New line description" /></td>
                  <td className="py-1.5 pr-2"><Input name="new_qty" type="number" inputMode="decimal" step="any" min={0} placeholder="0" aria-label="New line quantity" /></td>
                  <td className="py-1.5 pr-2"><Input name="new_uom" placeholder="Nos" maxLength={20} aria-label="New line unit" /></td>
                  <td className="py-1.5 pr-2"><Input name="new_rem" maxLength={1000} aria-label="New line remarks" /></td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="tech-boq-items">{itemNames.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
        {(templates.length > 0 || masterCats.length > 0) && (
          <fieldset className="space-y-3 rounded-lg border border-line p-3">
            <legend className="px-1 text-caption text-ink-soft">Add whole categories (every line of each ticked category is added when you save; what you typed above is saved with it)</legend>
            {masterCats.length > 0 && (
              <CategoryGroup title="New master list" hint="the client's latest item list">
                {masterCats.map((c) => (
                  <CategoryTick key={`${savedAt}-m-${c.key}`} name="mastercat" value={c.key} label={c.name} tag="New" note={`${c.lines} lines`} added={c.added} />
                ))}
              </CategoryGroup>
            )}
            {templates.some(isOldMaster) && (
              <CategoryGroup title="Old Master BOQ" hint="the earlier category lists">
                {templates.filter(isOldMaster).map((t) => (
                  <CategoryTick key={`${savedAt}-${t.id}`} name="template" value={String(t.id)} label={t.name.replace(/^Master BOQ: /, "")} tag="Old" note={`${t.lines} lines`} added={t.added} />
                ))}
              </CategoryGroup>
            )}
            {templates.some((t) => !isOldMaster(t)) && (
              <CategoryGroup title="Samples">
                {templates.filter((t) => !isOldMaster(t)).map((t) => (
                  <CategoryTick key={`${savedAt}-${t.id}`} name="template" value={String(t.id)} label={t.name} note={`${t.lines} lines, sample`} added={t.added} />
                ))}
              </CategoryGroup>
            )}
          </fieldset>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <button type="button" onClick={() => setExtra((n) => n + 1)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink hover:bg-surface-2">
            <Plus className="icon-sm" aria-hidden /> Add a line
          </button>
          {state?.err && <p role="alert" className="text-sm text-danger">{state.err}</p>}
          <Button type="submit" className="ml-auto" disabled={pending} data-pending={pending ? "" : undefined}>{pending ? "Saving…" : "Save BOQ"}</Button>
        </div>
        <p className="text-caption text-ink-soft">Category lines come in at quantity 1 with no remark. Enter the measured quantities and save again, and remove the lines that do not apply. The page stays where you are after saving.</p>
      </form>
    </SectionCard>
  );
}

function CategoryGroup({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-caption font-semibold text-ink">{title}{hint && <span className="font-normal text-ink-soft"> ({hint})</span>}</p>
      <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </div>
  );
}

function CategoryTick({ name, value, label, tag, note, added }: { name: string; value: string; label: string; tag?: "Old" | "New"; note: string; added?: boolean }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name={name} value={value} className="mt-0.5 h-4 w-4 accent-brand-600" />
      <span>
        {label}
        {tag && (
          <span className={`ml-1 rounded px-1 py-px text-[11px] font-semibold ${tag === "New" ? "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300" : "bg-surface-2 text-ink-soft"}`}>{tag}</span>
        )}{" "}
        <span className="text-ink-soft">({note})</span>
        {added && <span className="ml-1 text-caption font-medium text-emerald-700 dark:text-emerald-400">Added</span>}
      </span>
    </label>
  );
}
