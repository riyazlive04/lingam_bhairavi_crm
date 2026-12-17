/**
 * Database loaders for the quotation estimate (client review 30 Nov 2026, topic 11). Maintainer: Sirah Digital.
 * The maths lives in ./estimate.ts (pure, unit tested). This file only reads the database.
 *
 * - currentCostInputs: each item line's cost snapshot vs the item's latest cost now (rule 1, rule 10)
 * - loadPriceChecks:   the re-check history of a quotation
 * - actualsForQuotations: what a won quotation actually made, from its project (rule 5) or its orders (rule 17)
 * - quotedVsActual:    every won quotation, estimated margin vs actual margin, worst first
 */
import type { CompanyKey } from "./companies";
import "server-only";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, projects, quotationLines, quotationPriceChecks, quotations, salesOrders, users, vendors } from "@/db/schema";
import { projectCostSummary } from "./costing";
import { costSnapshot } from "./pricing";
import { orderPnl, orderProfitability, type OrderPnl } from "./reports";
import { round2 } from "./format";
import {
  computeEstimate, getEstimateSettings, itemLabel, marginGap, marginOfPrice, parseCheckDetails, sortByGap,
  type Estimate, type EstimateSettings, type PriceCheckDetail, type PriceCheckInput,
} from "./estimate";

type LineRow = typeof quotationLines.$inferSelect;

// ---------------------------------------------------------------- re-check inputs
/**
 * For every item-linked line with qty > 0: the cost snapshot on the line (old) and the item's latest cost now (new),
 * with dates and vendors. Lines whose item no longer exists, or free-text lines, are left out.
 */
export async function currentCostInputs(db: DB, lines: readonly LineRow[]): Promise<PriceCheckInput[]> {
  const active = lines.filter((l) => l.itemId != null && Number(l.qty) > 0);
  const ids = [...new Set(active.map((l) => l.itemId!))];
  if (!ids.length) return [];
  const rows = await db.select().from(items).where(inArray(items.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: PriceCheckInput[] = [];
  for (const l of active) {
    const it = byId.get(l.itemId!);
    if (!it) continue;
    const snap = costSnapshot(it);
    out.push({
      lineId: l.id, itemId: it.id, description: l.description, label: itemLabel(it), qty: Number(l.qty),
      oldRate: round2(Number(l.costRate) || 0), newRate: snap.costRate,
      oldDate: l.costDate ?? null, newDate: snap.costDate,
      oldVendorId: l.costVendorId ?? null, newVendorId: snap.costVendorId, newSource: snap.costSource,
    });
  }
  return out;
}

// ---------------------------------------------------------------- history
export type PriceCheckRow = {
  id: number;
  createdAt: Date;
  userName: string | null;
  costBefore: number;
  costAfter: number;
  marginPctBefore: number;
  marginPctAfter: number;
  applied: boolean;
  details: PriceCheckDetail[];
};

/** Re-checks of one quotation, newest first. */
export async function loadPriceChecks(db: DB, quotationId: number, limit = 20): Promise<PriceCheckRow[]> {
  const rows = await db.select({ c: quotationPriceChecks, userName: users.name }).from(quotationPriceChecks)
    .leftJoin(users, eq(users.id, quotationPriceChecks.userId))
    .where(eq(quotationPriceChecks.quotationId, quotationId))
    .orderBy(desc(quotationPriceChecks.createdAt), desc(quotationPriceChecks.id))
    .limit(limit);
  return rows.map(({ c, userName }) => ({
    id: c.id, createdAt: c.createdAt, userName: userName ?? null,
    costBefore: Number(c.costBefore), costAfter: Number(c.costAfter),
    marginPctBefore: Number(c.marginPctBefore), marginPctAfter: Number(c.marginPctAfter),
    applied: c.applied, details: parseCheckDetails(c.details),
  }));
}

/** Vendor id → name. */
export async function vendorNameMap(db: DB, ids: (number | null | undefined)[]): Promise<Map<number, string>> {
  const uniq = [...new Set(ids.filter((x): x is number => x != null))];
  if (!uniq.length) return new Map();
  const rows = await db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(inArray(vendors.id, uniq));
  return new Map(rows.map((r) => [r.id, r.name]));
}

// ---------------------------------------------------------------- actuals
export type ActualResult = {
  kind: "project" | "orders";
  /** "PRJ/0004" or "LBE/SO/..." */
  refs: { label: string; href: string }[];
  /** contract value (project) or revenue invoiced less credit notes (orders), before GST */
  value: number;
  cost: number;
  profit: number;
  marginPct: number;
  /** false while nothing has been spent (project) or billed (orders) yet */
  hasActual: boolean;
  /** true once the project is completed/closed or the orders are fully delivered/closed */
  final: boolean;
  status: string;
};

const FINAL_PROJECT = new Set(["completed", "closed"]);
const FINAL_ORDER = new Set(["delivered", "closed"]);

/**
 * Actual result of won quotations. A quotation with a project (projects.quotationId) uses the project actual cost
 * (rule 5, margin on contract value). Without a project it uses its sales orders (salesOrders.quotationId, rule 17).
 */
export async function actualsForQuotations(db: DB, quotationIds: number[]): Promise<Map<number, ActualResult>> {
  const out = new Map<number, ActualResult>();
  const ids = [...new Set(quotationIds)];
  if (!ids.length) return out;
  const [projRows, orderRows] = await Promise.all([
    db.select({ id: projects.id, quotationId: projects.quotationId }).from(projects).where(inArray(projects.quotationId, ids)).orderBy(asc(projects.id)),
    db.select({ id: salesOrders.id, quotationId: salesOrders.quotationId }).from(salesOrders)
      .where(and(inArray(salesOrders.quotationId, ids), ne(salesOrders.status, "cancelled"))).orderBy(asc(salesOrders.id)),
  ]);
  const costs = await projectCostSummary(db, projRows.map((p) => p.id));
  const costById = new Map(costs.map((c) => [c.projectId, c]));
  for (const p of projRows) {
    const c = costById.get(p.id);
    if (!c || p.quotationId == null) continue;
    const prev = out.get(p.quotationId);
    const value = round2((prev?.value ?? 0) + c.contractValue);
    const cost = round2((prev?.cost ?? 0) + c.actualCost);
    out.set(p.quotationId, {
      kind: "project", refs: [...(prev?.refs ?? []), { label: `${c.code} · ${c.name}`, href: `/projects/${c.projectId}` }],
      value, cost, profit: round2(value - cost), marginPct: marginOfPrice(value, cost),
      hasActual: (prev?.hasActual ?? false) || c.actualCost > 0,
      final: (prev?.final ?? true) && FINAL_PROJECT.has(c.status), status: c.status,
    });
  }
  const orderOnly = orderRows.filter((o) => o.quotationId != null && !out.has(o.quotationId));
  if (orderOnly.length) {
    const want = new Set(orderOnly.map((o) => o.id));
    const pnl: OrderPnl[] = want.size > 3
      ? (await orderProfitability(db)).filter((r) => want.has(r.orderId))
      : (await Promise.all([...want].map((orderId) => orderPnl(db, { orderId })))).filter((r): r is OrderPnl => r != null);
    const pnlById = new Map(pnl.map((r) => [r.orderId, r]));
    for (const o of orderOnly) {
      const r = pnlById.get(o.id);
      if (!r) continue;
      const qid = o.quotationId!;
      const prev = out.get(qid);
      const value = round2((prev?.value ?? 0) + r.revenue);
      const cost = round2((prev?.cost ?? 0) + r.cost);
      out.set(qid, {
        kind: "orders", refs: [...(prev?.refs ?? []), { label: r.number, href: `/orders/${r.orderId}` }],
        value, cost, profit: round2(value - cost), marginPct: marginOfPrice(value, cost),
        hasActual: value > 0, final: (prev?.final ?? true) && FINAL_ORDER.has(r.status), status: r.status,
      });
    }
  }
  return out;
}

/** Estimate of each quotation from its saved lines (one query for all lines). */
export async function estimatesForQuotations(db: DB, quotes: { id: number; discountPct: number }[], settings?: EstimateSettings): Promise<Map<number, Estimate>> {
  const out = new Map<number, Estimate>();
  if (!quotes.length) return out;
  const s = settings ?? await getEstimateSettings(db);
  const lines = await db.select({
    quotationId: quotationLines.quotationId, qty: quotationLines.qty, supplyRate: quotationLines.supplyRate,
    erectionRate: quotationLines.erectionRate, costRate: quotationLines.costRate,
  }).from(quotationLines).where(inArray(quotationLines.quotationId, quotes.map((q) => q.id)));
  const byQuote = new Map<number, typeof lines>();
  for (const l of lines) {
    const arr = byQuote.get(l.quotationId);
    if (arr) arr.push(l);
    else byQuote.set(l.quotationId, [l]);
  }
  for (const q of quotes) out.set(q.id, computeEstimate(byQuote.get(q.id) ?? [], q.discountPct, s));
  return out;
}

// ---------------------------------------------------------------- report: quoted margin vs actual margin
export type QuotedVsActualRow = {
  quotationId: number;
  number: string;
  customerName: string;
  projectName: string | null;
  closedAt: Date | null;
  estimate: Estimate;
  actual: ActualResult | null;
  /** actual margin − estimated margin in percentage points; null until something is booked */
  gapPts: number | null;
};

/** Every won quotation with its estimated margin and what it actually made, worst gap first. */
export async function quotedVsActual(db: DB, opts: { q?: string; company?: CompanyKey } = {}): Promise<QuotedVsActualRow[]> {
  const won = await db.select({
    id: quotations.id, number: quotations.number, discountPct: quotations.discountPct, projectName: quotations.projectName,
    closedAt: quotations.closedAt, customerName: customers.name,
  }).from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId))
    .where(and(eq(quotations.status, "won"), opts.company ? eq(quotations.company, opts.company) : undefined)).orderBy(desc(quotations.closedAt), desc(quotations.id));
  const term = opts.q?.trim().toLowerCase();
  const rows = term
    ? won.filter((w) => [w.number, w.customerName, w.projectName ?? ""].some((s) => s.toLowerCase().includes(term)))
    : won;
  if (!rows.length) return [];
  const [estimates, actuals] = await Promise.all([
    estimatesForQuotations(db, rows),
    actualsForQuotations(db, rows.map((r) => r.id)),
  ]);
  return sortByGap(rows.map((r) => {
    const estimate = estimates.get(r.id)!;
    const actual = actuals.get(r.id) ?? null;
    return {
      quotationId: r.id, number: r.number, customerName: r.customerName, projectName: r.projectName, closedAt: r.closedAt,
      estimate, actual, gapPts: actual?.hasActual ? marginGap(estimate.marginPct, actual.marginPct) : null,
    };
  }));
}
