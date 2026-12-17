/**
 * Pricing rules for quotations (CONVENTIONS business rules 1 to 3). Maintainer: Sirah Digital.
 *
 * Pure functions (no server-only imports) so they can be used in client components and unit tests.
 * `getPricingSettings` only needs a Drizzle db handle and uses the relational query API, so it adds
 * no runtime imports either.
 */
import type { DB } from "@/db";
import { marginPct, round2 } from "./format";
import { effectiveCost } from "./landed-cost";

/** Rule 11: when a quotation needs internal approval before it can be sent. */
export type ApprovalMode = "off" | "below_margin" | "all";
export const APPROVAL_MODES: readonly ApprovalMode[] = ["off", "below_margin", "all"] as const;
export const APPROVAL_MODE_LABEL: Record<ApprovalMode, string> = {
  off: "Off",
  below_margin: "Only below minimum margin",
  all: "All quotations",
};

/** v5: highest discount % each tier may give or approve (Quotation Reference Pack: 2 / 4 / 6). */
export type DiscountTiers = { sales: number; operations: number; owner: number };
export const DEFAULT_DISCOUNT_TIERS: DiscountTiers = { sales: 2, operations: 4, owner: 6 };

export type PricingSettings = {
  defaultMarkupPct: number;
  minMarginPct: number;
  gstPct: number;
  quoteValidityDays: number;
  approvalMode: ApprovalMode;
  /** v6: quotations whose grand total is below this amount (INR) skip the owner's approval; 0 = always check */
  noApprovalBelow: number;
  /** v5 */
  discountTiers: DiscountTiers;
  /** v5: false = sales may not give any discount on their own */
  salesDiscountEnabled: boolean;
  /** v5: target margin % on the estimate */
  targetMarginPct: number;
  /** v5: fixed overhead (INR) added to a new quotation's estimate */
  defaultFixedOverhead: number;
};

export const DEFAULT_PRICING: PricingSettings = {
  defaultMarkupPct: 40, minMarginPct: 15, gstPct: 18, quoteValidityDays: 30, approvalMode: "below_margin", noApprovalBelow: 0,
  discountTiers: { ...DEFAULT_DISCOUNT_TIERS }, salesDiscountEnabled: true, targetMarginPct: 12, defaultFixedOverhead: 0,
};

export function parseApprovalMode(v: unknown): ApprovalMode {
  return typeof v === "string" && (APPROVAL_MODES as readonly string[]).includes(v) ? (v as ApprovalMode) : DEFAULT_PRICING.approvalMode;
}

function num(v: unknown, fallback: number, min = 0, max = 1000): number {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

/** Normalises a raw settings value (unknown JSON) into PricingSettings with safe defaults. */
export function parsePricingSettings(raw: unknown): PricingSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    defaultMarkupPct: num(o.defaultMarkupPct, DEFAULT_PRICING.defaultMarkupPct),
    minMarginPct: num(o.minMarginPct, DEFAULT_PRICING.minMarginPct, -100, 100),
    gstPct: num(o.gstPct, DEFAULT_PRICING.gstPct, 0, 100),
    quoteValidityDays: Math.round(num(o.quoteValidityDays, DEFAULT_PRICING.quoteValidityDays, 1, 3650)),
    approvalMode: parseApprovalMode(o.approvalMode),
    noApprovalBelow: num(o.noApprovalBelow, 0, 0, 1e10),
    discountTiers: parseDiscountTiers(o.discountTiers),
    salesDiscountEnabled: typeof o.salesDiscountEnabled === "boolean" ? o.salesDiscountEnabled : DEFAULT_PRICING.salesDiscountEnabled,
    targetMarginPct: num(o.targetMarginPct, DEFAULT_PRICING.targetMarginPct, -100, 100),
    defaultFixedOverhead: num(o.defaultFixedOverhead, DEFAULT_PRICING.defaultFixedOverhead, 0, 1e9),
  };
}

/** Tiers must rise: sales <= operations <= owner (a bad value falls back to the default for that tier). */
export function parseDiscountTiers(raw: unknown): DiscountTiers {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const sales = num(o.sales, DEFAULT_DISCOUNT_TIERS.sales, 0, 100);
  const operations = Math.max(sales, num(o.operations, DEFAULT_DISCOUNT_TIERS.operations, 0, 100));
  const owner = Math.max(operations, num(o.owner, DEFAULT_DISCOUNT_TIERS.owner, 0, 100));
  return { sales, operations, owner };
}

/** Reads settings key "pricing" ({defaultMarkupPct,minMarginPct,gstPct,quoteValidityDays,approvalMode} + v5 discountTiers,
 * salesDiscountEnabled, targetMarginPct, defaultFixedOverhead), defaults 40/15/18/30/below_margin, {2,4,6}/true/12/0. */
export async function getPricingSettings(db: DB): Promise<PricingSettings> {
  try {
    const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, "pricing") });
    return parsePricingSettings(row?.value);
  } catch {
    return { ...DEFAULT_PRICING, discountTiers: { ...DEFAULT_DISCOUNT_TIERS } };
  }
}

/** Minimal item shape needed for pricing. */
export type PriceableItem = {
  lastPurchaseRate?: number | null;
  lastPurchaseDate?: string | null;
  lastPurchaseVendorId?: number | null;
  listPrice?: number | null;
  markupPct?: number | null;
  erectionRate?: number | null;
  /** v5: landed cost per unit from the latest posted bill (preferred cost basis when set) */
  landedCost?: number | null;
};

/** Rule 1 (v5): quote cost basis = landedCost when set, else lastPurchaseRate ?? listPrice ?? 0 (see effectiveCost). */
export function latestCost(item: PriceableItem): number {
  return effectiveCost(item);
}

/**
 * Rule 2: suggested rates. markupPct = quotation markup; when null/undefined falls back to the
 * item's own markupPct, then to the default 40%.
 */
export function suggestRates(item: PriceableItem, markupPct?: number | null): { costRate: number; supplyRate: number; erectionRate: number } {
  const costRate = round2(latestCost(item));
  const m = Number(markupPct ?? item.markupPct ?? DEFAULT_PRICING.defaultMarkupPct);
  const markup = Number.isFinite(m) ? m : DEFAULT_PRICING.defaultMarkupPct;
  return {
    costRate,
    supplyRate: round2(costRate * (1 + markup / 100)),
    erectionRate: round2(Number(item.erectionRate ?? 0) || 0),
  };
}

export type QuoteLineInput = { qty: number; supplyRate: number; erectionRate: number; costRate?: number | null };

export type QuoteTotals = {
  supply: number;
  erection: number;
  /** supply + erection */
  gross: number;
  discount: number;
  /** supply + erection − discount (taxable value, excl. GST) */
  taxable: number;
  tax: number;
  grand: number;
  cost: number;
  /** material margin % after the supply share of the discount: (netSupply − cost) / netSupply */
  marginPct: number;
  /** count of lines with qty > 0 */
  lineCount: number;
};

/**
 * Rule 3: quotation totals. Lines with qty ≤ 0 (or non-finite) are ignored.
 * supply = Σ qty×supplyRate; erection = Σ qty×erectionRate; discount = (supply+erection)×discountPct/100;
 * tax = (supply+erection−discount)×gstPct/100; grand = supply+erection−discount+tax; cost = Σ qty×costRate.
 */
export function computeQuoteTotals(lines: readonly QuoteLineInput[], discountPct = 0, gstPct = 18): QuoteTotals {
  let supply = 0, erection = 0, cost = 0, lineCount = 0;
  for (const l of lines) {
    const q = Number(l.qty);
    if (!Number.isFinite(q) || q <= 0) continue;
    lineCount++;
    supply += q * (Number(l.supplyRate) || 0);
    erection += q * (Number(l.erectionRate) || 0);
    cost += q * (Number(l.costRate ?? 0) || 0);
  }
  supply = round2(supply);
  erection = round2(erection);
  cost = round2(cost);
  const d = Number(discountPct) || 0;
  const g = Number(gstPct) || 0;
  const gross = round2(supply + erection);
  const discount = round2((gross * d) / 100);
  const taxable = round2(gross - discount);
  const tax = round2((taxable * g) / 100);
  const grand = round2(taxable + tax);
  const netSupply = supply - (supply * d) / 100;
  return { supply, erection, gross, discount, taxable, tax, grand, cost, marginPct: round2(marginPct(netSupply, cost)), lineCount };
}

/** Material margin % of one line: (supplyRate − costRate) / supplyRate × 100 (0 when no supply rate). */
export function lineMarginPct(line: { supplyRate: number; costRate?: number | null }): number {
  return round2(marginPct(Number(line.supplyRate) || 0, Number(line.costRate ?? 0) || 0));
}

/** Pricing warning for a line: "below_cost" when supply < cost, "low_margin" when margin < min. */
export function linePriceWarning(line: { supplyRate: number; costRate?: number | null }, minMarginPct: number): "below_cost" | "low_margin" | null {
  const cost = Number(line.costRate ?? 0) || 0;
  if (cost <= 0) return null;
  if ((Number(line.supplyRate) || 0) < cost) return "below_cost";
  if (lineMarginPct(line) < minMarginPct) return "low_margin";
  return null;
}

// ---------------------------------------------------------------- rule 10: cost snapshot with date
/** Where a quotation line's cost came from: a posted purchase, the master list price, or typed by hand. */
export type CostSource = "purchase" | "list" | "manual";

export type CostSnapshot = { costRate: number; costDate: string | null; costVendorId: number | null; costSource: CostSource };

/**
 * Rule 10: the cost snapshot stored on a quotation line built from an item.
 * costSource is `purchase` when lastPurchaseRate is set (same test as rule 1), else `list`.
 */
export function costSnapshot(item: PriceableItem): CostSnapshot {
  const costRate = round2(latestCost(item));
  if (item.lastPurchaseRate != null && Number.isFinite(Number(item.lastPurchaseRate))) {
    return { costRate, costDate: item.lastPurchaseDate ?? null, costVendorId: item.lastPurchaseVendorId ?? null, costSource: "purchase" };
  }
  return { costRate, costDate: null, costVendorId: null, costSource: "list" };
}

export const parseCostSource = (v: unknown): CostSource | null => (v === "purchase" || v === "list" || v === "manual" ? v : null);

/** Stale-price windows (days): volatile items (pipes, steel) 7 days, everything else 90 days. */
export const STALE_DAYS_VOLATILE = 7;
export const STALE_DAYS_DEFAULT = 90;
export const staleDaysFor = (volatile: boolean | null | undefined) => (volatile ? STALE_DAYS_VOLATILE : STALE_DAYS_DEFAULT);

/** Whole days between a YYYY-MM-DD date and today (YYYY-MM-DD); null for a missing/invalid date. */
export function costAgeDays(costDate: string | null | undefined, today: string): number | null {
  if (!costDate || !/^\d{4}-\d{2}-\d{2}/.test(costDate) || !/^\d{4}-\d{2}-\d{2}/.test(today)) return null;
  const a = Date.parse(costDate.slice(0, 10) + "T00:00:00Z"), b = Date.parse(today.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}

/** True when a dated purchase cost is older than the stale window for the item. Undated costs are never "stale" (they are shown as list/manual). */
export function isCostStale(costDate: string | null | undefined, volatile: boolean | null | undefined, today: string): boolean {
  const age = costAgeDays(costDate, today);
  return age != null && age > staleDaysFor(volatile);
}

/**
 * Stale warning for a quote line: a dated purchase cost past its window, or a list price on a fast-moving item
 * (pipes, cable), which nobody has checked with a supplier yet.
 */
export function isLineCostStale(source: CostSource | null | undefined, costDate: string | null | undefined, volatile: boolean | null | undefined, today: string): boolean {
  return source === "purchase" ? isCostStale(costDate, volatile, today) : source === "list" && !!volatile;
}

// ---------------------------------------------------------------- rule 11: approval
/**
 * Approval status of a quotation. "changes_requested" = the owner sent it back with notes; the team updates it and
 * sends it back for approval. Older rows store that as "rejected", which reads the same.
 */
export type ApprovalStatus = "not_required" | "pending" | "approved" | "changes_requested";
/** Database values that mean the owner asked for changes ("rejected" is the older name). */
export const CHANGES_REQUESTED_VALUES = ["changes_requested", "rejected"] as const;
export const parseApprovalStatus = (v: unknown): ApprovalStatus =>
  v === "pending" || v === "approved" ? v : v === "changes_requested" || v === "rejected" ? "changes_requested" : "not_required";

export const REFILL_APPROVAL_REASON = "Refill quotations always need the owner's approval";
/** The quotation system that marks a refill quotation (started from the Refill tracker, or set to refilling). */
export const REFILL_SYSTEM = "extinguisher_refill";
export const isRefillQuote = (q: { system?: string | null }) => q.system === REFILL_SYSTEM;

export type ApprovalLine = { qty: number; supplyRate: number; erectionRate?: number; costRate?: number | null };

/**
 * Why a quotation needs approval (empty array = it does not).
 * - mode "all": always.
 * - mode "below_margin": any quantified line below cost or under the minimum margin (rule 11), any quantified line
 *   with no price at all (an unmatched BOQ row left at 0), or the whole quote's material margin after discount
 *   under the minimum (a big discount can push a healthy quote under).
 * - mode "off": never.
 * - a refill quotation (opts.refill): always, in every mode.
 */
export function approvalReasons(lines: readonly ApprovalLine[], opts: { mode: ApprovalMode; minMarginPct: number; discountPct?: number; gstPct?: number; noApprovalBelow?: number; refill?: boolean }): string[] {
  // owner meeting 17 Dec 2026: a refill quotation always goes to the owner, whatever the mode, size or margin
  if (opts.refill) {
    const rest = approvalReasons(lines, { ...opts, refill: false });
    return [REFILL_APPROVAL_REASON, ...rest.filter((r) => r !== REFILL_APPROVAL_REASON)];
  }
  if (opts.mode === "off") return [];
  // v6: small quotations (grand total under the owner's limit) go straight to the client; lines with no price are still caught
  if ((opts.noApprovalBelow ?? 0) > 0) {
    const live = lines.filter((l) => Number(l.qty) > 0);
    const t = computeQuoteTotals(live.map((l) => ({ qty: l.qty, supplyRate: l.supplyRate, erectionRate: l.erectionRate ?? 0, costRate: l.costRate ?? 0 })), opts.discountPct ?? 0, opts.gstPct ?? 0);
    const unpriced = live.filter((l) => !(Number(l.supplyRate) > 0) && !(Number(l.erectionRate ?? 0) > 0)).length;
    if (t.grand < opts.noApprovalBelow! && !unpriced) return [];
  }
  if (opts.mode === "all") return ["All quotations need approval before sending"];
  const active = lines.filter((l) => Number(l.qty) > 0);
  const below = active.filter((l) => linePriceWarning(l, opts.minMarginPct) === "below_cost").length;
  const low = active.filter((l) => linePriceWarning(l, opts.minMarginPct) === "low_margin").length;
  const unpriced = active.filter((l) => !(Number(l.supplyRate) > 0) && !(Number(l.erectionRate ?? 0) > 0)).length;
  const out: string[] = [];
  if (unpriced) out.push(`${unpriced} line${unpriced === 1 ? " has" : "s have"} no price (0.00)`);
  if (below) out.push(`${below} line${below === 1 ? " is" : "s are"} priced below cost`);
  if (low) out.push(`${low} line${low === 1 ? " is" : "s are"} under the ${opts.minMarginPct}% minimum margin`);
  if (!out.length) {
    const t = computeQuoteTotals(active.map((l) => ({ qty: l.qty, supplyRate: l.supplyRate, erectionRate: l.erectionRate ?? 0, costRate: l.costRate ?? 0 })), opts.discountPct ?? 0, opts.gstPct ?? 0);
    if (t.supply > 0 && t.cost > 0 && t.marginPct < opts.minMarginPct) out.push(`Overall margin after discount is ${t.marginPct}%, under the ${opts.minMarginPct}% minimum`);
  }
  return out;
}

export const needsApproval = (lines: readonly ApprovalLine[], opts: Parameters<typeof approvalReasons>[1]) => approvalReasons(lines, opts).length > 0;

/**
 * Sending / emailing / marking won is blocked while approval is needed and not granted, and always while the owner's
 * requested changes are open (the team sends it back for approval first).
 */
export const approvalBlocks = (needs: boolean, status: string) => {
  const s = parseApprovalStatus(status);
  return s === "changes_requested" || (needs && s !== "approved");
};

/**
 * Status after the quote's priced content changed (edit, refresh prices).
 * - no longer needs approval → not_required
 * - changes requested stays changes requested until the team sends it back for approval (with a reply)
 * - approved → pending (needs a fresh look), pending stays pending
 * - not_required stays not_required (the panel shows "Approval needed" until someone requests it)
 */
export function approvalAfterChange(current: string, needs: boolean): ApprovalStatus {
  const s = parseApprovalStatus(current);
  if (s === "changes_requested") return s;
  if (!needs) return "not_required";
  return s === "approved" ? "pending" : s;
}
