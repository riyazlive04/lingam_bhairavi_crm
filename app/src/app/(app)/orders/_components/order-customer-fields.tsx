"use client";
/**
 * Customer and GSTIN on the new customer order form (v10, client meeting 31 Dec 2026: "customer order received: PO
 * is important, part numbers, GST numbers"). Picking the customer shows the GSTIN from the customer master; when the
 * customer has none yet, the GSTIN can be typed here and is saved to the customer with the order (checked on the
 * server like the customer form). Blank is fine for an unregistered customer. Posts `customerId` and `customerGstin`.
 * Maintainer: Sirah Digital.
 */
import { useState } from "react";
import { Field, Input, Select } from "@/components/ui";

export type OrderCustomer = { id: number; name: string; city: string | null; gstin: string | null };

export function OrderCustomerFields({ customers, defaultCustomerId }: { customers: OrderCustomer[]; defaultCustomerId?: number }) {
  const [id, setId] = useState(defaultCustomerId ? String(defaultCustomerId) : "");
  const picked = customers.find((c) => String(c.id) === id);
  const saved = picked?.gstin?.trim() || "";
  return (
    <>
      <Field label="Customer" required>
        <Select name="customerId" required value={id} onChange={(e) => setId(e.target.value)} data-help="order-customer">
          <option value="" disabled>Select customer</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? ` (${c.city})` : ""}</option>)}
        </Select>
      </Field>
      {saved ? (
        <Field label="Customer GSTIN" hint="From the customer master. Change it on the customer if it is wrong.">
          <Input value={saved} readOnly aria-readonly className="bg-muted font-mono" data-help="order-gstin" />
        </Field>
      ) : (
        <Field label="Customer GSTIN" hint={picked ? "Not on this customer yet. Type it from the PO to save it to the customer, or leave blank if unregistered." : "Shows once you pick the customer."}>
          <Input key={id} name="customerGstin" maxLength={20} disabled={!picked} placeholder="e.g. 33AACCR9549J1ZZ" autoComplete="off"
            className="font-mono uppercase" data-help="order-gstin" />
        </Field>
      )}
    </>
  );
}
