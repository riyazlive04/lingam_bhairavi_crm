"use client";
import { useId, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, Select, cx } from "@/components/ui";
import { LineItemsTable, MoneySummary, li } from "@/components/patterns";
import { money, round2, todayIST } from "@/lib/format";
import { NextRefillField, isExtinguisherLine, refillDateToPost, useFormInvoiceDate } from "./next-refill";
import { PartyPicker } from "@/components/party-picker";
import { HsnCell, hsnFromItem, hsnPayload, type HsnFields } from "@/components/hsn-cell";
import { PaymentTermsField } from "./payment-terms-field";

/** ext: the item refills or supplies fire extinguishers (lines get an optional next refill date) */
export type CashPickItem = { id: number; code: string; name: string; uom: string; rate: number; ext?: boolean; hsn?: string | null };
type Line = HsnFields & { itemId: number | null; description: string; qty: number; unit: string; rate: number; nextRefillDate?: string };

const label = (i: CashPickItem) => `${i.code} · ${i.name}`;
const blank = (): Line => ({ itemId: null, description: "", qty: 1, unit: "Nos", rate: 0 });

/**
 * Who the cash bill is to (a customer from the master, or a walk-in buyer's typed name and phone) and its lines
 * (item master or free text, quantity, unit, cost). Posts "customerMode", "lines" (JSON) and the usual fields.
 */
export function CashBillEditor({ customers, items, paymentModes, initialCustomerId, canCreateCustomer = false, lookup = false, canSaveToItem = false }: {
  customers: { id: number; name: string; phone: string | null }[];
  items: CashPickItem[];
  paymentModes: readonly string[];
  initialCustomerId?: number;
  /** v9: "+ New customer" next to the customer list (people who may add customers) */
  canCreateCustomer?: boolean;
  /** v9: the GST lookup service is ready */
  lookup?: boolean;
  /** v9: the user may edit HSN on items */
  canSaveToItem?: boolean;
}) {
  const listId = useId();
  const unitList = useId();
  const [invDate, rootRef] = useFormInvoiceDate(todayIST());
  const [mode, setMode] = useState<"walk_in" | "existing">(initialCustomerId ? "existing" : "walk_in");
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [paidNow, setPaidNow] = useState(true);
  const byLabel = useMemo(() => new Map(items.map((i) => [label(i), i])), [items]);
  const set = (idx: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const pickText = (idx: number, text: string) => {
    const it = byLabel.get(text);
    const was = lines[idx];
    if (it) set(idx, { itemId: it.id, description: it.name, unit: it.uom || "Nos", rate: it.rate || was.rate, ...(it.id !== was.itemId ? hsnFromItem(it.hsn) : {}) });
    else set(idx, { itemId: null, description: text, ...(was.itemId && was.hsnSource !== "typed" ? { hsn: "", hsnSource: null, hsnNote: null, hsnToItem: null } : {}) });
  };
  const isExt = (l: Line) => isExtinguisherLine(l, l.itemId ? items.find((i) => i.id === l.itemId)?.ext : undefined);
  const valid = lines.filter((l) => l.description.trim() && l.qty > 0);
  const total = round2(valid.reduce((s, l) => s + round2(l.qty * (l.rate || 0)), 0));

  return (
    <div className="space-y-4" ref={rootRef}>
      <input type="hidden" name="customerMode" value={mode} />
      <input type="hidden" name="lines" value={JSON.stringify(valid.map((l) => ({
        itemId: l.itemId, description: l.description.trim(), qty: l.qty, unit: l.unit.trim() || "Nos", rate: l.rate || 0,
        nextRefillDate: isExt(l) ? refillDateToPost(l.nextRefillDate) : null,
        ...hsnPayload(l, !!l.itemId, l.itemId ? items.find((i) => i.id === l.itemId)?.hsn : null, canSaveToItem),
      })))} />

      <fieldset className="rounded-xl border border-line p-3" data-help="cb-customer-mode">
        <legend className="px-1 text-sm font-semibold text-ink">Bill to</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {([["walk_in", "Walk-in buyer", "Type their name and phone. No customer record is needed."], ["existing", "Customer from the list", "Billed to a customer already in the CRM."]] as const).map(([v, title, hint]) => (
            <label key={v} className={cx("flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm", mode === v ? "border-brand-500 bg-brand-50 dark:bg-brand-950/40" : "border-line hover:bg-muted")}>
              <input type="radio" name="customerModeChoice" value={v} checked={mode === v} onChange={() => setMode(v)} className="mt-0.5" />
              <span><span className="block font-semibold text-ink">{title}</span><span className="block text-caption text-ink-soft">{hint}</span></span>
            </label>
          ))}
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {mode === "walk_in" ? (
            <>
              <Field label="Name" required><Input name="walkInName" maxLength={160} required placeholder="For example: Ravi Kumar" data-help="cb-walkin-name" /></Field>
              <Field label="Contact no."><Input name="walkInPhone" maxLength={30} inputMode="tel" placeholder="For example: 98765 43210" data-help="cb-walkin-phone" /></Field>
            </>
          ) : (
            <PartyPicker
              kind="customer" label="Customer" name="customerId" required defaultValue={initialCustomerId ?? ""} placeholder="Select customer" dataHelp="cb-customer"
              options={customers.map((c) => ({ id: c.id, label: `${c.name}${c.phone ? ` (${c.phone})` : ""}` }))} optionLabel="phone"
              canCreate={canCreateCustomer} lookup={lookup} via="cash_bill" className="sm:col-span-2"
            />
          )}
        </div>
      </fieldset>

      <datalist id={listId}>{items.map((i) => <option key={i.id} value={label(i)} />)}</datalist>
      <datalist id={unitList}>{["Nos", "Set", "Kg", "Ltr", "Job", "Lot", "Mtr", "Pair"].map((u) => <option key={u} value={u} />)}</datalist>
      <div data-help="cb-lines"><LineItemsTable minWidth={840} caption="Cash bill lines">
        <thead>
          <tr>
            <th className="w-10">#</th>
            <th>Product / service</th>
            <th className="w-32">HSN/SAC</th>
            <th className={cx(li.num, "w-24")}>Quantity</th>
            <th className="w-24">Unit</th>
            <th className={cx(li.num, "w-32")}>Cost (₹)</th>
            <th className={cx(li.num, "w-32")}>Total</th>
            <th className="w-12"><span className="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, idx) => {
            const it = l.itemId ? items.find((i) => i.id === l.itemId) : undefined;
            return (
              <tr key={idx}>
                <td className="pt-2.5 text-ink-soft">{idx + 1}</td>
                <td>
                  <input className={li.input} list={listId} value={it ? label(it) : l.description} aria-label={`Product or service, line ${idx + 1}`}
                    onChange={(e) => pickText(idx, e.target.value)} placeholder="Item code or name, or type, for example ABC 6 kg refilling" />
                  {isExt(l) && <NextRefillField value={l.nextRefillDate} invoiceDate={invDate} line={idx + 1} help={idx === lines.findIndex(isExt)} onChange={(v) => set(idx, { nextRefillDate: v })} />}
                </td>
                <td>
                  <HsnCell line={l} onChange={(p) => set(idx, p)} description={l.description} hasItem={!!l.itemId} itemHsn={it?.hsn} canSaveToItem={canSaveToItem} />
                </td>
                <td>
                  <input className={li.numInput} type="number" inputMode="decimal" step="any" min={0} value={Number.isFinite(l.qty) ? l.qty : ""}
                    aria-label={`Quantity, line ${idx + 1}`} onChange={(e) => set(idx, { qty: e.target.value === "" ? NaN : Number(e.target.value) })} />
                </td>
                <td>
                  <input className={li.input} list={unitList} maxLength={20} value={l.unit} aria-label={`Unit, line ${idx + 1}`} onChange={(e) => set(idx, { unit: e.target.value })} />
                </td>
                <td>
                  <input className={li.numInput} type="number" inputMode="decimal" step="any" min={0} value={Number.isFinite(l.rate) ? l.rate : ""}
                    aria-label={`Cost, line ${idx + 1}`} onChange={(e) => set(idx, { rate: e.target.value === "" ? NaN : Number(e.target.value) })} />
                </td>
                <td className={cx(li.num, "pt-2.5")}>{money(round2((l.qty || 0) * (l.rate || 0)))}</td>
                <td>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))} aria-label={`Remove line ${idx + 1}`}>
                    <Trash2 className="icon-sm" aria-hidden />
                  </Button>
                </td>
              </tr>
            );
          })}
          {lines.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-ink-soft">No lines yet. Add a line.</td></tr>}
        </tbody>
      </LineItemsTable></div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <Button type="button" variant="secondary" onClick={() => setLines((ls) => [...ls, blank()])} data-help="cb-add-line">
          <Plus className="icon-sm" aria-hidden /> Add line
        </Button>
        <div className="sm:w-72" aria-live="polite">
          <MoneySummary taxable={total} tax={0} total={total} totalLabel="Cash bill total" note="No GST on a cash bill. Lines with zero quantity are not billed." />
        </div>
      </div>

      <fieldset className="rounded-xl border border-line p-3" data-help="cb-paid-now">
        <legend className="px-1 text-sm font-semibold text-ink">Payment</legend>
        <PaymentTermsField defaultValue="Cash" dueHint={false} className="mb-3 sm:max-w-sm" />
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" name="paidNow" checked={paidNow} onChange={(e) => setPaidNow(e.target.checked)} className="mt-1 icon-sm accent-brand-600" />
          <span>
            <span className="font-medium">Paid in full now</span>
            <span className="block text-caption text-ink-soft">Records the payment with the bill, so it does not show as outstanding. Untick it when they pay against the service later.</span>
          </span>
        </label>
        {paidNow && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <Field label="Paid by">
              <Select name="mode" defaultValue="cash">{paymentModes.map((m) => <option key={m} value={m}>{m === "upi" ? "UPI" : m[0].toUpperCase() + m.slice(1)}</option>)}</Select>
            </Field>
            <Field label="Reference" hint="UPI or cheque number, if any"><Input name="reference" maxLength={80} /></Field>
          </div>
        )}
      </fieldset>
    </div>
  );
}
