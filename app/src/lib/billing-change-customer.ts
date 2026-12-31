/**
 * "Change customer" on an invoice (owner only; meeting 31 Dec 2026). Maintainer: Sirah Digital.
 *
 * An invoice raised on the wrong customer used to stay issued while a second one was raised on the right customer.
 * The owner can now move an invoice to another customer when nothing else depends on the first one:
 * not cancelled, no payment, advance or credit note against it, not linked to Tally (pulled or pushed), and not
 * tied to something of the first customer (customer order, project, AMC contract, service call, proforma, walk-in
 * cash bill). Order invoices keep the order's customer.
 *
 * What an invoice keeps of its customer, and what this does with it:
 * - customer_id: changed.
 * - Place of supply, CGST + SGST or IGST, buyer GSTIN, state and address are NOT stored on the invoice: the page,
 *   the print, GST reports and Tally work them out from the customer each time, so they follow the new customer.
 *   The GST amount itself does not depend on the state (rate x taxable value), so totals stay as they are.
 * - due_date: worked out again only when it came from the customer's credit days (no "N days" terms and the due date
 *   equals invoice date + the first customer's credit days); a typed due date or an "N days" choice stays.
 * - Sale price history rows of the invoice: moved to the new customer.
 * - Refill tracker: what the invoice did to the first customer's register is taken back and applied to the new
 *   customer's. If units from the invoice have been serviced since, the change is refused (it could not be undone
 *   cleanly).
 * - Reminder count: reset, the new customer has had no reminder for it.
 */
import "server-only";
import { and, eq, ne, or, sql } from "drizzle-orm";
import {
  amcExtinguisherChecks, customers, extinguisherAssets, paymentAllocations, payments, priceHistory, proformaInvoices, refillServices, salesInvoices, salesOrders,
  salesReturns, serviceCalls, tallyLinks,
} from "@/db/schema";
import { addDays } from "@/lib/format";
import { daysFromTerms } from "@/lib/payment-terms";
import { parseServiceMeta } from "@/lib/refill-invoice-match";
import { applyInvoiceRefills, undoInvoiceRefills, type InvoiceRefillResult, type InvoiceRefillUndo } from "@/lib/refill-invoice";
import type { Executor, Tx } from "@/lib/items";

export class ChangeCustomerError extends Error {}

const count = () => sql<number>`count(*)`.mapWith(Number);

/** Why this invoice's customer cannot be changed, or null when it can. Same checks on the page and on save. */
export async function changeCustomerBlocker(db: Executor, invoiceId: number): Promise<string | null> {
  const [inv] = await db.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
  if (!inv) return "Invoice not found";
  if (inv.status === "cancelled") return "This invoice is cancelled";
  if (inv.orderId) {
    const [o] = await db.select({ number: salesOrders.number }).from(salesOrders).where(eq(salesOrders.id, inv.orderId));
    return `This invoice is on customer order ${o?.number ?? inv.orderId}, so it keeps the order's customer. If the order itself is on the wrong customer, cancel this invoice and fix the order first`;
  }
  const [[p], [a], [cn], [t], [sc], [pf]] = await Promise.all([
    db.select({ n: count() }).from(payments).where(eq(payments.salesInvoiceId, invoiceId)),
    db.select({ n: count() }).from(paymentAllocations).where(eq(paymentAllocations.salesInvoiceId, invoiceId)),
    db.select({ n: count() }).from(salesReturns).where(and(eq(salesReturns.salesInvoiceId, invoiceId), ne(salesReturns.status, "cancelled"))),
    db.select({ n: count() }).from(tallyLinks).where(and(eq(tallyLinks.entityType, "sales_invoice"), eq(tallyLinks.entityId, invoiceId))),
    db.select({ n: count() }).from(serviceCalls).where(eq(serviceCalls.salesInvoiceId, invoiceId)),
    db.select({ n: count() }).from(proformaInvoices).where(eq(proformaInvoices.salesInvoiceId, invoiceId)),
  ]);
  if (Number(inv.paidAmount) > 0 || (p?.n ?? 0) > 0) return "A payment is recorded against this invoice";
  if ((a?.n ?? 0) > 0) return "An advance is applied to this invoice";
  if ((cn?.n ?? 0) > 0) return "A credit note is raised against this invoice";
  if ((t?.n ?? 0) > 0) return "This invoice is linked to Tally. Change the party in Tally, or cancel it and raise it again";
  if (inv.amcContractId) return "This invoice bills an AMC contract of its customer";
  if ((sc?.n ?? 0) > 0) return "This invoice bills a service call of its customer";
  if ((pf?.n ?? 0) > 0) return "This invoice is linked to a proforma invoice of its customer";
  if (inv.projectId) return "This invoice is on a project of its customer";
  if (inv.walkInName) return "This is a cash bill to a walk-in buyer";
  return refillMoveBlocker(db, invoiceId);
}

/** The refill tracker change of this invoice can be taken back cleanly (nothing serviced the units since). */
async function refillMoveBlocker(db: Executor, invoiceId: number): Promise<string | null> {
  const rows = await db.select().from(refillServices).where(eq(refillServices.salesInvoiceId, invoiceId));
  const later = "Extinguishers from this invoice have been serviced since in the refill tracker, so it cannot move to another customer. Cancel it and raise it again";
  for (const r of rows) {
    const m = parseServiceMeta(r.notes);
    if (!m) return later;
    const [asset] = await db.select({ id: extinguisherAssets.id, lastRefillDate: extinguisherAssets.lastRefillDate }).from(extinguisherAssets).where(eq(extinguisherAssets.id, r.assetId));
    if (!asset) continue;
    if (m.created) {
      const [[o], [c]] = await Promise.all([
        db.select({ n: count() }).from(refillServices).where(and(eq(refillServices.assetId, asset.id), or(sql`${refillServices.salesInvoiceId} is null`, ne(refillServices.salesInvoiceId, invoiceId)))),
        db.select({ n: count() }).from(amcExtinguisherChecks).where(eq(amcExtinguisherChecks.assetId, asset.id)),
      ]);
      if ((o?.n ?? 0) + (c?.n ?? 0) > 0) return later;
    } else if (!m.prev || asset.lastRefillDate !== r.date) return later;
  }
  return null;
}

export type CustomerChangeResult = {
  number: string;
  from: { id: number; name: string };
  to: { id: number; name: string };
  dueDate: { from: string; to: string } | null;
  refill: { undo: InvoiceRefillUndo; applied: InvoiceRefillResult } | null;
};

/** Moves the invoice to another customer (see the file comment). Run inside a transaction; throws ChangeCustomerError. */
export async function applyCustomerChange(tx: Tx, p: { invoiceId: number; customerId: number; userId: number }): Promise<CustomerChangeResult> {
  const [inv] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, p.invoiceId)).for("update");
  if (!inv) throw new ChangeCustomerError("Invoice not found");
  const blocker = await changeCustomerBlocker(tx, p.invoiceId);
  if (blocker) throw new ChangeCustomerError(blocker);
  if (inv.customerId === p.customerId) throw new ChangeCustomerError("That is already this invoice's customer");
  const [[from], [to]] = await Promise.all([
    tx.select({ id: customers.id, name: customers.name, days: customers.paymentTermsDays }).from(customers).where(eq(customers.id, inv.customerId)),
    tx.select({ id: customers.id, name: customers.name, days: customers.paymentTermsDays, active: customers.active }).from(customers).where(eq(customers.id, p.customerId)),
  ]);
  if (!to) throw new ChangeCustomerError("Customer not found");
  if (!to.active) throw new ChangeCustomerError(`${to.name} is marked inactive. Make the customer active first`);

  // the due date follows the credit days only when that is where it came from
  let dueDate: CustomerChangeResult["dueDate"] = null;
  if (from && daysFromTerms(inv.paymentTerms) == null && inv.dueDate === addDays(inv.invoiceDate, Number(from.days ?? 0))) {
    const next = addDays(inv.invoiceDate, Number(to.days ?? 0));
    if (next !== inv.dueDate) dueDate = { from: inv.dueDate, to: next };
  }

  await tx.update(salesInvoices).set({
    customerId: to.id, ...(dueDate ? { dueDate: dueDate.to } : {}), reminderCount: 0, lastReminderAt: null,
  }).where(eq(salesInvoices.id, inv.id));
  await tx.update(priceHistory).set({ customerId: to.id }).where(and(eq(priceHistory.refType, "sales_invoice"), eq(priceHistory.refId, inv.id)));

  // refill tracker: off the first customer's register, onto the new one's; a failure refuses the whole change
  let refill: CustomerChangeResult["refill"] = null;
  const [{ n: hadRefills }] = await tx.select({ n: count() }).from(refillServices).where(eq(refillServices.salesInvoiceId, inv.id));
  try {
    refill = await tx.transaction(async (sp) => {
      const s = sp as unknown as Tx;
      const undo = await undoInvoiceRefills(s, inv.id, "edit");
      const applied = await applyInvoiceRefills(s, inv.id, p.userId);
      return { undo, applied };
    });
  } catch (e) {
    console.error("[change customer] refill tracker move failed", e);
    throw new ChangeCustomerError("The refill tracker could not be moved to the new customer, so nothing was changed");
  }
  return {
    number: inv.number, from: { id: inv.customerId, name: from?.name ?? "" }, to: { id: to.id, name: to.name }, dueDate,
    refill: hadRefills > 0 || (refill?.applied.changes.length ?? 0) > 0 ? refill : null,
  };
}
