"use client";
import { useState } from "react";
import Link from "@/components/link";
import { Plus, Split, Trash2 } from "lucide-react";
import { Button, Field, Input, Select, Textarea, buttonClass, cx } from "@/components/ui";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";

/** A cost target offered on the form (lib/expense-targets-server bookableTargets). */
export type TargetOpt = { key: string; label: string };
type Row = { key: number; label: string; amount: string };
const OVERHEAD: TargetOpt = { key: "overhead", label: "Office / general overhead" };
export type VoucherInitial = {
  id?: number;
  date: string;
  category: string;
  amount: string;
  paidTo: string;
  billRef: string;
  description: string;
  allocations: { target: string; amount: number }[];
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n);
/** Phone-friendly controls: 44px tall, 16px text so iOS does not zoom in. */
const big = "h-11 text-base sm:h-9.5 sm:text-sm";

/**
 * Mobile-first expense voucher. Each share goes to one cost target (project, supply order, AMC contract,
 * service call) or to office overhead; type to search the list. Manual shares or an equal split.
 */
export function VoucherForm({
  action, targets, categories, initial, maxDate, cancelHref, stickyFooter = true, presetTarget, note,
}: {
  action: (fd: FormData) => Promise<void>;
  targets: TargetOpt[];
  /** target the form was opened from (kept when the save fails) */
  presetTarget?: string;
  /** shown above the target rows, e.g. why an order's expense goes to its project */
  note?: string;
  categories: Record<string, string>;
  initial: VoucherInitial;
  maxDate: string;
  cancelHref?: string;
  /** Turn off on pages that already have a fixed phone action bar. */
  stickyFooter?: boolean;
}) {
  const [amount, setAmount] = useState(initial.amount);
  const options = [...targets, OVERHEAD];
  const keyOf = new Map(options.map((o) => [o.label, o.key]));
  const labelOf = new Map(options.map((o) => [o.key, o.label]));
  const [rows, setRows] = useState<Row[]>(() =>
    initial.allocations.length
      ? initial.allocations.map((a, i) => ({ key: i + 1, label: labelOf.get(a.target) ?? "", amount: a.amount ? String(a.amount) : "" }))
      : [{ key: 1, label: "", amount: "" }],
  );
  const [nextKey, setNextKey] = useState(rows.length + 1);

  const total = Number(amount) || 0;
  const active = rows.filter((r) => r.label.trim()).map((r) => ({ ...r, target: keyOf.get(r.label) ?? "" }));
  const unknown = active.some((r) => !r.target);
  // a single project row with a blank amount takes the full voucher amount
  const effective = active.length === 1 && !active[0].amount ? [{ ...active[0], amount: String(total) }] : active;
  const allocated = r2(effective.reduce((s, r) => s + (Number(r.amount) || 0), 0));
  const diff = r2(total - allocated);
  const dupes = new Set(active.map((r) => r.target)).size !== active.length;
  const mismatch = active.length > 0 && Math.abs(diff) > 0.01;
  const payload = JSON.stringify(effective.map((r) => ({ target: r.target, amount: r2(Number(r.amount) || 0) })));
  const blocked = mismatch || dupes || unknown || !total;

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => { setRows((rs) => [...rs, { key: nextKey, label: "", amount: "" }]); setNextKey((k) => k + 1); };
  const removeRow = (key: number) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : [{ key: nextKey, label: "", amount: "" }]));
  const splitEqually = () => {
    const sel = rows.filter((r) => r.label.trim());
    if (!sel.length || !total) return;
    const paise = Math.round(total * 100);
    const base = Math.floor(paise / sel.length);
    let extra = paise - base * sel.length; // distribute leftover paise to the first rows
    const amounts = new Map<number, string>();
    for (const r of sel) {
      const p = base + (extra > 0 ? 1 : 0);
      if (extra > 0) extra--;
      amounts.set(r.key, (p / 100).toFixed(2));
    }
    setRows((rs) => rs.map((r) => (amounts.has(r.key) ? { ...r, amount: amounts.get(r.key)! } : r)));
  };

  const status = unknown
    ? "Pick each cost target from the list as you type."
    : dupes
    ? "The same cost target is selected twice."
    : mismatch
      ? `Allocated ${inr(allocated)} of ${inr(total)}: ${diff > 0 ? `${inr(diff)} left to allocate` : `${inr(-diff)} too much`}.`
      : active.length > 0
        ? `Allocated ${inr(allocated)} across ${active.length} cost target${active.length === 1 ? "" : "s"}.`
        : total ? "Not charged to anything, so it counts as office overhead." : "Enter the amount to submit.";

  return (
    <form action={action} className="space-y-4">
      {initial.id && <input type="hidden" name="voucherId" value={initial.id} />}
      <input type="hidden" name="allocations" value={payload} />
      {presetTarget && <input type="hidden" name="presetTarget" value={presetTarget} />}

      <FormSection title="Voucher" description="What was spent, when and on what.">
        <Field label="Amount (₹)" required className="sm:col-span-2">
          <Input
            data-help="expense-amount" type="number" name="amount" required min={0.01} step="0.01" inputMode="decimal"
            value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 text-xl font-semibold tabular-nums" placeholder="0.00"
          />
        </Field>
        <Field label="Date" required>
          <Input data-help="expense-date" type="date" name="date" required defaultValue={initial.date} max={maxDate} className={big} />
        </Field>
        <Field label="Category" required>
          <Select data-help="expense-category" name="category" required defaultValue={initial.category} className={big}>
            <option value="" disabled>Select a category</option>
            {Object.entries(categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Paid to">
          <Input data-help="expense-paid-to" name="paidTo" maxLength={120} defaultValue={initial.paidTo} placeholder="e.g. HP petrol bunk, Sri Lodge" className={big} />
        </Field>
        <Field label="Bill or receipt no.">
          <Input data-help="expense-bill-ref" name="billRef" maxLength={80} defaultValue={initial.billRef} className={big} />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea data-help="expense-description" name="description" rows={2} maxLength={1000} defaultValue={initial.description} className="text-base sm:text-sm"
            placeholder="Purpose, e.g. site visit to ABC Foods and XYZ Pharma, 64 km" />
        </Field>
      </FormSection>

      <FormSection title="Charge to" columns={1}
        description="Type to find the project, order, AMC contract or service call this expense is for. One trip for two sites? Add both and tap Split equally, or type each share. Leave it empty for office overhead.">
        {note && <p data-help="expense-target-note" className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">{note}</p>}
        <datalist id="expense-targets">{options.map((o) => <option key={o.key} value={o.label} />)}</datalist>
        <ul className="space-y-3">
          {rows.map((r, i) => (
            <li key={r.key} className="grid grid-cols-[1fr_auto] gap-2 rounded-xl border border-line bg-surface-2 p-2 sm:grid-cols-[1fr_10rem_auto] sm:border-0 sm:bg-transparent sm:p-0">
              <Input
                aria-label={`Cost target ${i + 1}`}
                data-help={i < 2 ? `expense-project-${i + 1}` : undefined}
                list="expense-targets"
                value={r.label}
                onChange={(e) => update(r.key, { label: e.target.value })}
                placeholder="Search project, order, AMC or service call"
                aria-invalid={r.label.trim() !== "" && !keyOf.has(r.label) ? true : undefined}
                className={cx("col-span-2 sm:col-span-1", big, r.label.trim() !== "" && !keyOf.has(r.label) && "border-danger")}
              />
              <Input
                aria-label={`Amount for cost target ${i + 1}`}
                data-help={i < 2 ? `expense-project-amount-${i + 1}` : undefined}
                type="number" min={0} step="0.01" inputMode="decimal"
                placeholder={active.length === 1 && r.label.trim() ? String(total || "") : "0.00"}
                value={r.amount}
                onChange={(e) => update(r.key, { amount: e.target.value })}
                className={cx("text-right tabular-nums", big)}
              />
              <Button type="button" variant="ghost" onClick={() => removeRow(r.key)} aria-label={`Remove row ${i + 1}`} className="h-11 w-11 px-0 sm:h-9.5 sm:w-9.5">
                <Trash2 className="icon-sm" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button data-help="expense-add-project" type="button" variant="secondary" onClick={addRow} disabled={rows.length >= 20} className="h-11 sm:h-8">
            <Plus className="icon-sm" aria-hidden /> Add another
          </Button>
          <Button data-help="expense-split-equally" type="button" variant="secondary" onClick={splitEqually} disabled={active.length < 1 || !total} className="h-11 sm:h-8">
            <Split className="icon-sm" aria-hidden /> Split equally
          </Button>
        </div>
      </FormSection>

      <FormFooter
        sticky={stickyFooter}
        note={<span data-help="expense-allocation-status" aria-live="polite" className={cx((mismatch || dupes) && "font-medium text-danger")}>{status}</span>}
      >
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          {cancelHref && <Link href={cancelHref} className={buttonClass("ghost", "md", "max-sm:hidden")}>Cancel</Link>}
          {!initial.id && (
            <SubmitButton data-help="expense-submit-another" variant="secondary" name="next" value="new" disabled={blocked} pendingText="Submitting…" className="max-sm:order-2 max-sm:h-11">
              Submit and add another
            </SubmitButton>
          )}
          <SubmitButton data-help="expense-submit" disabled={blocked} pendingText={initial.id ? "Saving…" : "Submitting…"} className="max-sm:order-1 max-sm:h-11 max-sm:text-base">
            {initial.id ? "Save changes" : "Submit voucher"}
          </SubmitButton>
        </div>
      </FormFooter>
    </form>
  );
}
