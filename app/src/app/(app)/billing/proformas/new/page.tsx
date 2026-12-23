import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, items, salesOrderLines, salesOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canEditItemHsn, canWriteArea } from "@/lib/rbac";
import { prefillHsn } from "@/lib/hsn-server";
import { HsnFormField } from "@/components/hsn-cell";
import { addDays, fmtDate, money, qty, round2, todayIST } from "@/lib/format";
import { EmptyState, Field, Flash, Input, LinkButton, Select, Textarea } from "@/components/ui";
import { Callout, FormFooter, FormPage, FormSection, KeyValueGrid, LineItemsTable } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { createProforma } from "../actions";
import { SalespersonSelect } from "@/components/salesperson-select";
import { salespersonFromOrder, salespersonOptions } from "@/lib/salesperson-server";

export const metadata = { title: "New proforma invoice" };

/** Raise a proforma invoice from an order: the order lines are ticked and priced as ordered; ask for the full value or an advance percentage. */
export default async function NewProformaPage({ searchParams }: { searchParams: Promise<{ orderId?: string; err?: string }> }) {
  const user = await requireUser("billing", "proformas");
  const sp = await searchParams;
  if (!canWriteArea(user, "billing", "proformas")) {
    return <EmptyState title="You can view proforma invoices but not raise them" action={<LinkButton href="/billing/proformas">Back to proformas</LinkButton>} />;
  }
  const orderId = Number(sp.orderId) || 0;
  const db = await getDb();
  const [order] = orderId
    ? await db.select({ o: salesOrders, customerName: customers.name }).from(salesOrders)
      .innerJoin(customers, eq(customers.id, salesOrders.customerId)).where(eq(salesOrders.id, orderId))
    : [];
  if (!order) {
    return (
      <FormPage title="New proforma invoice" back={{ href: "/billing/proformas", label: "Proformas" }} notices={<Flash err={sp.err} />}>
        <EmptyState title="Open the order first" action={<LinkButton href="/orders">Go to orders</LinkButton>}>
          A proforma invoice is raised from an accepted order. Open the order and click Proforma invoice.
        </EmptyState>
      </FormPage>
    );
  }
  const o = order.o;
  const lines = (await db.select({ l: salesOrderLines, gstRate: items.gstRate, hsn: items.hsn }).from(salesOrderLines)
    .leftJoin(items, eq(items.id, salesOrderLines.itemId))
    .where(eq(salesOrderLines.orderId, o.id)).orderBy(asc(salesOrderLines.sortOrder), asc(salesOrderLines.id)))
    .filter((r) => r.l.deliveryStatus !== "cancelled");
  const today = todayIST();
  // v9: each line's HSN: the item's, else the same description used before, else the usual code (editable)
  const pre = await prefillHsn(db, lines.map(({ l }) => ({ itemId: l.itemId, description: l.description })));
  const hsnEdit = canEditItemHsn(user);
  const defaultSalesperson = await salespersonFromOrder(db, order.o.id); // v9: from the order
  const salespeople = await salespersonOptions(db, defaultSalesperson);
  const orderValue = round2(lines.reduce((s, r) => s + Number(r.l.qty) * Number(r.l.rate), 0));

  return (
    <FormPage title="New proforma invoice" width="wide" eyebrow={`Order ${o.number}`}
      subtitle="A proforma invoice asks the customer to pay, usually an advance with the PO, before the goods go out. It is not a tax invoice and does not count in receivables or GST."
      back={{ href: `/orders/${o.id}`, label: o.number }} notices={<Flash err={sp.err} />}>
      {o.status === "cancelled" ? (
        <Callout tone="warning">This order is cancelled, so a proforma invoice cannot be raised.</Callout>
      ) : (
        <form action={createProforma} className="space-y-4">
          <input type="hidden" name="orderId" value={o.id} />
          <FormSection title="Order" columns={1}>
            <KeyValueGrid columns={3} items={[
              ["Customer", order.customerName],
              ["Customer PO", o.customerPoNumber ? `${o.customerPoNumber}${o.customerPoDate ? ` dated ${fmtDate(o.customerPoDate)}` : ""}` : "Not given"],
              ["Order value before GST", money(orderValue)],
            ]} />
          </FormSection>

          <FormSection title="Proforma details">
            <Field label="Proforma date" required><Input type="date" name="proformaDate" defaultValue={today} required data-help="pi-date" /></Field>
            <Field label="Valid until" hint="Optional"><Input type="date" name="validUntil" defaultValue={addDays(today, 15)} min={today} /></Field>
            <SalespersonSelect options={salespeople} value={defaultSalesperson} />
            <Field label="Ask for" required hint="The proforma always shows every line and the full totals. An advance fills the Description with the amount to pay.">
              <Select name="billMode" defaultValue="percent" data-help="pi-bill-mode">
                <option value="percent">An advance, a percentage of the order</option>
                <option value="full">The full value</option>
              </Select>
            </Field>
            <Field label="Advance (%)" hint={`Used only for an advance. 30% of ${money(orderValue)} before GST is ${money(round2(orderValue * 0.3))}.`}>
              <Input type="number" name="billPct" defaultValue={30} min="0.01" max="100" step="0.01" inputMode="decimal" className="text-right" data-help="pi-bill-pct" />
            </Field>
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="advanceGst" className="mt-0.5 h-4 w-4" data-help="pi-advance-gst" />
              <span>Add GST to the advance <span className="block text-caption text-ink-soft">Leave it off to ask for the percentage of the value before GST, as on the usual proforma.</span></span>
            </label>
          </FormSection>

          <FormSection title="Lines from the order" columns={1} description="Untick a line to leave it out. Quantity, rate and GST rate can be changed for this proforma only.">
            <div data-help="pi-lines">
              <LineItemsTable minWidth={820} caption="Proforma lines">
                <thead>
                  <tr><th className="w-10">Use</th><th>Description</th><th className="w-32">HSN/SAC</th><th className="w-28 text-right">Quantity</th><th className="w-32 text-right">Rate (₹)</th><th className="w-24 text-right">GST %</th></tr>
                </thead>
                <tbody>
                  {lines.map(({ l, gstRate, hsn }, i) => (
                    <tr key={l.id}>
                      <td><input type="checkbox" name={`take_${l.id}`} defaultChecked aria-label={`Use ${l.description}`} className="h-4 w-4" /></td>
                      <td className="whitespace-normal">{l.description}<div className="text-caption text-ink-soft">Ordered {qty(l.qty)} {l.uom}</div></td>
                      <td>
                        <HsnFormField name={`hsn_${l.id}`} tickName={`hsnItem_${l.id}`} defaultValue={pre[i]?.hsn} source={pre[i]?.source} note={pre[i]?.note}
                          hasItem={l.itemId != null} itemHsn={hsn} canSaveToItem={hsnEdit} />
                      </td>
                      <td><Input type="number" name={`qty_${l.id}`} defaultValue={Number(l.qty)} min="0" max={Number(l.qty)} step="any" className="text-right" aria-label="Quantity" /></td>
                      <td><Input type="number" name={`rate_${l.id}`} defaultValue={Number(l.rate)} min="0" step="0.01" className="text-right" aria-label="Rate" /></td>
                      <td><Input type="number" name={`gst_${l.id}`} defaultValue={gstRate == null ? 18 : Number(gstRate)} min="0" max="28" step="0.01" className="text-right" aria-label="GST rate" /></td>
                    </tr>
                  ))}
                </tbody>
              </LineItemsTable>
            </div>
            {lines.length === 0 && <Callout tone="warning">This order has no lines to bill.</Callout>}
          </FormSection>

          <FormSection title="Description and terms">
            <Field label="Description" hint="Printed in the Description box. Leave it blank for an advance and it prints the advance line, for example: Advance payment as per the PO, 30% of payment: Rs 3,26,985.">
              <Textarea name="notes" maxLength={2000} placeholder="Leave blank to print the advance line" data-help="pi-description" />
            </Field>
            <Field label="Terms and conditions" hint={o.customerPoNumber ? `Printed after "Customer po no : ${o.customerPoNumber}"` : "Printed under Terms and Conditions"}>
              <Textarea name="terms" maxLength={2000} placeholder="For example: Balance before dispatch." />
            </Field>
          </FormSection>

          <FormFooter cancelHref={`/orders/${o.id}`} note="Totals with GST are worked out when you save.">
            <SubmitButton pendingText="Saving…" data-help="pi-save">Raise proforma invoice</SubmitButton>
          </FormFooter>
        </form>
      )}
    </FormPage>
  );
}
