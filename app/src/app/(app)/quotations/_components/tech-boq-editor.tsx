"use client";
/**
 * v6: the site engineer builds the BOQ here (no prices): change quantities, descriptions, units and remarks,
 * remove lines, add lines by hand or add every line of a BOQ template. Sales prices new lines on the quotation.
 */
import { useState } from "react";
import { ListPlus, Plus } from "lucide-react";
import { Input } from "@/components/ui";
import { SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { saveTechBoqLines } from "../tech-boq-edit-actions";

export type EditorLine = { id: number; boqRef: string | null; description: string; qty: number; uom: string; remarks: string | null };
export type TemplateOption = { id: number; name: string; lines: number };

export function TechBoqEditor({ quotationId, lines, templates, itemNames }: { quotationId: number; lines: EditorLine[]; templates: TemplateOption[]; itemNames: string[] }) {
  const [extra, setExtra] = useState(1);
  return (
    <SectionCard title="Build the BOQ" description="Change quantities, add or remove lines, or add whole categories from the Master BOQ. No prices here: Sales prices new lines on the quotation." icon={ListPlus}>
      <form action={saveTechBoqLines} className="space-y-4">
        <input type="hidden" name="id" value={quotationId} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-caption text-ink-soft">
                <th className="py-1 pr-2">Ref</th><th className="py-1 pr-2">Description</th><th className="w-24 py-1 pr-2">Qty</th>
                <th className="w-20 py-1 pr-2">Unit</th><th className="py-1 pr-2">Remarks</th><th className="w-16 py-1">Remove</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-t border-line align-top">
                  <td className="py-1.5 pr-2 text-ink-soft">{l.boqRef ?? ""}</td>
                  <td className="py-1.5 pr-2"><Input name={`desc_${l.id}`} defaultValue={l.description} maxLength={2000} aria-label="Description" /></td>
                  <td className="py-1.5 pr-2"><Input name={`qty_${l.id}`} type="number" inputMode="decimal" step="any" min={0} defaultValue={l.qty} aria-label="Quantity" /></td>
                  <td className="py-1.5 pr-2"><Input name={`uom_${l.id}`} defaultValue={l.uom} maxLength={20} aria-label="Unit" /></td>
                  <td className="py-1.5 pr-2"><Input name={`rem_${l.id}`} defaultValue={l.remarks ?? ""} maxLength={1000} aria-label="Remarks" /></td>
                  <td className="py-1.5 text-center"><input type="checkbox" name={`del_${l.id}`} className="mt-2 h-4 w-4 accent-danger" aria-label={`Remove ${l.description}`} /></td>
                </tr>
              ))}
              {Array.from({ length: extra }, (_, i) => (
                <tr key={`n${i}`} className="border-t border-line align-top bg-surface-2/50">
                  <td className="py-1.5 pr-2 text-caption text-ink-soft">New</td>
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
        {templates.length > 0 && (
          <fieldset className="rounded-lg border border-line p-3">
            <legend className="px-1 text-caption text-ink-soft">Add whole categories (every line of each ticked category is added)</legend>
            <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {templates.map((t) => (
                <label key={t.id} className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="template" value={t.id} className="mt-0.5 h-4 w-4 accent-brand-600" />
                  <span>{t.name.replace(/^Master BOQ: /, "")} <span className="text-ink-soft">({t.lines} lines{t.name.startsWith("Master BOQ") ? "" : ", sample"})</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <button type="button" onClick={() => setExtra((n) => n + 1)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink hover:bg-surface-2">
            <Plus className="icon-sm" aria-hidden /> Add a line
          </button>
          <SubmitButton className="ml-auto">Save BOQ</SubmitButton>
        </div>
        <p className="text-caption text-ink-soft">Category lines come in at quantity 1, marked &quot;Quantity to be measured&quot;. Enter the measured quantities and save again, and remove the lines that do not apply.</p>
      </form>
    </SectionCard>
  );
}
