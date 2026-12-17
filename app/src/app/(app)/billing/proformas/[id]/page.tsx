import Link from "@/components/link";
import { notFound } from "next/navigation";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { Ban, FileCheck2, FileText, Printer, Wallet } from "lucide-react";
import { getDb } from "@/db";
import { customers, payments, proformaInvoiceLines, proformaInvoices, salesInvoices, salesOrders, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canOpen, canWriteArea } from "@/lib/rbac";
import { fmtDate, money, qty } from "@/lib/format";
import { PROFORMA_DISCLAIMER, PROFORMA_STATUS_LABEL, advanceHrefFor, requestedAmount, splitTax, type ProformaStatus } from "@/lib/proforma";
import { Field, Flash, Input, LinkButton, Select } from "@/components/ui";
import {
  Callout, ConfirmButton, DetailPage, KeyValueGrid, MetaChip, MoneySummary, ResponsiveTable, SectionCard, StatusPill, type Column,
} from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { cancelProforma, markProformaConverted } from "../actions";
import { salespersonNames } from "@/lib/salesperson-server";

export const metadata = { title: "Proforma invoice" };

const lnk = "text-brand-700 hover:underline dark:text-brand-300";

export default async function ProformaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("billing", "proformas");
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  if (!Number.isInteger(pid) || pid <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({
    p: proformaInvoices, customerName: customers.name, orderNumber: salesOrders.number, po: salesOrders.customerPoNumber, poDate: salesOrders.customerPoDate,
    createdByName: users.name,
  })
    .from(proformaInvoices)
    .innerJoin(customers, eq(customers.id, proformaInvoices.customerId))
    .innerJoin(salesOrders, eq(salesOrders.id, proformaInvoices.orderId))
    .leftJoin(users, eq(users.id, proformaInvoices.createdBy))
    .where(eq(proformaInvoices.id, pid));
  if (!row) notFound();
  const { p } = row;
  const spName = p.salespersonId ? (await salespersonNames(db, [p.salespersonId])).get(p.salespersonId) ?? null : null; // v9
  const [lines, orderInvoices] = await Promise.all([
    db.select().from(proformaInvoiceLines).where(eq(proformaInvoiceLines.proformaId, p.id)).orderBy(asc(proformaInvoiceLines.sortOrder), asc(proformaInvoiceLines.id)),
    db.select({ id: salesInvoices.id, number: salesInvoices.number, invoiceDate: salesInvoices.invoiceDate, total: salesInvoices.total }).from(salesInvoices)
      .where(and(eq(salesInvoices.orderId, p.orderId), ne(salesInvoices.status, "cancelled"))).orderBy(asc(salesInvoices.invoiceDate)),
  ]);
  const linkedInvoice = p.salesInvoiceId ? orderInvoices.find((i) => i.id === p.salesInvoiceId) : undefined;
  const write = canWriteArea(user, "billing", "proformas");
  const open = p.status === "issued";
  const canAdvance = open && canWriteArea(user, "billing", "advances");
  const percent = p.billMode === "percent" && p.billPct != null;
  // since 0024 a percent proforma keeps the full totals and the advance apart; older ones billed the share as the total
  const legacyShare = percent && p.advanceAmount == null;
  const asked = requestedAmount(p);
  const withGst = percent && !legacyShare && Number(p.advanceAmount) > Number(p.subtotal) * (Number(p.billPct) / 100) + 0.5;
  const tax = splitTax(Number(p.taxAmount), p.intraState);
  const base = `/billing/proformas/${p.id}`;

  type L = (typeof lines)[number];
  const cols: Column<L>[] = [
    { key: "d", header: "Description", card: "title", className: "max-w-80 whitespace-normal", cell: (l) => l.description },
    { key: "hsn", header: "HSN", priority: 3, cell: (l) => l.hsn || "-" },
    { key: "q", header: "Quantity", align: "right", nowrap: true, cell: (l) => `${qty(l.qty)} ${l.unit ?? ""}` },
    { key: "r", header: "Rate", align: "right", nowrap: true, cell: (l) => money(l.rate) },
    { key: "g", header: "GST", align: "right", nowrap: true, cell: (l) => `${l.gstRate}%` },
    { key: "a", header: "Amount", align: "right", card: "amount", nowrap: true, cell: (l) => money(l.amount) },
  ];

  const [{ received }] = await db.select({ received: sql<number>`coalesce(sum(${payments.amount}), 0)`.mapWith(Number) })
    .from(payments).where(and(eq(payments.orderId, p.orderId), eq(payments.direction, "in")));

  return (
    <DetailPage
      back={{ href: "/billing/proformas", label: "Proformas" }}
      eyebrow="Proforma invoice"
      title={p.number}
      status={<StatusPill status={p.status} label={PROFORMA_STATUS_LABEL[p.status as ProformaStatus] ?? p.status} />}
      meta={<>
        <MetaChip label="Customer">{row.customerName}</MetaChip>
        <MetaChip label="Order" href={canOpen(user, `/orders/${p.orderId}`) ? `/orders/${p.orderId}` : undefined}>{row.orderNumber}</MetaChip>
        <MetaChip label="Date">{fmtDate(p.proformaDate)}</MetaChip>
      </>}
      primaryAction={<LinkButton href={`${base}/print`} data-help="pi-print"><Printer className="icon-sm" aria-hidden /> Print proforma</LinkButton>}
      secondaryActions={canAdvance ? (
        <LinkButton href={advanceHrefFor({ orderId: p.orderId, amount: asked, number: p.number })} variant="secondary" data-help="pi-record-advance">
          <Wallet className="icon-sm" aria-hidden /> Record advance received
        </LinkButton>
      ) : undefined}
      notices={<>
        <Flash ok={sp.ok} err={sp.err} />
        <Callout tone="info">{PROFORMA_DISCLAIMER} It does not count in receivables, GST reports or profit, and is not sent to Tally.</Callout>
        {p.status === "cancelled" && <Callout tone="warning" title="Cancelled">{p.cancelReason}</Callout>}
      </>}
      aside={
        <>
          <SectionCard title="Amount">
            <MoneySummary
              rows={legacyShare ? [{ label: "Order value before GST", value: Number(p.orderValue) }] : undefined}
              subtotal={Number(p.subtotal)} subtotalLabel={legacyShare ? `Advance ${p.billPct}% before GST` : "Sub total"}
              {...(p.intraState ? { cgst: tax.cgst, sgst: tax.sgst } : { igst: tax.igst })}
              total={Number(p.total)} totalLabel="Proforma total" />
            {percent && !legacyShare && (
              <p className="mt-3 flex justify-between gap-3 border-t border-line pt-3 text-sm font-semibold" data-help="pi-advance-asked">
                <span>Advance asked for ({p.billPct}%{withGst ? " with GST" : " before GST"})</span><span className="tabular-nums">{money(asked)}</span>
              </p>
            )}
            {/* money received against this order (advances and receipts), and what is still to collect on the proforma total */}
            <div className="mt-3 space-y-1 border-t border-line pt-3 text-sm" data-help="pi-received">
              <p className="flex justify-between gap-3"><span>Received against this order</span><span className="tabular-nums">{money(received)}</span></p>
              <p className="flex justify-between gap-3 font-semibold"><span>Balance to collect</span><span className="tabular-nums">{money(Math.max(0, Number(p.total) - received))}</span></p>
              {percent && !legacyShare && received + 0.005 < asked && <p className="text-caption text-warning">Advance still due: {money(asked - received)}</p>}
            </div>
          </SectionCard>
          <SectionCard title="Details">
            <KeyValueGrid columns={1} items={[
              { label: "Customer PO", value: row.po ? `${row.po}${row.poDate ? ` dated ${fmtDate(row.poDate)}` : ""}` : null },
              { label: "Valid until", value: p.validUntil ? fmtDate(p.validUntil) : null },
              { label: "Ask for", value: percent ? `${p.billPct}% advance` : "Full value" },
              { label: "Raised by", value: row.createdByName },
              { label: "Salesperson", value: spName },
              { label: "Tax invoice", value: linkedInvoice ? <Link href={`/billing/invoices/${linkedInvoice.id}`} className={lnk}>{linkedInvoice.number}</Link> : null },
              { label: "Description", value: p.notes },
              { label: "Terms and conditions", value: p.terms },
            ]} />
          </SectionCard>
        </>
      }
    >
      <div className="space-y-4">
        <SectionCard title="Lines" icon={FileText} count={lines.length} flush
          description={percent ? "The print shows every line and the full totals, with the advance in the Description." : undefined}>
          <ResponsiveTable flush rows={lines} columns={cols} rowKey={(l) => l.id} caption="Proforma lines" />
        </SectionCard>

        {write && open && (
          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title="Tax invoice raised" icon={FileCheck2} description="When the goods are invoiced, link the tax invoice here. Apply the advance on the invoice page.">
              {orderInvoices.length ? (
                <form action={markProformaConverted} className="space-y-3">
                  <input type="hidden" name="id" value={p.id} />
                  <Field label="Invoice of this order">
                    <Select name="invoiceId" defaultValue="" required data-help="pi-convert-invoice">
                      <option value="" disabled>Choose the invoice</option>
                      {orderInvoices.map((i) => <option key={i.id} value={i.id}>{i.number} · {fmtDate(i.invoiceDate)} · {money(i.total)}</option>)}
                    </Select>
                  </Field>
                  <SubmitButton variant="secondary" pendingText="Saving…">Mark converted</SubmitButton>
                </form>
              ) : <p className="text-sm text-ink-soft">No invoice for this order yet.</p>}
            </SectionCard>
            <SectionCard title="Cancel proforma" icon={Ban} description="The number is kept. The reason is saved in the audit log.">
              <form action={cancelProforma} className="space-y-3">
                <input type="hidden" name="id" value={p.id} />
                <Field label="Reason" required>
                  <Input name="reason" required minLength={3} maxLength={500} placeholder="For example: Customer revised the PO" data-help="pi-cancel-reason" />
                </Field>
                <ConfirmButton variant="secondary" className="text-danger" confirmVariant="danger" pendingText="Cancelling…" confirmLabel="Yes, cancel it"
                  confirm={`Cancel proforma ${p.number}?`}>
                  <Ban className="icon-sm" aria-hidden /> Cancel proforma
                </ConfirmButton>
              </form>
            </SectionCard>
          </div>
        )}
      </div>
    </DetailPage>
  );
}
