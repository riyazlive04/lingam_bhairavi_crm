"use client";
/**
 * On the manual "New invoice" form: once a customer is picked, list that customer's orders that still have something
 * to invoice, with a link to invoice against the order instead (so the order's invoiced quantities and status update).
 * Follows the customer select on the same form, like PaymentTermsField. Maintainer: Sirah Digital.
 */
import { useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { Callout } from "@/components/patterns/blocks";
import { fmtDate, money } from "@/lib/format";

export type OpenOrder = { id: number; customerId: number; number: string; orderDate: string; customerPoNumber: string | null; total: number; status: string };

export function CustomerOpenOrders({ orders, customerField = "customerId", initialCustomer }: {
  orders: OpenOrder[];
  /** name of the customer select on the same form */
  customerField?: string;
  initialCustomer?: number;
}) {
  const [customer, setCustomer] = useState<number | undefined>(initialCustomer);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const read = (el: Element | null) => {
      if (el instanceof HTMLSelectElement || el instanceof HTMLInputElement) setCustomer(Number(el.value) || undefined);
    };
    read(form.elements.namedItem(customerField) as Element | null);
    const onChange = (e: Event) => {
      const t = e.target as Element | null;
      if (t && "name" in t && (t as HTMLInputElement).name === customerField) read(t);
    };
    form.addEventListener("change", onChange);
    form.addEventListener("input", onChange);
    return () => { form.removeEventListener("change", onChange); form.removeEventListener("input", onChange); };
  }, [customerField]);

  const mine = customer ? orders.filter((o) => o.customerId === customer) : [];
  return (
    <div ref={box} className="sm:col-span-2 empty:hidden">
      {mine.length > 0 && (
        <Callout tone="warning" title={mine.length === 1 ? "This customer has an order to invoice" : `This customer has ${mine.length} orders to invoice`}>
          <p className="mb-2">Invoice against the order so the order shows it as billed. A manual invoice is not linked to any order.</p>
          <ul className="space-y-1">
            {mine.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium">{o.number}</span>
                <span className="text-sm opacity-80">
                  {fmtDate(o.orderDate)}{o.customerPoNumber ? ` · PO ${o.customerPoNumber}` : ""} · {money(o.total)} · {o.status}
                </span>
                <Link href={`/billing/invoices/new?orderId=${o.id}`} className="text-sm font-medium underline underline-offset-2">Invoice this order</Link>
              </li>
            ))}
          </ul>
        </Callout>
      )}
    </div>
  );
}
