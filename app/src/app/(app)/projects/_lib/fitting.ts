/**
 * Fitting, line by line (v6): after the order is won the engineer records the quantity fitted at site per
 * order line. Never selects rates, so it is safe for the site engineer. Maintainer: Sirah Digital.
 */
import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { fittingEntries, salesOrderLines, salesOrders, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { linePct, overallPct, overFitWarning } from "@/lib/site-visits";
import { UserError } from "./forms";

export type FittingRow = {
  lineId: number; orderId: number; orderNumber: string; description: string; uom: string; qty: number; fittedQty: number;
  pct: number; warning: string | null; lastDate: string | null; lastRemarks: string | null; lastBy: string | null;
};

/** Order lines of the project's live orders with fitted quantities (no rates). */
export async function loadFitting(db: DB, projectId: number): Promise<{ lines: FittingRow[]; overall: number }> {
  const rows = await db.select({
    lineId: salesOrderLines.id, orderId: salesOrders.id, orderNumber: salesOrders.number, description: salesOrderLines.description,
    uom: salesOrderLines.uom, qty: salesOrderLines.qty, fittedQty: salesOrderLines.fittedQty, deliveryStatus: salesOrderLines.deliveryStatus,
  }).from(salesOrderLines).innerJoin(salesOrders, eq(salesOrders.id, salesOrderLines.orderId))
    .where(and(eq(salesOrders.projectId, projectId), inArray(salesOrders.status, ["open", "partial", "delivered", "closed"])))
    .orderBy(asc(salesOrders.id), asc(salesOrderLines.sortOrder), asc(salesOrderLines.id));
  const live = rows.filter((r) => r.deliveryStatus !== "cancelled");
  const ids = live.map((r) => r.lineId);
  const entries = ids.length
    ? await db.select({ lineId: fittingEntries.orderLineId, date: fittingEntries.date, remarks: fittingEntries.remarks, by: users.name })
      .from(fittingEntries).leftJoin(users, eq(users.id, fittingEntries.userId))
      .where(inArray(fittingEntries.orderLineId, ids)).orderBy(desc(fittingEntries.id))
    : [];
  const last = new Map<number, (typeof entries)[number]>();
  for (const e of entries) if (!last.has(e.lineId)) last.set(e.lineId, e);
  const lines = live.map((r) => {
    const l = { qty: Number(r.qty), fittedQty: Number(r.fittedQty) };
    const e = last.get(r.lineId);
    return {
      lineId: r.lineId, orderId: r.orderId, orderNumber: r.orderNumber, description: r.description, uom: r.uom, ...l,
      pct: linePct(l), warning: overFitWarning({ ...l, uom: r.uom }), lastDate: e?.date ?? null, lastRemarks: e?.remarks ?? null, lastBy: e?.by ?? null,
    };
  });
  return { lines, overall: overallPct(lines) };
}

export type FittingUpdate = { lineId: number; qtyToDate: number; remarks?: string };

/** Saves the changed lines; returns the over-fitting warnings (saved anyway, so the site record stays true). */
export async function recordFitting(db: DB, userId: number, projectId: number, date: string, updates: FittingUpdate[]): Promise<{ saved: number; warnings: string[] }> {
  if (!updates.length) throw new UserError("Enter the fitted quantity on at least one line");
  const ids = updates.map((u) => u.lineId);
  const lines = await db.select({ id: salesOrderLines.id, qty: salesOrderLines.qty, fittedQty: salesOrderLines.fittedQty, uom: salesOrderLines.uom, description: salesOrderLines.description })
    .from(salesOrderLines).innerJoin(salesOrders, eq(salesOrders.id, salesOrderLines.orderId))
    .where(and(inArray(salesOrderLines.id, ids), eq(salesOrders.projectId, projectId)));
  const byId = new Map(lines.map((l) => [l.id, l]));
  const warnings: string[] = [];
  let saved = 0;
  for (const u of updates) {
    const l = byId.get(u.lineId);
    if (!l) throw new UserError("A line does not belong to this project");
    if (!Number.isFinite(u.qtyToDate) || u.qtyToDate < 0) throw new UserError(`${l.description}: enter a quantity of 0 or more`);
    if (u.qtyToDate === Number(l.fittedQty) && !u.remarks) continue;
    await db.insert(fittingEntries).values({ projectId, orderLineId: l.id, qtyToDate: u.qtyToDate, date, remarks: u.remarks?.trim() || null, userId });
    await db.update(salesOrderLines).set({ fittedQty: u.qtyToDate }).where(eq(salesOrderLines.id, l.id));
    await audit(db, userId, "fitting", "sales_order_line", l.id, { projectId, date, remarks: u.remarks ?? null }, { fittedQty: [Number(l.fittedQty), u.qtyToDate] });
    const w = overFitWarning({ qty: Number(l.qty), fittedQty: u.qtyToDate, uom: l.uom });
    if (w) warnings.push(`${l.description}: ${w}`);
    saved++;
  }
  return { saved, warnings };
}
