"use client";
/**
 * "Mode/Terms of payment" on the new invoice, cash bill and invoice edit forms. The team types it themselves: text,
 * a number or both ("Cash", "30 days", "50% advance, balance in 30 days"). The usual choices are offered as
 * suggestions only; nothing is filled in for them and nothing changes it afterwards (client, 26 Dec 2026).
 * Posts the text as `paymentTerms`; the print shows it exactly as typed. Maintainer: Sirah Digital.
 */
import { useId } from "react";
import { Field, Input } from "@/components/ui";
import { PAYMENT_TERMS_CHOICES, PAYMENT_TERMS_MAX, cleanTerms } from "@/lib/payment-terms";

export function PaymentTermsField({
  name = "paymentTerms", defaultValue, className, label = "Mode/Terms of payment",
}: {
  name?: string;
  /** saved text (edit) or a preset such as "Cash" on cash bills; blank on a new invoice */
  defaultValue?: string | null;
  className?: string;
  label?: string;
}) {
  const list = useId();
  return (
    <div className={className}>
      <Field label={label} hint="Type how and when the customer pays, for example: Cash, 30 days, 50% advance and balance in 30 days. Printed on the invoice exactly as typed.">
        <Input
          name={name} list={list} maxLength={PAYMENT_TERMS_MAX} defaultValue={cleanTerms(defaultValue) ?? ""}
          placeholder="For example: 30 days, Cash, 100% advance" autoComplete="off" data-help="inv-payment-terms"
        />
      </Field>
      <datalist id={list}>
        {PAYMENT_TERMS_CHOICES.map((c) => <option key={c} value={c} />)}
      </datalist>
    </div>
  );
}
