"use client";
/**
 * Optional "Next refill date" on extinguisher lines of the invoice and cash bill forms. It shows the invoice date
 * plus 12 months until the user changes it; only a changed date is sent (blank or untouched = the server works it
 * out: invoice date + 12 months, or the unit's own interval for units already in the refill tracker).
 */
import { useEffect, useRef, useState } from "react";
import { li } from "@/components/patterns";
import { cx } from "@/components/ui";
import { addMonths } from "@/lib/format";
import { extinguisherLine } from "@/lib/refill-invoice-match";

/** Tracks the form's "invoiceDate" input, so the default refill date follows the invoice date. */
export function useFormInvoiceDate(initial: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [date, setDate] = useState(initial);
  useEffect(() => {
    const el = ref.current?.closest("form")?.querySelector<HTMLInputElement>('input[name="invoiceDate"]');
    if (!el) return;
    const on = () => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) setDate(el.value); };
    on();
    el.addEventListener("input", on);
    el.addEventListener("change", on);
    return () => { el.removeEventListener("input", on); el.removeEventListener("change", on); };
  }, []);
  return [date, ref] as const;
}

/** A line refills or supplies extinguishers: the item is flagged by the server, or free text says so. */
export const isExtinguisherLine = (l: { itemId: number | null; description: string }, itemExt: boolean | undefined) =>
  l.itemId != null ? !!itemExt : !!extinguisherLine({ itemId: null, description: l.description });

export const defaultRefillDate = (invoiceDate: string) => (/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) ? addMonths(invoiceDate, 12) : "");

/** value: undefined = not changed (shows the default), "" = cleared, else the chosen date. */
export function NextRefillField({ value, invoiceDate, onChange, line, help = false }: {
  value: string | undefined; invoiceDate: string; onChange: (v: string) => void; line: number;
  /** carries the help-tour id (first extinguisher line only, ids are unique on a page) */
  help?: boolean;
}) {
  const fallback = defaultRefillDate(invoiceDate);
  const shown = value === undefined ? fallback : value;
  const early = !!shown && !!invoiceDate && shown <= invoiceDate;
  return (
    <label className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 text-caption text-ink-soft" data-help={help ? "inv-next-refill" : undefined}>
      <span>Next refill date</span>
      <input type="date" className={cx(li.input, "w-40")} value={shown} min={invoiceDate || undefined} aria-label={`Next refill date, line ${line}`}
        aria-invalid={early || undefined} onChange={(e) => onChange(e.target.value)} />
      <span className={early ? "text-danger" : "text-ink-faint"}>{early ? "Must be after the invoice date" : "Optional. Blank means 12 months after the invoice date."}</span>
    </label>
  );
}

/** What to post for a line: only a date the user changed. */
export const refillDateToPost = (value: string | undefined) => (value ? value : null);
