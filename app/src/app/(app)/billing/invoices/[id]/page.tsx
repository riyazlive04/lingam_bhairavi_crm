import Link from "@/components/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Ban, FileText, Mail, Pencil, Printer, Undo2, Users, Wallet } from "lucide-react";
import { getDb } from "@/db";
import { amcContracts, auditLog, customers, emailOutbox, paymentAllocations, payments, projects, salesInvoiceLines, salesInvoices, salesOrders, salesReturns } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canOpen, canRead, canWrite, canWriteArea } from "@/lib/rbac";
import { invoiceExtinguisherLines, invoiceRefillSummary, isPulledFromTally } from "@/lib/refill-invoice";
import { RefillTrackerCard } from "../_components/refill-tracker-card";
import { PAYMENT_MODES } from "@/lib/constants";
import { daysBetween, fmtDate, fmtDateTime, money, qty, round2, todayIST } from "@/lib/format";
import { printedTerms } from "@/lib/payment-terms";
import { OPEN_INVOICE_STATUSES, customerAdvances, outstandingOf, receiptNumber } from "@/lib/billing";
import { isCashBill } from "@/lib/cash-bill";
import { getPrintCompany } from "@/lib/print-company";
import { isInterState, placeOfSupply, splitGst } from "@/lib/tally/xml";
import { parseCompany } from "@/lib/companies";
import { reasonLabel } from "@/lib/returns";
import { Field, Flash, Input, LinkButton, Select, cx } from "@/components/ui";
import {
  Callout, ConfirmButton, DetailPage, KeyValueGrid, MetaChip, ResponsiveTable, SectionCard, StatusPill, SummaryRows, Tabs, activeTab, tabHref,
  type Column, type TabItem,
} from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { applyAdvance, approveInvoiceCancel, approveInvoiceEdit, cancelInvoice, changeInvoiceCustomer, recordPayment, rejectInvoiceCancel, rejectInvoiceEdit, sendReminderNow, setInvoiceSalesperson } from "../../actions";
import { SalespersonInline } from "@/components/salesperson-select";
import { salespersonNames, salespersonOptions } from "@/lib/salesperson-server";
import { invoiceEditBlockerFor, invoicePo, pendingEditRequest } from "../../_lib/invoice-edit-server";
import { uomLabel } from "@/lib/units";
import { pendingCancelRequest } from "../../_lib/cancel-request";
import { changeCustomerBlocker } from "@/lib/billing-change-customer";
import { PartyPicker } from "@/components/party-picker";
import { gstLookupReady } from "@/lib/gst-lookup";

export const metadata = { title: "Invoice" };

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; tab?: string; cancel?: string; customer?: string }> }) {
  const user = await requireUser("billing", "invoices");
  const { id } = await params;
  const sp = await searchParams;
  const invoiceId = Number(id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) notFound();
  const db = await getDb();
  const today = todayIST();

  const [row] = await db.select({ inv: salesInvoices, c: customers, orderNumber: salesOrders.number, customerPo: salesOrders.customerPoNumber, customerPoDate: salesOrders.customerPoDate, projectName: projects.name, amcNumber: amcContracts.number })
    .from(salesInvoices)
    .innerJoin(customers, eq(customers.id, salesInvoices.customerId))
    .leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId))
    .leftJoin(projects, eq(projects.id, salesInvoices.projectId))
    .leftJoin(amcContracts, eq(amcContracts.id, salesInvoices.amcContractId))
    .where(eq(salesInvoices.id, invoiceId));
  if (!row) notFound();
  const { inv, c } = row;
  const invPo = invoicePo(inv, { number: row.customerPo, date: row.customerPoDate }); // v9: typed on the invoice, else the order's
  // GST: CGST + SGST inside the company's state, IGST for a customer in another state (place of supply from the GSTIN, else the state)
  const sellerState = (await getPrintCompany(db, parseCompany(inv.company))).state || "Tamil Nadu";
  const interState = isInterState(sellerState, c);
  const taxSplit = splitGst(Number(inv.taxAmount), interState);
  const [lines, pays, mails, allocs, cnAdj, cns] = await Promise.all([
    db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId)).orderBy(asc(salesInvoiceLines.id)),
    db.select().from(payments).where(and(eq(payments.direction, "in"), eq(payments.salesInvoiceId, invoiceId))).orderBy(desc(payments.date), desc(payments.id)),
    db.select({ id: emailOutbox.id, to: emailOutbox.to, subject: emailOutbox.subject, status: emailOutbox.status, agent: emailOutbox.agent, createdAt: emailOutbox.createdAt })
      .from(emailOutbox).where(and(eq(emailOutbox.entityType, "sales_invoice"), eq(emailOutbox.entityId, invoiceId))).orderBy(desc(emailOutbox.createdAt)).limit(20),
    db.select({ id: paymentAllocations.id, amount: paymentAllocations.amount, date: paymentAllocations.date, paymentId: paymentAllocations.paymentId, payDate: payments.date })
      .from(paymentAllocations).innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
      .where(eq(paymentAllocations.salesInvoiceId, invoiceId)).orderBy(desc(paymentAllocations.date), desc(paymentAllocations.id)),
    db.select({ at: auditLog.at, details: auditLog.details }).from(auditLog)
      .where(and(eq(auditLog.entityType, "sales_invoice"), eq(auditLog.entityId, invoiceId), eq(auditLog.action, "credit_adjust"))).orderBy(desc(auditLog.at)),
    db.select({ id: salesReturns.id, number: salesReturns.number, date: salesReturns.date, total: salesReturns.total, status: salesReturns.status, reason: salesReturns.reason })
      .from(salesReturns).where(and(eq(salesReturns.salesInvoiceId, invoiceId), sql`${salesReturns.status} <> 'cancelled'`)).orderBy(desc(salesReturns.date)),
  ]);

  // v8: what this invoice did to the customer's refill tracker
  const [refillUnits, extLines, fromTally] = await Promise.all([
    invoiceRefillSummary(db, invoiceId), invoiceExtinguisherLines(db, invoiceId), isPulledFromTally(db, invoiceId),
  ]);
  const outstanding = inv.status === "cancelled" ? 0 : outstandingOf(inv.total, inv.paidAmount);
  const isOpen = (OPEN_INVOICE_STATUSES as readonly string[]).includes(inv.status);
  const od = isOpen ? daysBetween(inv.dueDate, today) : 0;
  const write = canWriteArea(user, "billing", "invoices");
  // v9: salesperson credited with the invoice (changeable on any invoice, it is not a GST field)
  const [spNames, spOptions] = await Promise.all([salespersonNames(db, [inv.salespersonId]), write ? salespersonOptions(db, inv.salespersonId) : Promise.resolve([])]);
  const spName = inv.salespersonId ? spNames.get(inv.salespersonId) ?? null : null;
  const showEmails = canRead(user, "emails");
  const returnsRead = canRead(user, "returns");
  const returnsWrite = canWrite(user, "returns");
  const advances = write && isOpen ? await customerAdvances(db, { customerId: c.id, openOnly: true }) : [];
  const bestAdvance = advances.find((a) => a.orderId && a.orderId === inv.orderId) ?? advances.find((a) => a.projectId && a.projectId === inv.projectId) ?? advances[0];
  const lnk = "text-brand-700 hover:underline dark:text-brand-300";
  type Receipt = { key: string; date: string; label: string; ref: ReactNode; amount: number };
  const receipts: Receipt[] = [
    ...pays.map((p): Receipt => ({
      key: `p${p.id}`, date: p.date, label: p.mode.toUpperCase(), amount: Number(p.amount),
      ref: <Link href={`/billing/receipts/${p.id}`} className={lnk}>{p.reference || receiptNumber(p)}</Link>,
    })),
    ...allocs.map((a): Receipt => ({
      key: `a${a.id}`, date: a.date, label: "Advance applied", amount: Number(a.amount),
      ref: <Link href={`/billing/receipts/${a.paymentId}`} className={lnk}>{receiptNumber({ id: a.paymentId, date: a.payDate })}</Link>,
    })),
    ...cnAdj.map((h, i): Receipt => {
      const d = (h.details ?? {}) as { returnId?: number; number?: string; amount?: number };
      return {
        key: `c${i}`, date: new Date(h.at).toISOString().slice(0, 10), label: "Credit note", amount: Number(d.amount ?? 0),
        ref: d.returnId && returnsRead ? <Link href={`/returns/${d.returnId}`} className={lnk}>{d.number ?? "Credit note"}</Link> : d.number ?? "-",
      };
    }),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const base = `/billing/invoices/${inv.id}`;
  const tabParams = { tab: sp.tab };
  const tab = activeTab(sp.tab, ["lines", "payments", "emails"] as const);
  const tabItems: TabItem[] = [
    { id: "lines", label: "Lines", count: lines.length },
    { id: "payments", label: <span data-help="inv-tab-payments">Payments and credits</span>, count: receipts.length + cns.length },
    { id: "emails", label: <span data-help="inv-tab-emails">E-mails</span>, count: mails.length },
  ];
  const canPay = write && isOpen;
  const canReturn = returnsWrite && inv.status !== "cancelled" && inv.status !== "draft";
  const canCancel = write && inv.status !== "cancelled" && Number(inv.paidAmount) === 0;
  // REQ-101: cancelling needs a reason; staff send a request that the owner approves
  const cancelReq = inv.status !== "cancelled" ? await pendingCancelRequest(db, inv.id) : null;
  const isAdmin = user.role === "admin";
  const showCancelForm = canCancel && !cancelReq && sp.cancel === "1";
  // v8: editing also needs the owner (lib/invoice-edit); blocked once money or a credit note is applied, or for Tally imports
  const editReq = inv.status !== "cancelled" ? await pendingEditRequest(db, inv.id) : null;
  const editBlocker = write && inv.status !== "cancelled" ? await invoiceEditBlockerFor(db, inv.id) : "not allowed";
  const canEdit = write && !editBlocker && !editReq;
  // 31 Dec: the owner moves an invoice raised on the wrong customer (lib/billing-change-customer.ts); the form says why when it cannot
  const canChangeCustomer = isAdmin && write && inv.status !== "cancelled";
  const showCustomerForm = canChangeCustomer && sp.customer === "1";
  const customerBlocker = showCustomerForm ? await changeCustomerBlocker(db, inv.id) : null;
  const customerOptions = showCustomerForm && !customerBlocker
    ? (await db.select({ id: customers.id, name: customers.name, city: customers.city, state: customers.state, gstin: customers.gstin }).from(customers)
      .where(and(eq(customers.active, true), sql`${customers.id} <> ${inv.customerId}`)).orderBy(asc(customers.name)))
      .map((o) => ({ id: o.id, label: `${o.name}${o.city ? ` (${o.city})` : ""}${isInterState(sellerState, o) ? " · IGST" : ""}` }))
    : [];
  const customerLookup = customerOptions.length ? await gstLookupReady(db) : false;

  type Line = (typeof lines)[number];
  const taxOf = (l: Line) => (Number(l.amount) * Number(l.gstRate)) / 100;
  const lineCols: Column<Line>[] = [
    { key: "n", header: "#", card: "hidden", className: "text-ink-soft", cell: (_l, i) => i + 1 },
    { key: "desc", header: "Description", card: "title", className: "max-w-80 whitespace-normal", cell: (l) => l.description },
    { key: "qty", header: "Qty", align: "right", nowrap: true, cell: (l) => <>{qty(l.qty)}{l.unit ? <span className="text-caption text-ink-soft"> {uomLabel(l.unit)}</span> : null}</> },
    { key: "rate", header: "Rate", align: "right", nowrap: true, cell: (l) => money(l.rate) },
    // a bill of supply has no GST: no taxable or GST columns
    ...(inv.docType === "bill_of_supply" ? [] : [
      { key: "taxable", header: "Taxable", align: "right", nowrap: true, priority: 3, cell: (l) => money(l.amount) },
      { key: "gst", header: "GST", align: "right", nowrap: true, priority: 3,
        cell: (l) => <>{money(taxOf(l))} <span className="text-caption text-ink-soft">@{l.gstRate}%</span></> },
    ] as Column<Line>[]),
    { key: "total", header: inv.docType === "bill_of_supply" ? "Amount" : "Total", align: "right", card: "amount", nowrap: true, cell: (l) => money(Number(l.amount) + taxOf(l)) },
  ];
  const recCols: Column<Receipt>[] = [
    { key: "type", header: "Type", card: "title", cell: (p) => p.label },
    { key: "date", header: "Date", card: "subtitle", nowrap: true, cell: (p) => fmtDate(p.date) },
    { key: "ref", header: "Receipt or reference", cell: (p) => p.ref },
    { key: "amount", header: "Amount", align: "right", card: "amount", nowrap: true, cell: (p) => money(p.amount) },
  ];
  type Cn = (typeof cns)[number];
  const cnCols: Column<Cn>[] = [
    { key: "no", header: "Credit note", card: "title", nowrap: true,
      cell: (r) => returnsRead ? <Link href={`/returns/${r.id}`} className={cx(lnk, "rt-stretch font-medium")}>{r.status === "draft" ? "Draft" : r.number}</Link> : r.number },
    { key: "date", header: "Date", card: "subtitle", nowrap: true, cell: (r) => fmtDate(r.date) },
    { key: "reason", header: "Reason", cell: (r) => reasonLabel(r.reason) },
    { key: "status", header: "Status", card: "badge", cell: (r) => <StatusPill status={r.status} /> },
    { key: "total", header: "Total", align: "right", card: "amount", nowrap: true, cell: (r) => money(r.total) },
  ];
  type MailRow = (typeof mails)[number];
  const mailCols: Column<MailRow>[] = [
    { key: "subject", header: "Subject", card: "title", className: "max-w-80 whitespace-normal",
      cell: (m) => showEmails ? <Link href={`/emails/${m.id}`} className={cx(lnk, "rt-stretch font-medium")}>{m.subject}</Link> : <span className="font-medium">{m.subject}</span> },
    { key: "to", header: "To", card: "subtitle", cell: (m) => m.to },
    { key: "at", header: "Sent", nowrap: true, cell: (m) => fmtDateTime(m.createdAt) },
    { key: "by", header: "Sent by", priority: 3, cell: (m) => m.agent ?? "Manual" },
    { key: "status", header: "Status", card: "badge", cell: (m) => <StatusPill status={m.status} /> },
  ];

  const noGst = inv.docType === "bill_of_supply";
  const cashBill = isCashBill(inv);
  const docLabel = cashBill ? "Cash bill" : noGst ? "Bill of supply" : "Tax invoice";
  // v8: a cash bill prints in LBE's cash bill format first; any bill without GST can also print either way
  const printBtn = (variant: "primary" | "secondary") => (<>
    <LinkButton href={`${base}/${cashBill ? "cash-bill" : "print"}`} variant={variant} data-help="inv-print"><Printer className="icon-sm" aria-hidden /> Print {docLabel.toLowerCase()}</LinkButton>
    {noGst && (
      <LinkButton href={`${base}/${cashBill ? "print" : "cash-bill"}`} variant="secondary" data-help="inv-print-alt">
        <Printer className="icon-sm" aria-hidden /> {cashBill ? "Print as bill of supply" : "Print as cash bill"}
      </LinkButton>
    )}
  </>);

  return (
    <DetailPage
      back={{ href: "/billing/invoices", label: "Invoices" }}
      eyebrow={docLabel}
      title={inv.number}
      status={<>
        <StatusPill status={inv.status} />
        <StatusPill semantic={noGst ? "neutral" : "info"} label={noGst ? "Without GST" : "With GST"} noDot />
        {od > 0 && <StatusPill status="overdue" label={`${od} days overdue`} />}
      </>}
      meta={<>
        <MetaChip label="Customer" href={`/billing/receivables/${c.id}`}>{c.name}</MetaChip>
        <MetaChip label="Date">{fmtDate(inv.invoiceDate)}</MetaChip>
        <MetaChip label="Due">{fmtDate(inv.dueDate)}</MetaChip>
        {inv.orderId && row.orderNumber && <MetaChip label="Order" href={`/orders/${inv.orderId}`}>{row.orderNumber}</MetaChip>}
        <MetaChip label="Total">{money(inv.total)}</MetaChip>
      </>}
      primaryAction={canPay
        ? <LinkButton href={`${tabHref(base, tabParams, "payments", "lines")}#record-payment`} data-help="inv-record-payment"><Wallet className="icon-sm" aria-hidden /> Record payment</LinkButton>
        : printBtn("primary")}
      secondaryActions={(canPay || canReturn) ? (
        <>
          {canPay && printBtn("secondary")}
          {canReturn && <LinkButton href={`/returns/new?invoiceId=${inv.id}`} variant="secondary" data-help="inv-return"><Undo2 className="icon-sm" aria-hidden /> Record return</LinkButton>}
          {canPay && (
            <form action={sendReminderNow}>
              <input type="hidden" name="invoiceId" value={inv.id} />
              <SubmitButton data-help="inv-send-reminder" variant="secondary" pendingText="Sending…" disabled={!c.email} title={c.email ? `E-mail ${c.email}` : "Customer has no e-mail address"}
                confirm={`Send a payment reminder to ${c.email ?? "the customer"} now?`}>
                <Mail className="icon-sm" aria-hidden /> Send reminder
              </SubmitButton>
            </form>
          )}
        </>
      ) : undefined}
      moreActions={canEdit || (canCancel && !cancelReq) || canChangeCustomer ? (
        <>
          {canEdit && (
            <Link href={`/billing/invoices/${inv.id}/edit`} data-help="inv-edit"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-muted">
              <Pencil className="icon-sm" aria-hidden /> {isAdmin ? "Edit invoice" : "Ask to edit"}
            </Link>
          )}
          {canCancel && !cancelReq && (
            <Link href={`/billing/invoices/${inv.id}?cancel=1#cancel`} scroll={false} data-help="inv-cancel"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-danger hover:bg-muted">
              <Ban className="icon-sm" aria-hidden /> {isAdmin ? "Cancel or delete invoice" : "Ask to cancel or delete"}
            </Link>
          )}
          {canChangeCustomer && (
            <Link href={`/billing/invoices/${inv.id}?customer=1#change-customer`} scroll={false} data-help="inv-change-customer"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-muted">
              <Users className="icon-sm" aria-hidden /> Change customer
            </Link>
          )}
        </>
      ) : undefined}
      notices={<>
        <Flash ok={sp.ok} err={sp.err} />
        {cancelReq && (
          <div data-help="inv-cancel-request"><Callout tone="warning" title={isAdmin ? "Cancellation waiting for your approval" : "Cancellation waiting for the owner"}>
            <p>{cancelReq.userName ?? "Someone"} asked to cancel this invoice on {fmtDateTime(cancelReq.at)}. Reason: <span className="font-medium">{cancelReq.reason}</span></p>
            {isAdmin && write && (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <form action={approveInvoiceCancel}>
                  <input type="hidden" name="invoiceId" value={inv.id} />
                  <ConfirmButton variant="danger" pendingText="Cancelling…" confirmLabel="Yes, cancel it"
                    confirm={`Cancel invoice ${inv.number}? Order invoiced quantities and price history will be reversed.`}>Approve and cancel</ConfirmButton>
                </form>
                <form action={rejectInvoiceCancel} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="invoiceId" value={inv.id} />
                  <Input name="note" maxLength={500} placeholder="Note for them (optional)" aria-label="Note" className="w-64" />
                  <SubmitButton variant="secondary" pendingText="Saving…">Keep the invoice</SubmitButton>
                </form>
              </div>
            )}
          </Callout></div>
        )}
        {editReq && (
          <div data-help="inv-edit-request"><Callout tone="warning" title={isAdmin ? "A change is waiting for your approval" : "A change is waiting for the owner"}>
            <p>{editReq.userName ?? "Someone"} asked to change this invoice on {fmtDateTime(editReq.at)}. Reason: <span className="font-medium">{editReq.reason}</span></p>
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">{editReq.changes.map((ch, i) => <li key={i}>{ch}</li>)}</ul>
            {isAdmin && write && (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <form action={approveInvoiceEdit}>
                  <input type="hidden" name="invoiceId" value={inv.id} />
                  <ConfirmButton variant="primary" pendingText="Applying…" confirmLabel="Yes, apply it"
                    confirm={`Apply this change to invoice ${inv.number}? Totals, order invoiced quantities and price history are updated.`}>Approve change</ConfirmButton>
                </form>
                <form action={rejectInvoiceEdit} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="invoiceId" value={inv.id} />
                  <Input name="note" maxLength={500} placeholder="Note for them (optional)" aria-label="Note" className="w-64" />
                  <SubmitButton variant="secondary" pendingText="Saving…">Keep it as it is</SubmitButton>
                </form>
              </div>
            )}
          </Callout></div>
        )}
        {showCancelForm && (
          <div id="cancel" data-help="inv-cancel-form"><Callout tone="danger" title={isAdmin ? `Cancel or delete invoice ${inv.number}` : `Ask the owner to cancel or delete invoice ${inv.number}`}>
            <p className="text-sm">Deleting an invoice cancels it: the number {inv.number} stays in the list marked cancelled, because GST invoice numbers must not have gaps.</p>
            <form action={cancelInvoice} className="mt-2 space-y-3">
              <input type="hidden" name="invoiceId" value={inv.id} />
              <Field label="Reason" required hint={isAdmin ? "Kept in the history with your name." : "The owner sees this with your name and decides."}>
                <Input name="reason" minLength={5} maxLength={500} required placeholder="For example: wrong customer, raised twice, rate entered wrong" />
              </Field>
              <div className="flex flex-wrap gap-2">
                <SubmitButton variant="danger" pendingText={isAdmin ? "Cancelling…" : "Sending…"}>{isAdmin ? "Cancel invoice" : "Send to the owner"}</SubmitButton>
                <LinkButton href={`/billing/invoices/${inv.id}`} variant="ghost" scroll={false}>Keep it</LinkButton>
              </div>
            </form>
          </Callout></div>
        )}
        {showCustomerForm && (
          <div id="change-customer" data-help="inv-change-customer-form">
            {customerBlocker ? (
              <Callout tone="info" title="Change customer is not available">
                <p className="text-sm">{customerBlocker}.</p>
                <div className="mt-2"><LinkButton href={`/billing/invoices/${inv.id}`} variant="ghost" size="sm" scroll={false}>Close</LinkButton></div>
              </Callout>
            ) : (
              <Callout tone="warning" title={`Change the customer of ${inv.number}`}>
                <p className="text-sm">Use this when the invoice was raised on the wrong customer. The number, lines and total stay. Place of supply and the GST split (CGST + SGST or IGST) follow the new customer&apos;s GSTIN or state; the GST amount does not change.</p>
                <form action={changeInvoiceCustomer} className="mt-2 space-y-3">
                  <input type="hidden" name="invoiceId" value={inv.id} />
                  <p className="text-sm">Now on: <span className="font-medium">{c.name}</span>{c.gstin ? ` (${c.gstin})` : ""} · {interState ? "IGST" : "CGST + SGST"}</p>
                  <PartyPicker kind="customer" label="Right customer" name="customerId" required placeholder="Select customer" options={customerOptions}
                    canCreate={canWrite(user, "customers")} lookup={customerLookup} via="invoice_change_customer" optionLabel="city"
                    hint="Customers in another state are marked IGST." />
                  <Field label="Reason" required hint="Kept in the history with your name.">
                    <Input name="reason" minLength={5} maxLength={500} required placeholder="For example: raised on the wrong customer by mistake" />
                  </Field>
                  {invPo.number && <p className="text-caption text-ink-soft">The customer PO on this invoice ({invPo.number}) stays. Edit the invoice afterwards if it was the other customer&apos;s PO.</p>}
                  <div className="flex flex-wrap gap-2">
                    <ConfirmButton variant="primary" pendingText="Changing…" confirmLabel="Yes, change it"
                      confirm={`Move ${inv.number} to the customer you picked? Its refill tracker entries and price history move too.`}>Change customer</ConfirmButton>
                    <LinkButton href={`/billing/invoices/${inv.id}`} variant="ghost" scroll={false}>Keep it</LinkButton>
                  </div>
                </form>
              </Callout>
            )}
          </div>
        )}
        {od > 0 && (
          <Callout tone="danger" title={`Payment is ${od} days overdue`}>
            {money(outstanding)} was due on {fmtDate(inv.dueDate)}. Record the payment when it arrives{c.email ? ", or send a reminder" : ""}.
          </Callout>
        )}
        {isOpen && !c.email && (
          <Callout tone="warning" title="No e-mail on file">Reminders cannot be sent to this customer. Add an e-mail address in Customers.</Callout>
        )}
      </>}
      tabs={<Tabs label="Invoice sections" basePath={base} params={tabParams} active={tab} items={tabItems} />}
      aside={<>
        <div data-help="inv-summary"><SectionCard title="Summary" icon={FileText}>
          <SummaryRows rows={[
            ["Total", money(inv.total)],
            ["Received", <span key="r" className="text-success">{money(inv.paidAmount)}</span>],
            ["Outstanding", <span key="o" className={cx(od > 0 && "text-danger")}>{money(outstanding)}</span>],
            ["Reminders sent", inv.reminderCount],
          ]} />
          <p className="mt-3 text-caption text-ink-soft">{inv.lastReminderAt ? `Last reminder ${fmtDateTime(inv.lastReminderAt)}` : "No reminders sent yet."}</p>
        </SectionCard></div>
        <SectionCard title="Invoice details">
          <KeyValueGrid columns={1} items={[
            { label: "Bill type", value: cashBill ? "Cash bill (without GST)" : noGst ? "Without GST (bill of supply)" : "With GST (tax invoice)" },
            ...(inv.walkInName ? [{ label: "Walk-in buyer", value: [inv.walkInName, inv.walkInPhone].filter(Boolean).join(", ") }] : []),
            { label: "Invoice date", value: fmtDate(inv.invoiceDate) },
            { label: "Due date", value: fmtDate(inv.dueDate) },
            { label: "Mode/Terms of payment", value: printedTerms(inv.paymentTerms) || null },
            { label: "Customer GSTIN", value: c.gstin },
            ...(inv.docType === "bill_of_supply" ? [] : [
              { label: "Place of supply", value: placeOfSupply(c, sellerState) },
              { label: "GST", value: interState ? `IGST ${money(taxSplit.igst)}` : `CGST ${money(taxSplit.cgst)} + SGST ${money(taxSplit.sgst)}` },
            ]),
            { label: "Customer e-mail", value: c.email },
            { label: "Order", value: inv.orderId && row.orderNumber ? <Link href={`/orders/${inv.orderId}`} className={lnk}>{row.orderNumber}</Link> : null },
            { label: "Customer PO", value: invPo.number ? `${invPo.number}${invPo.date ? `, dated ${fmtDate(invPo.date)}` : ""}` : null },
            { label: "Project", value: row.projectName },
            { label: "Salesperson", value: <SalespersonInline name={spName} options={spOptions} value={inv.salespersonId} action={write && inv.status !== "cancelled" ? setInvoiceSalesperson : undefined} hidden={{ invoiceId: inv.id }} /> },
            { label: "AMC billing period", value: inv.amcContractId && row.amcNumber ? <Link href={`/amc/${inv.amcContractId}?tab=billing`} className={lnk}>{row.amcNumber}, period {inv.amcPeriodIndex}</Link> : null },
            { label: "Notes", value: inv.notes },
          ]} />
        </SectionCard>
        {(refillUnits.length > 0 || extLines.length > 0) && (
          <RefillTrackerCard units={refillUnits} hasExtLines={extLines.length > 0} cancelled={inv.status === "cancelled"} fromTally={fromTally}
            walkIn={!!inv.walkInName} customerEmail={!!c.email?.trim() && c.autoReminders} customerId={inv.customerId} openRefills={canOpen(user, "/refills")} />
        )}
      </>}
    >
      {tab === "lines" && (
        <SectionCard title="Invoice lines" count={lines.length} flush={lines.length > 0} empty={lines.length === 0 && "This invoice has no lines."}>
          <ResponsiveTable flush rows={lines} columns={lineCols} rowKey={(l) => l.id} caption={inv.docType === "bill_of_supply" ? "Bill lines" : "Invoice lines"}
            footerRows={[{
              label: "Totals", labelAlign: "right", className: "", labelClassName: "font-medium",
              cells: { ...(inv.docType === "bill_of_supply" ? {} : { taxable: money(inv.subtotal), gst: money(inv.taxAmount) }), total: { value: money(inv.total), className: "font-semibold" } },
            }]} />
        </SectionCard>
      )}

      {tab === "payments" && (
        <>
          {canPay ? (
            <SectionCard id="record-payment" title="Record payment" icon={Wallet} description={`${money(outstanding)} is still to be received.`}>
              <form action={recordPayment} className="space-y-4">
                <input type="hidden" name="invoiceId" value={inv.id} />
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <Field label="Amount (₹)" required><Input name="amount" data-help="inv-pay-amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={outstanding + 0.5} defaultValue={outstanding} required className="text-right" /></Field>
                  <Field label="Date" required><Input name="date" type="date" defaultValue={today} max={today} required /></Field>
                  <Field label="Mode" required>
                    <Select name="mode" data-help="inv-pay-mode" defaultValue="bank">{PAYMENT_MODES.map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}</Select>
                  </Field>
                  <Field label="Reference" hint="UTR or cheque no."><Input name="reference" data-help="inv-pay-reference" maxLength={80} /></Field>
                  <Field label="Notes" className="xl:col-span-2"><Input name="notes" maxLength={1000} /></Field>
                </div>
                <div className="flex justify-end">
                  <SubmitButton data-help="inv-pay-submit" variant="success" pendingText="Recording…" className="max-sm:w-full">Record payment</SubmitButton>
                </div>
              </form>
            </SectionCard>
          ) : (
            <Callout tone={inv.status === "paid" ? "success" : "info"}>
              {inv.status === "paid" ? "This invoice is fully paid." : inv.status === "cancelled" ? "This invoice is cancelled." : "You can view payments but not record them."}
            </Callout>
          )}

          {advances.length > 0 && bestAdvance && (
            <SectionCard title="Apply advance" icon={Wallet} description={`${c.name} has ${money(round2(advances.reduce((s, a) => s + a.balance, 0)))} in advances not yet used.`}>
              <form action={applyAdvance} className="grid gap-4 sm:grid-cols-3 sm:items-end">
                <input type="hidden" name="invoiceId" value={inv.id} />
                <Field label="Advance" required>
                  <Select name="paymentId" data-help="advance-select" required defaultValue={String(bestAdvance.id)}>
                    {advances.map((a) => <option key={a.id} value={a.id}>{receiptNumber(a)} · {fmtDate(a.date)}{a.orderNumber ? ` · ${a.orderNumber}` : ""} · balance {money(a.balance)}</option>)}
                  </Select>
                </Field>
                <Field label="Amount (₹)" required hint="Up to the advance balance or this invoice's outstanding, whichever is lower">
                  <Input name="amount" data-help="advance-amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={outstanding} defaultValue={round2(Math.min(bestAdvance.balance, outstanding))} required className="text-right" />
                </Field>
                <div><SubmitButton data-help="advance-apply" variant="success" pendingText="Applying…" className="max-sm:w-full">Apply advance</SubmitButton></div>
              </form>
            </SectionCard>
          )}

          <div data-help="inv-receipts"><SectionCard title="Payments and credits" count={receipts.length} flush={receipts.length > 0}
            empty={receipts.length === 0 && (canPay ? "No payments yet. Record one above when the customer pays." : "No payments yet.")}>
            <ResponsiveTable flush rows={receipts} columns={recCols} rowKey={(p) => p.key} caption="Payments and credits" />
          </SectionCard></div>

          {cns.length > 0 && (
            <SectionCard title="Credit notes against this invoice" count={cns.length} icon={Undo2} flush>
              <ResponsiveTable flush rows={cns} columns={cnCols} rowKey={(r) => r.id} caption="Credit notes" />
            </SectionCard>
          )}
        </>
      )}

      {tab === "emails" && (
        <div data-help="inv-emails"><SectionCard title="E-mails" count={mails.length} icon={Mail} flush={mails.length > 0}
          empty={mails.length === 0 && "No reminders sent yet. Reminders sent by hand or by the dunning agent appear here."}>
          <ResponsiveTable flush rows={mails} columns={mailCols} rowKey={(m) => m.id} caption="E-mails" />
        </SectionCard></div>
      )}
    </DetailPage>
  );
}
