/**
 * Project estimate, negotiation room and price re-check maths (client review 30 Nov 2026, topic 11).
 * Maintainer: Sirah Digital.
 *
 * Pure functions with no server-only imports, so they run in client components and unit tests
 * (tests/estimate.test.ts). `getEstimateSettings` only needs a db handle and uses the relational query API.
 *
 * Estimate of one quotation (all amounts before GST):
 *   quoted     = supply + erection − discount            (rule 3 "taxable")
 *   materials  = Σ qty × costRate                         (rule 3 "cost", the rule 10 snapshot)
 *   labour     = erection charged (before discount) × labourCostPctOfErection / 100
 *   overheads  = quoted × overheadPct / 100              (transport, site overheads, finance)
 *   totalCost  = materials + labour + overheads
 *   profit     = quoted − totalCost,  marginPct = profit / quoted × 100
 *
 * Negotiation room (price P before GST, overheads move with the price, the rest does not):
 *   cost(P)    = fixed + P × o            where fixed = materials + labour, o = overheadPct / 100
 *   margin(P)  = (P − cost(P)) / P
 *   lowest price for a minimum margin m:  P_min = fixed / (1 − o − m)
 *   break-even (0% margin):               P_be  = fixed / (1 − o)
 *   extra discount you can still give:    (1 − P_min / quoted) × 100, never below 0
 */
import type { DB } from "@/db";
import { computeQuoteTotals, type QuoteLineInput } from "./pricing";
import { round2 } from "./format";

// ---------------------------------------------------------------- settings (key "pricing")
export type EstimateSettings = {
  /** our labour cost as a % of the erection we charge (default 60) */
  labourCostPctOfErection: number;
  /** transport and overheads as a % of the quoted value (default 3) */
  overheadPct: number;
};

export const DEFAULT_ESTIMATE_SETTINGS: EstimateSettings = { labourCostPctOfErection: 60, overheadPct: 3 };

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

/** Reads the two estimate fields from the raw "pricing" settings value, with safe defaults. */
export function parseEstimateSettings(raw: unknown): EstimateSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    labourCostPctOfErection: num(o.labourCostPctOfErection, DEFAULT_ESTIMATE_SETTINGS.labourCostPctOfErection, 0, 200),
    overheadPct: num(o.overheadPct, DEFAULT_ESTIMATE_SETTINGS.overheadPct, 0, 50),
  };
}

/** Settings key "pricing": labourCostPctOfErection (default 60) and overheadPct (default 3). */
export async function getEstimateSettings(db: DB): Promise<EstimateSettings> {
  try {
    const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, "pricing") });
    return parseEstimateSettings(row?.value);
  } catch {
    return { ...DEFAULT_ESTIMATE_SETTINGS };
  }
}

// ---------------------------------------------------------------- the estimate
export type Estimate = {
  supply: number;
  erection: number;
  /** supply + erection, before discount */
  gross: number;
  discountPct: number;
  discount: number;
  /** quoted value before GST, after discount */
  quoted: number;
  materials: number;
  labour: number;
  overheads: number;
  overheadPct: number;
  labourPct: number;
  /** materials + labour: the part of the cost that does not move with the price */
  fixedCost: number;
  totalCost: number;
  profit: number;
  marginPct: number;
};

/** Margin % of a price for a cost (0 when there is no price). */
export function marginOfPrice(price: number, cost: number): number {
  const p = Number(price) || 0;
  return p ? round2(((p - (Number(cost) || 0)) / p) * 100) : 0;
}

/** Project estimate of a quotation from its lines (qty 0 lines are ignored, rule 3). */
export function computeEstimate(lines: readonly QuoteLineInput[], discountPct: number, settings: EstimateSettings = DEFAULT_ESTIMATE_SETTINGS): Estimate {
  const t = computeQuoteTotals(lines, discountPct, 0);
  const labourPct = Number(settings.labourCostPctOfErection) || 0;
  const overheadPct = Number(settings.overheadPct) || 0;
  const labour = round2((t.erection * labourPct) / 100);
  const overheads = round2((t.taxable * overheadPct) / 100);
  const fixedCost = round2(t.cost + labour);
  const totalCost = round2(fixedCost + overheads);
  const profit = round2(t.taxable - totalCost);
  return {
    supply: t.supply, erection: t.erection, gross: t.gross, discountPct: Number(discountPct) || 0, discount: t.discount, quoted: t.taxable,
    materials: t.cost, labour, overheads, overheadPct, labourPct, fixedCost, totalCost, profit, marginPct: marginOfPrice(t.taxable, totalCost),
  };
}

/** Total cost at a different price: overheads follow the price, materials and labour stay the same. */
export function costAtPrice(est: Pick<Estimate, "fixedCost" | "overheadPct">, price: number): number {
  return round2(est.fixedCost + ((Number(price) || 0) * est.overheadPct) / 100);
}

/** Price (before GST) that gives exactly `marginPct`, or null when no price can reach it. */
export function priceForMargin(est: Pick<Estimate, "fixedCost" | "overheadPct">, marginPct: number): number | null {
  const denom = 1 - est.overheadPct / 100 - (Number(marginPct) || 0) / 100;
  if (denom <= 0) return null;
  return round2(est.fixedCost / denom);
}

export type NegotiationRoom = {
  minMarginPct: number;
  /** lowest price (before GST) that still keeps the minimum margin; null when unreachable */
  minPrice: number | null;
  /** price at 0% margin */
  breakEven: number | null;
  /** extra discount % off today's quoted value you can still give and keep the minimum margin (0 when already below) */
  maxDiscountPct: number;
  /** same in rupees */
  maxDiscountAmount: number;
  /** current margin minus the minimum, in percentage points (negative when already below) */
  headroomPts: number;
  belowMinimum: boolean;
  /** true when the quote is already priced below cost */
  loss: boolean;
};

/** How far the price can come down before the margin hits the minimum, and the break-even price. */
export function negotiationRoom(est: Estimate, minMarginPct: number): NegotiationRoom {
  const m = Number(minMarginPct) || 0;
  const minPrice = priceForMargin(est, m);
  const breakEven = priceForMargin(est, 0);
  const room = minPrice != null && est.quoted > 0 ? Math.max(0, est.quoted - minPrice) : 0;
  return {
    minMarginPct: m,
    minPrice,
    breakEven,
    maxDiscountPct: est.quoted > 0 ? round2((room / est.quoted) * 100) : 0,
    maxDiscountAmount: round2(room),
    headroomPts: round2(est.marginPct - m),
    belowMinimum: est.quoted > 0 && est.marginPct < m,
    loss: est.quoted > 0 && est.profit < 0,
  };
}

export type WhatIf = {
  extraDiscountPct: number;
  /** new price before GST */
  price: number;
  cost: number;
  profit: number;
  marginPct: number;
  /** the whole discount off the gross (supply + erection) the customer would see */
  totalDiscountPct: number;
};

/** What happens to the margin if the client takes `extraDiscountPct` more off today's quoted value. */
export function whatIfDiscount(est: Estimate, extraDiscountPct: number): WhatIf {
  const d = Math.min(100, Math.max(0, Number(extraDiscountPct) || 0));
  const price = round2(est.quoted * (1 - d / 100));
  const cost = costAtPrice(est, price);
  return {
    extraDiscountPct: d,
    price,
    cost,
    profit: round2(price - cost),
    marginPct: marginOfPrice(price, cost),
    totalDiscountPct: est.gross > 0 ? round2((1 - price / est.gross) * 100) : 0,
  };
}

// ---------------------------------------------------------------- re-check today's prices
/** One quotation line compared with the item's latest cost now (rule 1, with date and vendor). */
export type PriceCheckDetail = {
  lineId: number;
  itemId: number;
  description: string;
  /** short name for headlines, e.g. "Pipe GI 80NB" */
  label: string;
  qty: number;
  oldRate: number;
  newRate: number;
  oldDate: string | null;
  newDate: string | null;
  oldVendorId: number | null;
  newVendorId: number | null;
  newSource: "purchase" | "list" | "manual";
  /** % change of the cost rate (0 when the old rate was 0) */
  changePct: number;
  /** qty × (newRate − oldRate): how much the total cost moves because of this line */
  impact: number;
};

export type PriceCheckInput = Omit<PriceCheckDetail, "changePct" | "impact">;

/** % change from an old rate to a new one, 2dp (0 when the old rate is 0). */
export function pctChange(oldRate: number, newRate: number): number {
  const o = Number(oldRate) || 0;
  return o ? round2((((Number(newRate) || 0) - o) / o) * 100) : 0;
}

/** Adds change % and rupee impact to each compared line, biggest rupee movers first. */
export function diffPriceCheck(lines: readonly PriceCheckInput[]): PriceCheckDetail[] {
  return lines
    .map((l) => ({ ...l, changePct: pctChange(l.oldRate, l.newRate), impact: round2((Number(l.qty) || 0) * ((Number(l.newRate) || 0) - (Number(l.oldRate) || 0))) }))
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact) || Math.abs(b.changePct) - Math.abs(a.changePct) || a.lineId - b.lineId);
}

/** True when the cost, its date or its supplier changed. */
export const detailChanged = (d: Pick<PriceCheckDetail, "oldRate" | "newRate" | "oldDate" | "newDate" | "oldVendorId" | "newVendorId">) =>
  round2(d.oldRate) !== round2(d.newRate) || (d.oldDate ?? null) !== (d.newDate ?? null) || (d.oldVendorId ?? null) !== (d.newVendorId ?? null);

/** Lines whose cost rate moved, biggest rupee impact first. */
export const movers = (details: readonly PriceCheckDetail[]) => details.filter((d) => round2(d.oldRate) !== round2(d.newRate));

export type PriceCheckResult = {
  before: Estimate;
  after: Estimate;
  details: PriceCheckDetail[];
  /** total cost change in rupees (after − before) */
  costChange: number;
  /** margin change in percentage points (after − before) */
  marginChangePts: number;
  headline: string;
};

/**
 * Re-checks a quotation against new cost rates. `lines` carry the quotation line id; `newRates` maps
 * line id → the new cost rate (lines not in the map keep their cost). Selling rates never change.
 */
export function recheckEstimate(
  lines: readonly (QuoteLineInput & { id: number })[],
  discountPct: number,
  settings: EstimateSettings,
  details: readonly PriceCheckInput[],
): PriceCheckResult {
  const byLine = new Map(details.map((d) => [d.lineId, d.newRate]));
  const before = computeEstimate(lines, discountPct, settings);
  const after = computeEstimate(lines.map((l) => (byLine.has(l.id) ? { ...l, costRate: byLine.get(l.id)! } : l)), discountPct, settings);
  const diff = diffPriceCheck(details);
  return {
    before, after, details: diff,
    costChange: round2(after.totalCost - before.totalCost),
    marginChangePts: round2(after.marginPct - before.marginPct),
    headline: priceCheckHeadline(diff, before.marginPct, after.marginPct),
  };
}

const fmtPct1 = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;

/** "Pipe GI 80NB up 4.2%. Margin 18.1% → 15.3%" (or "No cost changes. Margin stays 18.1%"). */
export function priceCheckHeadline(details: readonly PriceCheckDetail[], marginBefore: number, marginAfter: number): string {
  const moved = movers(details);
  const top = moved[0];
  const others = moved.length - 1;
  const lead = top
    ? `${top.label} ${top.changePct >= 0 ? "up" : "down"} ${fmtPct1(Math.abs(top.changePct))}${others > 0 ? ` and ${others} more item${others === 1 ? "" : "s"} changed` : ""}.`
    : "No cost changes.";
  const m = round2(marginBefore) === round2(marginAfter) ? `Margin stays ${fmtPct1(marginBefore)}` : `Margin ${fmtPct1(marginBefore)} → ${fmtPct1(marginAfter)}`;
  return `${lead} ${m}`;
}

/** Reads a details JSON value saved in quotation_price_checks back into typed rows (bad rows dropped). */
export function parseCheckDetails(raw: unknown): PriceCheckDetail[] {
  if (!Array.isArray(raw)) return [];
  const out: PriceCheckDetail[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const lineId = Number(o.lineId), itemId = Number(o.itemId);
    if (!Number.isInteger(lineId) || !Number.isInteger(itemId)) continue;
    const oldRate = Number(o.oldRate) || 0, newRate = Number(o.newRate) || 0, qty = Number(o.qty) || 0;
    const str = (v: unknown) => (typeof v === "string" && v ? v : null);
    const id = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
    out.push({
      lineId, itemId, qty, oldRate, newRate,
      description: typeof o.description === "string" ? o.description : "",
      label: typeof o.label === "string" && o.label ? o.label : typeof o.description === "string" ? o.description.slice(0, 40) : "Item",
      oldDate: str(o.oldDate), newDate: str(o.newDate), oldVendorId: id(o.oldVendorId), newVendorId: id(o.newVendorId),
      newSource: o.newSource === "purchase" || o.newSource === "list" || o.newSource === "manual" ? o.newSource : "list",
      changePct: Number.isFinite(Number(o.changePct)) ? Number(o.changePct) : pctChange(oldRate, newRate),
      impact: Number.isFinite(Number(o.impact)) ? Number(o.impact) : round2(qty * (newRate - oldRate)),
    });
  }
  return out;
}

/** Short item label for headlines: group + size ("Pipe GI 80NB"), else the item name. */
export function itemLabel(it: { groupName?: string | null; size?: string | null; name?: string | null }): string {
  const g = (it.groupName ?? "").trim();
  const s = (it.size ?? "").trim();
  if (g) return s && !g.includes(s) ? `${g} ${s}` : g;
  return (it.name ?? "Item").trim().slice(0, 60);
}

// ---------------------------------------------------------------- estimated vs actual
/** Gap between the margin we won at and the margin we actually made, in percentage points (actual − estimated). */
export function marginGap(estimatedPct: number, actualPct: number): number {
  return round2((Number(actualPct) || 0) - (Number(estimatedPct) || 0));
}

/** Rows sorted worst first: jobs with an actual result by gap (most negative first), then jobs with nothing booked yet. */
export function sortByGap<T extends { gapPts: number | null }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => (a.gapPts == null ? 1 : 0) - (b.gapPts == null ? 1 : 0) || (a.gapPts ?? 0) - (b.gapPts ?? 0));
}
