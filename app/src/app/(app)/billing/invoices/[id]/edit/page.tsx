import { notFound, redirect } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, items, salesInvoiceLines, salesInvoices, salesOrderLines, salesOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWriteArea } from "@/lib/rbac";
import { qty, round2 } from "@/lib/format";
import { canEditItemHsn } from "@/lib/rbac";
import { lineHsn } from "@/lib/hsn";
import { PaymentTermsField } from "../../../_components/payment-terms-field";
import { CustomerPoFields } from "../../../_components/customer-po-fields";
import { isExtinguisherItem } from "@/lib/refill-invoice-match";
import { creditedQtyByOrderLine } from "@/lib/returns";
import { Field, Flash, Input, LinkButton, Textarea } from "@/components/ui";
import { Callout, FormFooter, FormPage, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { saveInvoiceEdit } from "../../../actions";
import { invoiceEditBlockerFor, invoicePo, lineUnit, pendingEditRequest } from "../../../_lib/invoice-edit-server";
import { InvoiceLineEditor, type InvEditorLine, type InvPickItem } from "../../../_components/invoice-line-editor";
import { SalespersonSelect } from "@/components/salesperson-select";
import { salespersonOptions } from "@/lib/salesperson-server";

export const metadata = { title: "Edit invoice" };

/** v8: edit an issued invoice. The owner saves after a popup; anyone else sends the change to the owner with a reason. */
export default async function EditInvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("billing", "invoices");
  const { id } = await params;
  const sp = await searchParams;
  const invoiceId = Number(id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) notFound();
  const back = `/billing/invoices/${invoiceId}`;
  if (!canWriteArea(user, "billing", "invoices")) redirect(`${back}?err=${encodeURIComponent("You do not have permission to change invoices")}`);
  const db = await getDb();
  const [row] = await db.select({ inv: salesInvoices, customer: customers.name, orderPo: salesOrders.customerPoNumber, orderPoDate: salesOrders.customerPoDate }).from(salesInvoices)
    .innerJoin(customers, eq(customers.id, salesInvoices.customerId)).leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId)).where(eq(salesInvoices.id, invoiceId));
  if (!row) notFound();
  const { inv } = row;
  const po = invoicePo(inv, { number: row.orderPo, date: row.orderPoDate });
  const isOwner = user.role === "admin";
  const [blocker, waiting, salespeople] = await Promise.all([invoiceEditBlockerFor(db, invoiceId), pendingEditRequest(db, invoiceId), salespersonOptions(db, inv.salespersonId)]);

  const lines = await db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId)).orderBy(asc(salesInvoiceLines.id));
  const itemRows = await db.select({ id: items.id, code: items.code, name: items.name, uom: items.uom, system: items.system, groupName: items.groupName, size: items.size, make: items.make, gstRate: items.gstRate, lastSaleRate: items.lastSaleRate, listPrice: items.listPrice, hsn: items.hsn })
    .from(items).where(eq(items.active, true)).orderBy(asc(items.code));
  const pick: InvPickItem[] = itemRows.map((i) => ({ id: i.id, code: i.code, name: i.name, uom: i.uom, gstRate: Number(i.gstRate), rate: Number(i.lastSaleRate ?? i.listPrice ?? 0), ext: isExtinguisherItem(i), hsn: i.hsn }));
  const uomOf = new Map(itemRows.map((i) => [i.id, i.uom]));
  const hsnOf = new Map(itemRows.map((i) => [i.id, i.hsn]));
  const olIds = lines.map((l) => l.orderLineId).filter((v): v is number => v != null);
  const ols = olIds.length ? await db.select().from(salesOrderLines).where(inArray(salesOrderLines.id, olIds)) : [];
  const olMap = new Map(ols.map((l) => [l.id, l]));
  const credited = await creditedQtyByOrderLine(db, olIds);
  const mine = new Map<number, number>();
  for (const l of lines) if (l.orderLineId) mine.set(l.orderLineId, (mine.get(l.orderLineId) ?? 0) + Number(l.qty));
  const initial: InvEditorLine[] = lines.map((l) => {
    const ol = l.orderLineId ? olMap.get(l.orderLineId) : undefined;
    const room = ol ? round2(Number(ol.qty) + (credited.get(ol.id) ?? 0) - Number(ol.invoicedQty) + (mine.get(ol.id) ?? 0)) : undefined;
    // v9: the line's saved HSN, else its item's (what the print shows)
    const hsn = lineHsn(l.hsn, l.itemId ? hsnOf.get(l.itemId) : null);
    return {
      hsn, hsnSource: hsn ? (l.hsn ? "typed" : "item") : null,
      orderLineId: l.orderLineId, itemId: l.itemId, description: l.description, uom: lineUnit(l.unit, ol?.uom, l.itemId ? uomOf.get(l.itemId) : null),
      qty: Number(l.qty), rate: Number(l.rate), gstRate: Number(l.gstRate), maxQty: room, nextRefillDate: l.nextRefillDate ?? undefined,
      info: ol ? `Ordered ${qty(ol.qty)} · delivered ${qty(ol.deliveredQty)} · up to ${qty(room ?? 0)} ${ol.uom} on this invoice` : undefined,
    };
  });

  const stop = blocker ?? (waiting ? "A change to this invoice is already waiting for the owner. Wait for the decision before sending another." : null);
  return (
    <FormPage title={`Edit ${inv.number}`} subtitle={`${row.customer}. The number and bill type stay the same.`} back={{ href: back, label: inv.number }} width="wide"
      notices={<><Flash err={sp.err} />
        {!stop && (isOwner
          ? <Callout tone="info">As the owner your change is saved straight away after you confirm. It is kept in the invoice history with your name.</Callout>
          : <Callout tone="info" title="The owner approves invoice changes">Your change is sent to the owner with your reason. The invoice stays as it is until they approve.</Callout>)}</>}>
      {stop ? (
        <Callout tone="warning" title="This invoice cannot be edited now" action={<LinkButton size="sm" variant="secondary" href={back}>Back to the invoice</LinkButton>}>{stop}.</Callout>
      ) : (
        <form action={saveInvoiceEdit} className="space-y-4" data-help="inv-edit-form">
          <input type="hidden" name="invoiceId" value={inv.id} />
          <FormSection title="Dates, terms, customer PO and notes">
            <Field label="Invoice date" required><Input type="date" name="invoiceDate" required defaultValue={inv.invoiceDate} /></Field>
            <Field label="Due date" required><Input type="date" name="dueDate" required defaultValue={inv.dueDate} /></Field>
            <PaymentTermsField defaultValue={inv.paymentTerms} />
            <SalespersonSelect options={salespeople} value={inv.salespersonId} hint="Optional. Saved straight away, the owner does not need to approve it" />
            <CustomerPoFields number={po.number} date={po.date} fromOrder={!!inv.orderId && !inv.customerPoNumber && !!po.number} />
            <Field label="Notes and terms" className="sm:col-span-2"><Textarea name="notes" maxLength={4000} defaultValue={inv.notes ?? ""} /></Field>
          </FormSection>
          <FormSection title="Lines" columns={1} description="Change quantities, rates or GST, add or remove lines. Order lines cannot go beyond what was ordered.">
            <InvoiceLineEditor items={pick} initial={initial} invoiceDate={inv.invoiceDate} initialDocType={inv.docType === "bill_of_supply" ? "bill_of_supply" : "tax_invoice"} lockDocType canSaveToItem={canEditItemHsn(user)} />
          </FormSection>
          <FormSection title="Why" columns={1}>
            <Field label="Reason for the change" required={!isOwner} hint={isOwner ? "Optional for the owner, kept in the history." : "The owner sees this with your name and decides."}>
              <Input name="reason" data-help="inv-edit-reason" minLength={isOwner ? undefined : 5} maxLength={500} required={!isOwner} placeholder="For example: rate entered wrong, customer asked for a different due date" />
            </Field>
          </FormSection>
          <FormFooter cancelHref={back}>
            <SubmitButton data-help="inv-edit-save" pendingText={isOwner ? "Saving…" : "Sending…"}
              confirm={isOwner ? `Save these changes to invoice ${inv.number}? Totals, order invoiced quantities and price history are updated.` : undefined}>
              {isOwner ? "Save changes" : "Send to the owner"}
            </SubmitButton>
          </FormFooter>
        </form>
      )}
    </FormPage>
  );
}
