/** Database side of the delivery-before-invoice rule (see ./invoice-readiness). Maintainer: Sirah Digital. */
import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { auditLog, salesOrderLines, salesOrders, users } from "@/db/schema";
import type { CompanyKey } from "./companies";
import { invoiceReadiness, type InvoiceReadiness } from "./invoice-readiness";
import { earlyInvoiceKey, ownerApprovalOpen } from "./owner-approvals";
import type { DbOrTx } from "./orders";

/** Readiness of one order from its lines and status; null when the order does not exist. */
export async function orderInvoiceReadiness(db: DbOrTx, orderId: number): Promise<(InvoiceReadiness & { status: string; earlyApproved: boolean }) | null> {
  const [o] = await db.select({ status: salesOrders.status, approvedAt: salesOrders.earlyInvoiceApprovedAt }).from(salesOrders).where(eq(salesOrders.id, orderId));
  if (!o) return null;
  const lines = await db.select({ itemId: salesOrderLines.itemId, qty: salesOrderLines.qty, deliveredQty: salesOrderLines.deliveredQty, returnedQty: salesOrderLines.returnedQty, deliveryStatus: salesOrderLines.deliveryStatus })
    .from(salesOrderLines).where(eq(salesOrderLines.orderId, orderId));
  return { ...invoiceReadiness(lines, o.status), status: o.status, earlyApproved: !!o.approvedAt };
}

export type EarlyInvoiceRequest = { userId: number | null; userName: string | null; reason: string; at: Date };

/** The early-invoice request still waiting for the owner on this order, if any (reason and who asked). */
export async function pendingEarlyInvoiceRequest(db: DB, orderId: number): Promise<EarlyInvoiceRequest | null> {
  if (!(await ownerApprovalOpen(db, earlyInvoiceKey(orderId)))) return null;
  const [row] = await db.select({ userId: auditLog.userId, details: auditLog.details, at: auditLog.at, name: users.name })
    .from(auditLog).leftJoin(users, eq(users.id, auditLog.userId))
    .where(and(eq(auditLog.entityType, "sales_order"), eq(auditLog.entityId, orderId), eq(auditLog.action, "early_invoice_request")))
    .orderBy(desc(auditLog.id)).limit(1);
  if (!row) return null;
  const d = (row.details ?? {}) as { reason?: string };
  return { userId: row.userId, userName: row.name, reason: d.reason ?? "", at: row.at };
}

/**
 * Orders that are fully delivered (rule in ./invoice-readiness) and still have something to bill:
 * a goods line delivered beyond what is invoiced, or a line without an item not yet invoiced in full.
 */
export async function readyToInvoiceOrderIds(db: DbOrTx, opts: { company?: CompanyKey; orderIds?: number[] } = {}): Promise<number[]> {
  const rows = await db.select({ id: salesOrders.id }).from(salesOrders).where(and(
    inArray(salesOrders.status, ["open", "partial", "delivered", "closed"]),
    opts.company ? eq(salesOrders.company, opts.company) : undefined,
    opts.orderIds ? (opts.orderIds.length ? inArray(salesOrders.id, opts.orderIds) : sql`false`) : undefined,
    sql`(${salesOrders.status} = 'closed' or not exists (
      select 1 from sales_order_lines l where l.order_id = ${salesOrders.id} and l.delivery_status <> 'cancelled'
        and l.item_id is not null and l.delivered_qty - l.returned_qty < l.qty - 0.000001))`,
    sql`exists (
      select 1 from sales_order_lines l where l.order_id = ${salesOrders.id} and l.delivery_status <> 'cancelled'
        and l.invoiced_qty < (case when l.item_id is null then l.qty else l.delivered_qty - l.returned_qty end) - 0.000001)`,
  ));
  return rows.map((r) => r.id);
}
