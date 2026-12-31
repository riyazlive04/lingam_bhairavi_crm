"use client";
import { useId, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, cx } from "@/components/ui";
import { LineItemsTable, MoneySummary, li } from "@/components/patterns";
import { money, qty as fmtQty, round2, todayIST } from "@/lib/format";
import { NextRefillField, isExtinguisherLine, refillDateToPost, useFormInvoiceDate } from "./next-refill";
import { HsnCell, hsnFromItem, hsnPayload, type HsnFields } from "@/components/hsn-cell";
import { UnitCell } from "./unit-cell";
import { useKeepOnError } from "@/components/form-restore";

/** ext: the item refills or supplies fire extinguishers (lines get an optional next refill date) */
export type InvPickItem = { id: number; code: string; name: string; uom: string; rate: number; gstRate: number; ext?: boolean; hsn?: string | null };
export type InvEditorLine = HsnFields & {
  orderLineId: number | null;
  itemId: number | null;
  description: string;
  /** unit printed on the bill: defaults from the item (or order line), always editable */
  uom: string;
  qty: number;
  rate: number;
  gstRate: number;
  /** order-linked lines: max invoiceable (ordered minus invoiced) and info */
  maxQty?: number;
  info?: string;
  /** extinguisher lines: next refill date the user chose (undefined = default, invoice date + 12 months) */
  nextRefillDate?: string;
};

const label = (i: InvPickItem) => `${i.code} · ${i.name}`;
const GST_RATES = [0, 5, 12, 18, 28];

export type InvDocType = "tax_invoice" | "bill_of_supply";

/**
 * Invoice line editor with live GST totals. Posts JSON in hidden input "lines" and the bill type in "docType".
 * Without GST (bill of supply) hides the GST column and sends every line at 0%; switching back restores each line's rate.
 */
export function InvoiceLineEditor({ items, initial, initialDocType = "tax_invoice", lockDocType = false, invoiceDate, canSaveToItem = false }: {
  items: InvPickItem[]; initial: InvEditorLine[]; initialDocType?: InvDocType;
  /** the user may edit HSN on items: item lines with a changed HSN get "Also save to the item master" */
  canSaveToItem?: boolean;
  /** starting invoice date; the editor then follows the form's invoiceDate input */
  invoiceDate?: string;
  /** editing an issued bill: the type (and so the number series) cannot change */
  lockDocType?: boolean;
}) {
  const listId = useId();
  const [invDate, rootRef] = useFormInvoiceDate(invoiceDate ?? todayIST());
  const [docType, setDocType] = useState<InvDocType>(initialDocType);
  const noGst = docType === "bill_of_supply";
  const [lines, setLines] = useState<InvEditorLine[]>(
    initial.length ? initial : [{ orderLineId: null, itemId: null, description: "", uom: "Nos", qty: 1, rate: 0, gstRate: 18 }],
  );
  // a refused save (?err=, for example "this may be a repeat invoice") brings the lines back as typed (form-restore.tsx)
  useKeepOnError<{ lines: InvEditorLine[]; docType: InvDocType }>("invoice-lines", { lines, docType }, (saved) => {
    if (Array.isArray(saved?.lines) && saved.lines.length) setLines(saved.lines);
    if (!lockDocType && (saved?.docType === "tax_invoice" || saved?.docType === "bill_of_supply")) setDocType(saved.docType);
  });
  const byLabel = useMemo(() => new Map(items.map((i) => [label(i), i])), [items]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const isExt = (l: InvEditorLine) => isExtinguisherLine(l, l.itemId ? byId.get(l.itemId)?.ext : undefined);
  const set = (idx: number, patch: Partial<InvEditorLine>) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const pickText = (idx: number, text: string) => {
    const it = byLabel.get(text);
    const was = lines[idx];
    if (it) set(idx, { itemId: it.id, description: it.name, uom: it.uom, rate: it.rate || was.rate, gstRate: it.gstRate, ...(it.id !== was.itemId ? hsnFromItem(it.hsn) : {}) });
    else set(idx, { itemId: null, description: text, ...(was.itemId && was.hsnSource !== "typed" ? { hsn: "", hsnSource: null, hsnNote: null, hsnToItem: null } : {}) });
  };

  const valid = lines.filter((l) => l.description.trim() && l.qty > 0);
  const subtotal = round2(valid.reduce((s, l) => s + round2(l.qty * (l.rate || 0)), 0));
  const tax = noGst ? 0 : round2(valid.reduce((s, l) => s + (round2(l.qty * (l.rate || 0)) * l.gstRate) / 100, 0));
  const over = lines.some((l) => l.maxQty != null && l.qty > l.maxQty + 1e-6);

  return (
    <div className="space-y-3" ref={rootRef}>
      {lockDocType ? (
        <p className="text-sm text-ink-soft"><input type="hidden" name="docType" value={docType} />{noGst ? "Bill of supply, no GST on any line." : "Tax invoice, GST added on each line."} The bill type cannot change after it is issued.</p>
      ) : (
      <fieldset data-help="inv-doc-type" className="rounded-xl border border-line p-3">
        <legend className="px-1 text-sm font-semibold text-ink">Bill type</legend>
        <input type="hidden" name="docType" value={docType} />
        <div className="grid gap-2 sm:grid-cols-2">
          {([
            ["tax_invoice", "With GST", "Tax invoice, numbered on from the last Tally invoice (e.g. LBE/26-27/415). GST is added on each line."],
            ["bill_of_supply", "Without GST", "Bill of supply, LBE/BOS series. No GST on any line."],
          ] as const).map(([v, title, hint]) => (
            <label key={v} className={cx("flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm",
              docType === v ? "border-brand-500 bg-brand-50 dark:bg-brand-950/40" : "border-line hover:bg-muted")}>
              <input type="radio" name="docTypeChoice" value={v} checked={docType === v} onChange={() => setDocType(v)} className="mt-0.5" />
              <span><span className="block font-semibold text-ink">{title}</span><span className="block text-caption text-ink-soft">{hint}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      )}
      <datalist id={listId}>{items.map((i) => <option key={i.id} value={label(i)} />)}</datalist>
      <input type="hidden" name="lines" value={JSON.stringify(valid.map((l) => ({
        orderLineId: l.orderLineId, itemId: l.itemId, description: l.description.trim(), unit: l.uom.trim() || null, qty: l.qty, rate: l.rate || 0, gstRate: noGst ? 0 : l.gstRate,
        nextRefillDate: isExt(l) ? refillDateToPost(l.nextRefillDate) : null,
        ...hsnPayload(l, !!l.itemId, l.itemId ? byId.get(l.itemId)?.hsn : null, canSaveToItem),
      })))} />
      <div data-help="inv-lines"><LineItemsTable minWidth={1040} caption="Invoice lines">
        <thead>
          <tr>
            <th className="w-10">#</th>
            <th>Description</th>
            <th className="w-32">HSN/SAC</th>
            <th className={cx(li.num, "w-28")}>Qty</th>
            <th className="w-28">Unit</th>
            <th className={cx(li.num, "w-32")}>Rate (₹)</th>
            {!noGst && <th className={cx(li.num, "w-24")}>GST %</th>}
            <th className={cx(li.num, "w-32")}>Amount</th>
            <th className="w-12"><span className="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, idx) => {
            const it = l.itemId ? byId.get(l.itemId) : undefined;
            const amt = round2((l.qty || 0) * (l.rate || 0));
            const tooMuch = l.maxQty != null && l.qty > l.maxQty + 1e-6;
            return (
              <tr key={idx}>
                <td className="pt-2.5 text-ink-soft">{idx + 1}</td>
                <td>
                  {l.orderLineId ? (
                    <input className={li.input} value={l.description} maxLength={2000} aria-label={`Description, line ${idx + 1}`}
                      onChange={(e) => set(idx, { description: e.target.value })} />
                  ) : (
                    <input className={li.input} list={listId} value={it ? label(it) : l.description} aria-label={`Item or description, line ${idx + 1}`}
                      onChange={(e) => pickText(idx, e.target.value)} placeholder="Item code or name, or free text such as Transport" />
                  )}
                  {l.info && <span className="mt-0.5 block px-2 text-caption text-ink-soft">{l.info}</span>}
                  {isExt(l) && <NextRefillField value={l.nextRefillDate} invoiceDate={invDate} line={idx + 1} help={idx === lines.findIndex(isExt)} onChange={(v) => set(idx, { nextRefillDate: v })} />}
                </td>
                <td>
                  <HsnCell line={l} onChange={(p) => set(idx, p)} description={l.description} hasItem={!!l.itemId} itemHsn={it?.hsn} canSaveToItem={canSaveToItem} />
                </td>
                <td>
                  <input className={li.numInput} type="number" inputMode="decimal" step="any" min={0} max={l.maxQty} value={Number.isFinite(l.qty) ? l.qty : ""}
                    aria-label={`Quantity in ${l.uom}, line ${idx + 1}`} aria-invalid={tooMuch || undefined} onChange={(e) => set(idx, { qty: e.target.value === "" ? NaN : Number(e.target.value) })} />
                  {tooMuch && <span className="mt-0.5 block px-2 text-right text-caption text-danger" role="alert">Max {fmtQty(l.maxQty)}</span>}
                </td>
                <td>
                  <UnitCell value={l.uom} line={idx + 1} onChange={(u) => set(idx, { uom: u })} />
                </td>
                <td>
                  <input className={li.numInput} type="number" inputMode="decimal" step="any" min={0} value={Number.isFinite(l.rate) ? l.rate : ""}
                    aria-label={`Rate, line ${idx + 1}`} onChange={(e) => set(idx, { rate: e.target.value === "" ? NaN : Number(e.target.value) })} />
                </td>
                {!noGst && <td>
                  <select className={li.numInput} value={l.gstRate} aria-label={`GST rate, line ${idx + 1}`} onChange={(e) => set(idx, { gstRate: Number(e.target.value) })}>
                    {[...new Set([...GST_RATES, l.gstRate])].sort((a, b) => a - b).map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </td>}
                <td className={cx(li.num, "pt-2.5")}>{money(amt)}</td>
                <td>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))} aria-label={`Remove line ${idx + 1}`}>
                    <Trash2 className="icon-sm" aria-hidden />
                  </Button>
                </td>
              </tr>
            );
          })}
          {lines.length === 0 && (
            <tr><td colSpan={noGst ? 8 : 9} className="py-6 text-center text-ink-soft">No lines yet. Add a line to invoice.</td></tr>
          )}
        </tbody>
      </LineItemsTable></div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <Button type="button" variant="secondary" data-help="inv-add-line" onClick={() => setLines((ls) => [...ls, { orderLineId: null, itemId: null, description: "", uom: "Nos", qty: 1, rate: 0, gstRate: 18 }])}>
          <Plus className="icon-sm" aria-hidden /> Add line
        </Button>
        <div className="sm:w-72" aria-live="polite" data-help="inv-total">
          <MoneySummary taxable={subtotal} tax={tax} total={round2(subtotal + tax)} totalLabel={noGst ? "Bill total (no GST)" : "Invoice total"}
            note={noGst ? "Without GST: no GST is added. Lines with zero quantity are not billed." : "Lines with zero quantity are not invoiced."} />
        </div>
      </div>
      {over && <p className="text-sm text-danger" role="alert">Some quantities are more than what is left to invoice on the order.</p>}
    </div>
  );
}
