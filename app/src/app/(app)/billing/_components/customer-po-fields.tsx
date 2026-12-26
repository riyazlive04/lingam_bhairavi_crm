/**
 * Customer's PO number and date on the new invoice and invoice edit forms (v9, accounts: "not able to include the
 * customer PO manually"). Typed on a manual invoice; prefilled from the order on an order invoice and still editable.
 * Printed as "Buyer's Order No." and "Dated". Posts `customerPoNumber` and `customerPoDate`. Maintainer: Sirah Digital.
 */
import { Field, Input } from "@/components/ui";

export function CustomerPoFields({ number, date, fromOrder = false }: { number?: string | null; date?: string | null; fromOrder?: boolean }) {
  return (
    <>
      <Field label="Customer PO number" hint={fromOrder ? "From the order. Change it if this bill is against a different PO." : "Optional. Printed as Buyer's Order No. on the invoice."}>
        <Input name="customerPoNumber" maxLength={80} defaultValue={number ?? ""} placeholder="For example: PO/2026/0457" autoComplete="off" data-help="inv-customer-po" />
      </Field>
      <Field label="Customer PO date" hint="Printed beside the PO number.">
        <Input type="date" name="customerPoDate" defaultValue={date ?? ""} data-help="inv-customer-po-date" />
      </Field>
    </>
  );
}
