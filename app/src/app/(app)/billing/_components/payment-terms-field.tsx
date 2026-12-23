"use client";
/**
 * "Mode/Terms of payment" on the new invoice, cash bill and invoice edit forms (choices in lib/payment-terms).
 * Posts the chosen text as `paymentTerms`. Until the person changes it, it follows the customer picked on the same
 * form (the customer select's options carry data-days). Maintainer: Sirah Digital.
 */
import { useEffect, useRef, useState } from "react";
import { Field, Input, Select } from "@/components/ui";
import { PAYMENT_TERMS_CHOICES, PAYMENT_TERMS_MAX, cleanTerms, daysFromTerms, isListedTerms, termsFromDays } from "@/lib/payment-terms";
import { addDays } from "@/lib/format";

const OTHER = "__other";
const asChoice = (t: string) => isListedTerms(t) || daysFromTerms(t) != null;

export function PaymentTermsField({
  name = "paymentTerms", defaultValue, defaultDays, followCustomer, dueHint = true, className, label = "Mode/Terms of payment", fillDueDate = false,
}: {
  name?: string;
  /** saved text (edit) or a preset; wins over defaultDays */
  defaultValue?: string | null;
  /** the customer's credit days, used when there is no saved text */
  defaultDays?: number | null;
  /** name of the customer select on the same form to follow until the person picks terms here */
  followCustomer?: string;
  /** say how an "N days" choice sets the due date */
  dueHint?: boolean;
  className?: string;
  label?: string;
  /** the form's due date is required (invoice edit): picking "N days" fills it with the invoice date plus N */
  fillDueDate?: boolean;
}) {
  const start = cleanTerms(defaultValue) ?? termsFromDays(defaultDays ?? 30);
  const [text, setText] = useState(start);
  const [other, setOther] = useState(!asChoice(start));
  const touched = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!followCustomer) return;
    const form = box.current?.closest("form");
    if (!form) return;
    const onChange = (e: Event) => {
      const t = e.target;
      if (touched.current || !(t instanceof HTMLSelectElement) || t.name !== followCustomer) return;
      const days = t.selectedOptions[0]?.dataset.days;
      if (days === undefined || days === "") return;
      setText(termsFromDays(Number(days)));
      setOther(false);
    };
    form.addEventListener("change", onChange);
    return () => form.removeEventListener("change", onChange);
  }, [followCustomer]);

  const listed = [...PAYMENT_TERMS_CHOICES] as string[];
  if (!other && !listed.includes(text)) listed.push(text); // e.g. a customer on 21 days credit
  const n = daysFromTerms(text);
  const hint = dueHint && n != null
    ? fillDueDate
      ? "Picking a number of days sets the due date from the invoice date"
      : `Due date: ${n === 0 ? "the invoice date" : `${n} days from the invoice date`}, unless you type a due date`
    : "Printed on the invoice";
  return (
    <div ref={box} className={className}>
      <Field label={label} hint={hint}>
        <Select
          value={other ? OTHER : text} data-help="inv-payment-terms"
          onChange={(e) => {
            touched.current = true;
            if (e.target.value === OTHER) { setOther(true); if (asChoice(text)) setText(""); }
            else {
              setOther(false); setText(e.target.value);
              const days = daysFromTerms(e.target.value);
              const form = box.current?.closest("form");
              const inv = form?.elements.namedItem("invoiceDate"), due = form?.elements.namedItem("dueDate");
              if (fillDueDate && days != null && inv instanceof HTMLInputElement && due instanceof HTMLInputElement && /^\d{4}-\d{2}-\d{2}$/.test(inv.value)) {
                due.value = addDays(inv.value, days);
              }
            }
          }}
        >
          {listed.map((c) => <option key={c} value={c}>{c}</option>)}
          <option value={OTHER}>Other</option>
        </Select>
      </Field>
      {other && (
        <Input
          className="mt-2" value={text} maxLength={PAYMENT_TERMS_MAX} placeholder="For example: 50% advance, balance in 30 days" aria-label="Other terms of payment"
          onChange={(e) => { touched.current = true; setText(e.target.value); }} data-help="inv-payment-terms-other"
        />
      )}
      <input type="hidden" name={name} value={text} />
    </div>
  );
}
