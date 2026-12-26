import "server-only";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  auditLog, items, paymentAllocations, payments, priceHistory, salesInvoiceLines, salesInvoices, salesOrderLines, salesOrders, salesReturns, tallyLinks, users,
} from "@/db/schema";
import { invoiceStatusFor } from "@/lib/billing";
import { creditedQtyByOrderLine } from "@/lib/returns";
import { invoiceEditBlocker, priceInvoice, type InvoiceEditProposal } from "@/lib/invoice-edit";
import { invoiceEditKey, ownerApprovalOpen } from "@/lib/owner-approvals";
import { daysBetween, round2 } from "@/lib/format";
import { cleanTerms, termsFromDays } from "@/lib/payment-terms";
import { lineHsn } from "@/lib/hsn";
import type { Tx } from "@/lib/orders";
import { applyInvoiceRefills, refillSafely, undoInvoiceRefills } from "@/lib/refill-invoice";

export class InvoiceEditError extends Error {}

/** Why this invoice cannot be edited (see lib/invoice-edit), or null. */
export async function invoiceEditBlockerFor(db: DB | Tx, invoiceId: number): Promise<string | null> {
  const [inv] = await db.select({ status: salesInvoices.status, paidAmount: salesInvoices.paidAmount }).from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
  if (!inv) return "Invoice not found";
  const count = sql<number>`count(*)`.mapWith(Number);
  const [[p], [a], [c], [t]] = await Promise.all([
    db.select({ n: count }).from(payments).where(eq(payments.salesInvoiceId, invoiceId)),
    db.select({ n: count }).from(paymentAllocations).where(eq(paymentAllocations.salesInvoiceId, invoiceId)),
    db.select({ n: count }).from(salesReturns).where(and(eq(salesReturns.salesInvoiceId, invoiceId), ne(salesReturns.status, "cancelled"))),
    db.select({ n: count }).from(tallyLinks).where(and(eq(tallyLinks.entityType, "sales_invoice"), eq(tallyLinks.entityId, invoiceId), sql`${tallyLinks.hash} like 'pulled%'`)),
  ]);
  return invoiceEditBlocker({
    status: inv.status, paidAmount: Number(inv.paidAmount), payments: p?.n ?? 0, advancesApplied: a?.n ?? 0, creditNotes: c?.n ?? 0, fromTally: (t?.n ?? 0) > 0,
  });
}

/** The invoice as it stands, in the shape of an edit proposal (for before and after). */
export async function currentProposal(db: DB | Tx, invoiceId: number): Promise<(InvoiceEditProposal & { total: number; docType: string; orderId: number | null; number: string }) | null> {
  const [row] = await db.select({ inv: salesInvoices, orderPo: salesOrders.customerPoNumber, orderPoDate: salesOrders.customerPoDate })
    .from(salesInvoices).leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId)).where(eq(salesInvoices.id, invoiceId));
  if (!row) return null;
  const { inv } = row;
  const lines = await db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId)).orderBy(salesInvoiceLines.id);
  // v9: a line saved without an HSN shows (and prints) its item's, so that is what an edit compares with
  const itemIds = [...new Set(lines.map((l) => l.itemId).filter((v): v is number => v != null))];
  const itemRows = itemIds.length ? await db.select({ id: items.id, hsn: items.hsn, uom: items.uom }).from(items).where(inArray(items.id, itemIds)) : [];
  const itemHsn = new Map(itemRows.map((i) => [i.id, i.hsn]));
  // v9: likewise the unit: the line's, else its order line's, else its item's (what the edit form shows)
  const olIds = [...new Set(lines.map((l) => l.orderLineId).filter((v): v is number => v != null))];
  const olUom = new Map((olIds.length ? await db.select({ id: salesOrderLines.id, uom: salesOrderLines.uom }).from(salesOrderLines).where(inArray(salesOrderLines.id, olIds)) : []).map((l) => [l.id, l.uom]));
  const itemUom = new Map(itemRows.map((i) => [i.id, i.uom]));
  const po = invoicePo(inv, { number: row.orderPo, date: row.orderPoDate });
  return {
    invoiceDate: inv.invoiceDate, dueDate: inv.dueDate, notes: inv.notes, total: Number(inv.total), docType: inv.docType, orderId: inv.orderId, number: inv.number,
    // v9: invoices saved before the field have the credit days as their terms (what the print shows)
    paymentTerms: inv.paymentTerms ?? termsFromDays(Math.max(0, daysBetween(inv.invoiceDate, inv.dueDate))),
    // v9: invoices saved before the field print their order's PO
    customerPoNumber: po.number, customerPoDate: po.date,
    lines: lines.map((l) => ({
      orderLineId: l.orderLineId, itemId: l.itemId, description: l.description,
      unit: lineUnit(l.unit, l.orderLineId ? olUom.get(l.orderLineId) : null, l.itemId ? itemUom.get(l.itemId) : null), qty: Number(l.qty), rate: Number(l.rate), gstRate: Number(l.gstRate), nextRefillDate: l.nextRefillDate ?? null,
      hsn: lineHsn(l.hsn, l.itemId ? itemHsn.get(l.itemId) : null) || null,
    })),
  };
}

/** Unit of an invoice line as shown and printed: the line's own, else its order line's, else its item's, else Nos. */
export function lineUnit(own: string | null | undefined, orderLineUom?: string | null, itemUom?: string | null): string {
  return (own && own.trim()) || (orderLineUom && orderLineUom.trim()) || (itemUom && itemUom.trim()) || "Nos";
}

/** Customer PO printed on an invoice: its own (v9), else (invoices saved before it, or left blank on an order) the order's. */
export function invoicePo(inv: { customerPoNumber: string | null; customerPoDate: string | null }, order: { number: string | null; date: string | null }) {
  return inv.customerPoNumber ? { number: inv.customerPoNumber, date: inv.customerPoDate } : { number: order.number ?? null, date: order.number ? order.date ?? null : null };
}

export type EditRequest = { userId: number | null; userName: string | null; reason: string; at: Date; proposal: InvoiceEditProposal; changes: string[] };

/** The latest edit request still waiting for the owner on this invoice, if any. */
export async function pendingEditRequest(db: DB, invoiceId: number): Promise<EditRequest | null> {
  if (!(await ownerApprovalOpen(db, invoiceEditKey(invoiceId)))) return null;
  const [row] = await db.select({ userId: auditLog.userId, details: auditLog.details, at: auditLog.at, name: users.name })
    .from(auditLog).leftJoin(users, eq(users.id, auditLog.userId))
    .where(and(eq(auditLog.entityType, "sales_invoice"), eq(auditLog.entityId, invoiceId), eq(auditLog.action, "edit_request")))
    .orderBy(desc(auditLog.id)).limit(1);
  if (!row) return null;
  const d = (row.details ?? {}) as { reason?: string; proposal?: InvoiceEditProposal; changes?: string[] };
  if (!d.proposal) return null;
  return { userId: row.userId, userName: row.name, reason: d.reason ?? "", at: row.at, proposal: d.proposal, changes: d.changes ?? [] };
}

/**
 * Applies an edit in one transaction: same quantity rules as issuing (an order line cannot be billed beyond what was
 * ordered, counting this invoice's own lines as free again), lines replaced, order invoiced quantities and sale price
 * history redone, totals and status recalculated. The number, customer, bill type and links stay as they are.
 */
export async function applyInvoiceEdit(tx: Tx, invoiceId: number, p: InvoiceEditProposal, userId: number | null = null) {
  const blocker = await invoiceEditBlockerFor(tx, invoiceId);
  if (blocker) throw new InvoiceEditError(blocker);
  const [inv] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId)).for("update");
  if (!inv) throw new InvoiceEditError("Invoice not found");
  if (p.dueDate < p.invoiceDate) throw new InvoiceEditError("Due date cannot be before the invoice date");
  if (!p.lines.length) throw new InvoiceEditError("Keep at least one line. To remove the whole invoice, cancel it");
  const early = p.lines.find((l) => l.nextRefillDate && l.nextRefillDate <= p.invoiceDate);
  if (early) throw new InvoiceEditError(`"${early.description.slice(0, 60)}": the next refill date must be after the invoice date`);
  const old = await tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId));

  const olIds = [...new Set([...p.lines, ...old].map((l) => l.orderLineId).filter((v): v is number => v != null))];
  if (p.lines.some((l) => l.orderLineId != null) && !inv.orderId) throw new InvoiceEditError("Order lines given on an invoice without an order");
  const ols = olIds.length ? await tx.select().from(salesOrderLines).where(inArray(salesOrderLines.id, olIds)) : [];
  const olMap = new Map(ols.map((l) => [l.id, l]));
  const credited = await creditedQtyByOrderLine(tx, olIds);
  const mine = new Map<number, number>();
  for (const l of old) if (l.orderLineId) mine.set(l.orderLineId, (mine.get(l.orderLineId) ?? 0) + Number(l.qty));
  const wanted = new Map<number, number>();
  for (const l of p.lines) {
    if (l.orderLineId == null) continue;
    const ol = olMap.get(l.orderLineId);
    if (!ol || ol.orderId !== inv.orderId) throw new InvoiceEditError("A line does not belong to this invoice's order");
    wanted.set(ol.id, (wanted.get(ol.id) ?? 0) + l.qty);
  }
  for (const [olId, q] of wanted) {
    const ol = olMap.get(olId)!;
    const room = round2(Number(ol.qty) + (credited.get(olId) ?? 0) - Number(ol.invoicedQty) + (mine.get(olId) ?? 0));
    if (q > room + 1e-6) throw new InvoiceEditError(`"${ol.description.slice(0, 60)}": only ${room} ${ol.uom} can be billed on this invoice (entered ${q})`);
  }

  const priced = priceInvoice(p.lines, inv.docType === "bill_of_supply");
  // order invoiced quantities: take this invoice's old lines off, then put the new ones on
  for (const olId of olIds) {
    const delta = round2((wanted.get(olId) ?? 0) - (mine.get(olId) ?? 0));
    if (Math.abs(delta) > 1e-9) await tx.update(salesOrderLines).set({ invoicedQty: sql`greatest(0, ${salesOrderLines.invoicedQty} + ${delta})` }).where(eq(salesOrderLines.id, olId));
  }
  // v8 the unit typed on a cash bill line stays with a line of the same item and description
  const unitOf = new Map(old.filter((l) => l.unit).map((l) => [`${l.itemId ?? ""}|${l.description}`, l.unit]));
  await tx.delete(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId));
  await tx.insert(salesInvoiceLines).values(priced.lines.map((l) => ({
    invoiceId, orderLineId: l.orderLineId, itemId: l.itemId, description: l.description, qty: l.qty, rate: l.rate, gstRate: l.gstRate, amount: l.amount,
    unit: l.unit !== undefined ? l.unit || null : unitOf.get(`${l.itemId ?? ""}|${l.description}`) ?? null, nextRefillDate: l.nextRefillDate ?? null, hsn: l.hsn ?? null,
  })));
  // sale price history follows the edited lines (rule 6), and each item's last sale rate is worked out again
  await tx.delete(priceHistory).where(and(eq(priceHistory.refType, "sales_invoice"), eq(priceHistory.refId, invoiceId)));
  for (const l of priced.lines) {
    if (!l.itemId) continue;
    await tx.insert(priceHistory).values({ itemId: l.itemId, kind: "sale", rate: l.rate, date: p.invoiceDate, customerId: inv.customerId, refType: "sales_invoice", refId: invoiceId, qty: l.qty });
  }
  const itemIds = [...new Set([...old, ...priced.lines].map((l) => l.itemId).filter((v): v is number => v != null))];
  for (const itemId of itemIds) {
    const [last] = await tx.select({ rate: priceHistory.rate, date: priceHistory.date }).from(priceHistory)
      .where(and(eq(priceHistory.itemId, itemId), eq(priceHistory.kind, "sale"))).orderBy(desc(priceHistory.date), desc(priceHistory.id)).limit(1);
    await tx.update(items).set({ lastSaleRate: last?.rate ?? null, lastSaleDate: last?.date ?? null }).where(eq(items.id, itemId));
  }
  await tx.update(salesInvoices).set({
    invoiceDate: p.invoiceDate, dueDate: p.dueDate, notes: p.notes, subtotal: priced.subtotal, taxAmount: priced.taxAmount, total: priced.total,
    ...(p.paymentTerms !== undefined ? { paymentTerms: cleanTerms(p.paymentTerms) } : {}),
    ...(p.customerPoNumber !== undefined ? { customerPoNumber: p.customerPoNumber?.trim().slice(0, 80) || null, customerPoDate: p.customerPoNumber?.trim() ? p.customerPoDate ?? null : null } : {}),
    status: invoiceStatusFor(priced.total, Number(inv.paidAmount), inv.status),
  }).where(eq(salesInvoices.id, invoiceId));
  // the refill tracker follows the edited lines and date: what the invoice did is taken back, then applied again
  const refill = await refillSafely(tx, async (sp) => {
    const undo = await undoInvoiceRefills(sp, invoiceId, "edit");
    const applied = await applyInvoiceRefills(sp, invoiceId, userId ?? inv.createdBy);
    return { undo, applied };
  });
  return { number: inv.number, orderId: inv.orderId, amcContractId: inv.amcContractId, total: priced.total, refill };
}
