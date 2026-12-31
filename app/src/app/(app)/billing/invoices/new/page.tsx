import { redirect } from "next/navigation";
import { getActiveCompany } from "@/lib/active-company";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { amcContracts, customers, items, projects, salesInvoices, salesOrderLines, salesOrders, serviceCalls } from "@/db/schema";
import { billingSchedule, nextBillablePeriod } from "@/lib/amc";
import { amcPeriodInvoices } from "@/lib/amc-billing";
import { requireUser } from "@/lib/auth";
import { canEditItemHsn, canWrite } from "@/lib/rbac";
import { prefillHsn } from "@/lib/hsn-server";
import { gstLookupReady } from "@/lib/gst-lookup";
import { PartyPicker } from "@/components/party-picker";
import { PaymentTermsField } from "../../_components/payment-terms-field";
import { CustomerPoFields } from "../../_components/customer-po-fields";
import { CustomerOpenOrders, type OpenOrder } from "../../_components/customer-open-orders";
import { addDays, fmtDate, fmtDateTime, money, qty, round2, todayIST } from "@/lib/format";
import { DUPLICATE_CONFIRM_FIELD, DUPLICATE_CONFIRM_LABEL, duplicateDocLabel } from "@/lib/billing-duplicates";
import { isExtinguisherItem } from "@/lib/refill-invoice-match";
import { Field, Flash, Input, LinkButton, Select, Textarea } from "@/components/ui";
import { Callout, FormFooter, FormPage, FormSection, KeyValueGrid } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { checkSalesTallyDuplicates } from "../../tally-check-actions";
import { TallyDuplicateGuard } from "@/components/tally-duplicate-guard";
import { creditedQtyByOrderLine } from "@/lib/returns";
import { InvoiceLineEditor, type InvEditorLine, type InvPickItem } from "../../_components/invoice-line-editor";
import { defaultInvoiceQty } from "@/lib/invoice-readiness";
import { orderInvoiceReadiness, pendingEarlyInvoiceRequest } from "@/lib/invoice-readiness-server";
import { createInvoice, requestEarlyInvoice } from "../../actions";
import { SalespersonSelect } from "@/components/salesperson-select";
import { salespersonFromOrder, salespersonOptions } from "@/lib/salesperson-server";

export const metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ orderId?: string; customerId?: string; amcId?: string; amcPeriod?: string; serviceCallId?: string; type?: string; err?: string; dup?: string }> }) {
  const user = await requireUser("billing", "invoices");
  const company = await getActiveCompany(user); // v7: active company
  if (!canWrite(user, "billing")) redirect("/billing/invoices?err=" + encodeURIComponent("You do not have permission to create invoices"));
  const sp = await searchParams;
  const db = await getDb();
  const today = todayIST();

  const itemRows = await db.select({ id: items.id, code: items.code, name: items.name, uom: items.uom, system: items.system, groupName: items.groupName, size: items.size, make: items.make, gstRate: items.gstRate, lastSaleRate: items.lastSaleRate, listPrice: items.listPrice, hsn: items.hsn })
    .from(items).where(eq(items.active, true)).orderBy(asc(items.code));
  const pick: InvPickItem[] = itemRows.map((i) => ({ id: i.id, code: i.code, name: i.name, uom: i.uom, gstRate: Number(i.gstRate), rate: Number(i.lastSaleRate ?? i.listPrice ?? 0), ext: isExtinguisherItem(i), hsn: i.hsn }));
  const gstOf = new Map(itemRows.map((i) => [i.id, Number(i.gstRate)]));

  const orderId = Number(sp.orderId) || undefined;
  let order: { o: typeof salesOrders.$inferSelect; c: typeof customers.$inferSelect; projectName: string | null } | undefined;
  let initial: InvEditorLine[] = [];
  let readiness: Awaited<ReturnType<typeof orderInvoiceReadiness>> = null;
  if (orderId) {
    [order] = await db.select({ o: salesOrders, c: customers, projectName: projects.name }).from(salesOrders)
      .innerJoin(customers, eq(customers.id, salesOrders.customerId)).leftJoin(projects, eq(projects.id, salesOrders.projectId))
      .where(eq(salesOrders.id, orderId));
    if (order) {
      readiness = await orderInvoiceReadiness(db, order.o.id);
      const ready = readiness?.ready ?? true;
      const ol = await db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, orderId)).orderBy(asc(salesOrderLines.sortOrder));
      // credit notes give back invoiceable qty (replacements); returned goods no longer count as delivered
      const credited = await creditedQtyByOrderLine(db, ol.map((l) => l.id));
      const roomOf = (l: (typeof ol)[number]) => round2(Number(l.qty) + (credited.get(l.id) ?? 0) - Number(l.invoicedQty));
      initial = ol
        .filter((l) => l.deliveryStatus !== "cancelled" && roomOf(l) > 1e-6)
        .map((l) => {
          const room = roomOf(l);
          const cr = credited.get(l.id) ?? 0;
          // goods: delivered less invoiced; erection, labour and service lines (no item) come with the goods once delivered
          const def = defaultInvoiceQty(l, room, cr, ready);
          return {
            orderLineId: l.id, itemId: l.itemId, description: l.description, uom: l.uom, qty: def, rate: Number(l.rate),
            gstRate: l.itemId ? gstOf.get(l.itemId) ?? 18 : 18, maxQty: room,
            info: `Ordered ${qty(l.qty)} · delivered ${qty(l.deliveredQty)}${Number(l.returnedQty) ? ` · returned ${qty(l.returnedQty)}` : ""} · invoiced ${qty(l.invoicedQty)}${cr ? ` · credited ${qty(cr)}` : ""} ${l.uom}`,
          };
        });
    }
  }

  // v9: an invoice is credited to its order's salesperson (an AMC invoice: the contract's)
  const defaultSalesperson = order ? await salespersonFromOrder(db, order.o.id)
    : sp.amcId ? (await db.select({ sp: amcContracts.salespersonId }).from(amcContracts).where(eq(amcContracts.id, Number(sp.amcId) || 0)))[0]?.sp ?? null : null;
  const salespeople = await salespersonOptions(db, defaultSalesperson);

  // AMC billing and chargeable service calls link here with ?customerId=&amcId= or ?customerId=&serviceCallId=
  const presetCustomer = !order ? Number(sp.customerId) || undefined : undefined;
  let serviceCallId: number | undefined;
  let amcId: number | undefined;
  let amcPeriod: number | undefined;
  const linkNotes: string[] = [];
  if (presetCustomer && sp.amcId) {
    const [k] = await db.select().from(amcContracts).where(eq(amcContracts.id, Number(sp.amcId) || 0));
    if (!k || k.customerId !== presetCustomer) linkNotes.push("That AMC contract does not belong to this customer, so no AMC line was added.");
    else if (k.status === "cancelled") linkNotes.push(`AMC ${k.number} is cancelled, so no AMC line was added.`);
    else {
      // one invoice per billing period: start from the earliest unbilled period that has started, or the one asked for
      const periods = billingSchedule(k.startDate, k.endDate, Number(k.value), k.billingFrequency);
      const billed = await amcPeriodInvoices(db, k.id);
      const billedOn = new Map(billed.map((b) => [b.periodIndex, b.number]));
      const asked = Number(sp.amcPeriod) || undefined;
      const per = asked ? periods.find((p) => p.index === asked) ?? null : nextBillablePeriod(periods, new Set(billedOn.keys()), today);
      const upcoming = periods.find((p) => !billedOn.has(p.index));
      if (asked && !per) linkNotes.push(`AMC ${k.number} has no billing period ${asked}, so no AMC line was added.`);
      else if (per && billedOn.has(per.index)) linkNotes.push(`AMC ${k.number}, period ${per.index} (${fmtDate(per.from)} to ${fmtDate(per.to)}) is already billed on invoice ${billedOn.get(per.index)}, so no AMC line was added.`);
      else if (!per) linkNotes.push(upcoming
        ? `Every period of AMC ${k.number} that has started is already invoiced. The next one (period ${upcoming.index}) starts on ${fmtDate(upcoming.from)}; bill it in advance from the contract's Billing tab if needed.`
        : `Every billing period of AMC ${k.number} is already invoiced.`);
      else {
        amcId = k.id;
        amcPeriod = per.index;
        initial.push({ orderLineId: null, itemId: null, description: `AMC charges: ${k.number}, period ${per.index} of ${periods.length}, ${fmtDate(per.from)} to ${fmtDate(per.to)}`, uom: "Nos", qty: 1, rate: round2(per.amount), gstRate: 18 });
      }
    }
  }
  if (presetCustomer && sp.serviceCallId) {
    const [sc] = await db.select().from(serviceCalls).where(eq(serviceCalls.id, Number(sp.serviceCallId) || 0));
    if (!sc || sc.customerId !== presetCustomer) linkNotes.push("That service call does not belong to this customer, so no line was added.");
    else if (sc.salesInvoiceId) linkNotes.push(`Service call ${sc.number} is already invoiced.`);
    else {
      serviceCallId = sc.id;
      const short = sc.description.replace(/\s+/g, " ").trim();
      initial.push({ orderLineId: null, itemId: null, description: `Service call ${sc.number}: ${short.length > 120 ? short.slice(0, 117) + "..." : short}`, uom: "Nos", qty: 1, rate: round2(Number(sc.chargeAmount)), gstRate: 18 });
    }
  }

  // v9: HSN for lines made here (order, AMC, service call): the item's, else the same description used before, else the usual code
  if (initial.length) {
    const pre = await prefillHsn(db, initial.map((l) => ({ itemId: l.itemId, description: l.description })));
    initial = initial.map((l, i) => ({ ...l, hsn: pre[i]?.hsn ?? "", hsnSource: pre[i]?.source ?? null, hsnNote: pre[i]?.note ?? null }));
  }
  const lookup = await gstLookupReady(db);

  // manual invoice: orders (this company) with something still to invoice, so picking their customer points at "Invoice this order"
  const openOrders: OpenOrder[] = order ? [] : (await db.select({
    id: salesOrders.id, customerId: salesOrders.customerId, number: salesOrders.number, orderDate: salesOrders.orderDate,
    customerPoNumber: salesOrders.customerPoNumber, total: salesOrders.total, status: salesOrders.status,
  }).from(salesOrders)
    .where(and(eq(salesOrders.company, company), inArray(salesOrders.status, ["open", "partial", "delivered"]), sql`exists (
      select 1 from ${salesOrderLines} l where l.order_id = ${salesOrders.id} and l.delivery_status <> 'cancelled' and l.qty > l.invoiced_qty + 0.000001)`))
    .orderBy(desc(salesOrders.orderDate), desc(salesOrders.id))).map((o) => ({ ...o, orderDate: String(o.orderDate), total: Number(o.total) }));

  const [custList, projList] = order ? [[], []] : await Promise.all([
    db.select({ id: customers.id, name: customers.name, terms: customers.paymentTermsDays }).from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    db.select({ id: projects.id, code: projects.code, name: projects.name }).from(projects).where(and(ne(projects.status, "closed"), eq(projects.company, company))).orderBy(desc(projects.id)).limit(300),
  ]);

  // 31 Dec: a refused save that looked like a repeat (or a wrong-customer invoice) comes back with ?dup=<ids>: list
  // them and show the "This is a separate invoice" tick (lib/billing-duplicates.ts; the server checks again)
  const dupIds = [...new Set(String(sp.dup ?? "").split("-").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 10);
  const dups = dupIds.length ? await db.select({
    id: salesInvoices.id, number: salesInvoices.number, invoiceDate: salesInvoices.invoiceDate, total: salesInvoices.total, status: salesInvoices.status,
    docType: salesInvoices.docType, billFormat: salesInvoices.billFormat, customerName: customers.name,
  }).from(salesInvoices).innerJoin(customers, eq(customers.id, salesInvoices.customerId)).where(inArray(salesInvoices.id, dupIds)).orderBy(desc(salesInvoices.invoiceDate)) : [];

  // v8: before full delivery an order is invoiced only with the owner (admin: popup; others: approval request)
  const early = !!order && !!readiness && !readiness.ready;
  const isOwner = user.role === "admin";
  const waiting = early && !isOwner && !readiness?.earlyApproved ? await pendingEarlyInvoiceRequest(db, order!.o.id) : null;
  if (early && !isOwner && !readiness?.earlyApproved) {
    return (
      <FormPage title="New invoice" subtitle={`Against order ${order!.o.number}`} back={{ href: `/orders/${order!.o.id}`, label: order!.o.number }} width="narrow"
        notices={<><Flash err={sp.err} />
          <Callout tone="warning" title="Not fully delivered yet" action={<LinkButton size="sm" variant="secondary" href={`/orders/${order!.o.id}#record-delivery`}>Record the next delivery</LinkButton>}>
            {readiness!.message}.
          </Callout></>}>
        {waiting
          ? <Callout tone="info" title="Waiting for the owner">{waiting.userName ?? "Someone"} asked to invoice this order early on {fmtDateTime(waiting.at)}. Reason: {waiting.reason}. You can invoice once the owner approves.</Callout>
          : (
            <form action={requestEarlyInvoice} className="space-y-4" data-help="inv-early-request">
              <input type="hidden" name="orderId" value={order!.o.id} />
              <FormSection title="Invoice before full delivery" columns={1} description="The owner decides. Once approved you can issue one invoice for this order.">
                <Field label="Why does this need to be invoiced now?" required>
                  <Textarea name="reason" required minLength={5} maxLength={500} placeholder="e.g. Customer asked for the bill of the delivered 7 to release part payment" />
                </Field>
              </FormSection>
              <FormFooter cancelHref={`/orders/${order!.o.id}`}>
                <SubmitButton data-help="inv-early-send" pendingText="Sending…">Ask the owner</SubmitButton>
              </FormFooter>
            </form>
          )}
      </FormPage>
    );
  }

  return (
    <FormPage
      title="New invoice"
      subtitle={order ? `Against order ${order.o.number}` : "Manual invoice, not linked to an order"}
      back={order ? { href: `/orders/${order.o.id}`, label: order.o.number } : { href: "/billing/invoices", label: "Invoices" }}
      width="wide"
      notices={
        <>
          <Flash err={sp.err} />
          {orderId && !order && <Callout tone="warning">We could not find that order, so you are creating a manual invoice instead.</Callout>}
          {linkNotes.length > 0 && <Callout tone="warning">{linkNotes.join(" ")}</Callout>}
          {early && (isOwner
            ? <Callout tone="warning" title="Invoicing before full delivery">{readiness!.message}. As the owner you can still invoice now; you will be asked to confirm.</Callout>
            : <Callout tone="success" title="Owner approved an early invoice">{readiness!.message}, but the owner approved invoicing now. This approval covers one invoice.</Callout>)}
        </>
      }
    >
      <form action={createInvoice} className="space-y-4">
        <TallyDuplicateGuard check={checkSalesTallyDuplicates} kind="sales" hrefBase="/billing/invoices/" />
        {early && isOwner && <input type="hidden" name="earlyConfirmed" value="1" />}
        {serviceCallId && <input type="hidden" name="serviceCallId" value={serviceCallId} />}
        {amcId && <input type="hidden" name="amcId" value={amcId} />}
        {amcId && amcPeriod && <input type="hidden" name="amcPeriod" value={amcPeriod} />}
        <FormSection title="Customer and dates" description={order ? "Billed to the customer on the order." : "Who you are billing and when payment is due."}>
          {order ? (
            <div className="sm:col-span-2">
              <input type="hidden" name="orderId" value={order.o.id} />
              <input type="hidden" name="customerId" value={order.c.id} />
              {order.o.projectId && <input type="hidden" name="projectId" value={order.o.projectId} />}
              <KeyValueGrid items={[
                ["Customer", order.c.name],
                ["GSTIN", order.c.gstin || "-"],
                ["Customer PO", order.o.customerPoNumber ? `${order.o.customerPoNumber} (${fmtDate(order.o.customerPoDate)})` : "-"],
                ["Project", order.projectName || "-"],
              ]} />
            </div>
          ) : (
            <>
              <PartyPicker
                kind="customer" label="Customer" name="customerId" dataHelp="inv-customer" required defaultValue={presetCustomer ?? ""} placeholder="Select customer"
                options={custList.map((c) => ({ id: c.id, label: `${c.name} (${c.terms} days credit)`, days: c.terms }))} optionLabel="credit"
                canCreate={canWrite(user, "customers")} lookup={lookup} via="invoice"
              />
              <CustomerOpenOrders orders={openOrders} initialCustomer={presetCustomer} />
              <Field label="Project">
                <Select name="projectId" defaultValue="">
                  <option value="">None</option>
                  {projList.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                </Select>
              </Field>
            </>
          )}
          <Field label="Invoice date" required><Input type="date" name="invoiceDate" data-help="inv-date" required defaultValue={today} /></Field>
          <Field label="Due date" hint={order ? `Leave blank for ${order.c.paymentTermsDays} days credit (${fmtDate(addDays(today, order.c.paymentTermsDays))}), or the days picked in terms of payment` : "Leave blank to use the days picked in terms of payment, or the customer's credit days"}>
            <Input type="date" name="dueDate" data-help="inv-due-date" />
          </Field>
          <PaymentTermsField />
          <SalespersonSelect options={salespeople} value={defaultSalesperson} />
          <CustomerPoFields number={order?.o.customerPoNumber} date={order?.o.customerPoNumber ? order.o.customerPoDate : null} fromOrder={!!order?.o.customerPoNumber} />
          <Field label="Notes and terms" className="sm:col-span-2">
            <Textarea name="notes" maxLength={4000} defaultValue={order?.o.customerPoNumber ? `Against your PO ${order.o.customerPoNumber}${order.o.customerPoDate ? ` dated ${fmtDate(order.o.customerPoDate)}` : ""}` : ""} />
          </Field>
        </FormSection>
        <FormSection title="Lines" columns={1}
          description={order && initial.length > 0 ? "Goods default to delivered (less returns) minus already invoiced (less credit notes). Erection, labour and service lines are billed with the goods once the order is fully delivered." : undefined}>
          {order && initial.length === 0 && <Callout tone="info">All order lines are fully invoiced. You can still add extra lines, such as transport.</Callout>}
          <InvoiceLineEditor items={pick} initial={initial} invoiceDate={today} initialDocType={sp.type === "without_gst" ? "bill_of_supply" : "tax_invoice"} canSaveToItem={canEditItemHsn(user)} />
        </FormSection>
        {dups.length > 0 && (
          <div data-help="inv-duplicate-confirm"><Callout tone="warning" title="This may be a repeat invoice">
            <p className="text-sm">These were raised with the same amount. Open one to check (it opens in a new tab, so this form stays).</p>
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
              {dups.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-ink">{duplicateDocLabel(d)} {d.number}{d.status === "cancelled" ? " (cancelled)" : ""}</span>
                    <span className="block text-caption text-ink-soft">{d.customerName} · {fmtDate(d.invoiceDate)} · {money(d.total)}</span>
                  </span>
                  <span className="flex gap-2">
                    <LinkButton href={`/billing/invoices/${d.id}`} target="_blank" rel="noopener noreferrer" size="sm" variant="secondary">Open</LinkButton>
                    {isOwner && <LinkButton href={`/billing/invoices/${d.id}?customer=1#change-customer`} target="_blank" rel="noopener noreferrer" size="sm" variant="ghost">Change customer</LinkButton>}
                  </span>
                </li>
              ))}
            </ul>
            <label className="mt-3 flex items-center gap-2 text-sm font-medium text-ink">
              <input type="checkbox" name={DUPLICATE_CONFIRM_FIELD} value="1" /> {DUPLICATE_CONFIRM_LABEL}
            </label>
          </Callout></div>
        )}
        <FormFooter cancelHref={order ? `/orders/${order.o.id}` : "/billing/invoices"} note="Issuing updates price history and the order's invoiced quantities.">
          <SubmitButton data-help="inv-issue" pendingText="Issuing…" confirm={early
            ? `${readiness!.message}. Invoice it now anyway? This bills the order before the remaining goods are delivered.`
            : "Issue this invoice or bill of supply? It will update price history and order invoiced quantities."}>Issue bill</SubmitButton>
        </FormFooter>
      </form>
    </FormPage>
  );
}
