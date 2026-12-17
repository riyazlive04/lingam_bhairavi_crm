/**
 * v5 price controls (Quotation Reference Pack, pages 4 to 7). Maintainer: Sirah Digital.
 *
 * Pure functions only (no server imports) so they are safe in unit tests and client components.
 * - Line floor   = line cost x (1 + floor markup %), floor % from the item override, else its price category.
 * - Project floor = (total cost + fixed overhead) / (1 - target margin %). Final price must meet BOTH floors.
 * - Discount authority: 0 to sales% sales (if enabled), up to operations% operations, up to owner% owner.
 *   Above owner% is never blocked: it simply needs the owner's approval (the owner may approve any discount).
 * - Below a floor needs the owner's approval before the quote goes out (owner meeting 17 Dec 2026). When the owner
 *   approves below a floor, below cost or above the owner limit, they confirm the warnings first (ownerOverrideWarnings).
 *
 * Floors and costs are internal: callers must never send these numbers to sales (see canSeeBuyingCost).
 */
import { round2 } from "./format";
import { approvalReasons, isRefillQuote, type DiscountTiers, type PricingSettings } from "./pricing";

const EPS = 1e-6;
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// ---------------------------------------------------------------- floors
/** Floor markup % for an item: its own override, else its category's floor, else none (null). */
export function resolveFloorPct(itemFloorPct: number | null | undefined, categoryFloorPct: number | null | undefined): number | null {
  if (itemFloorPct != null && Number.isFinite(Number(itemFloorPct))) return Number(itemFloorPct);
  if (categoryFloorPct != null && Number.isFinite(Number(categoryFloorPct))) return Number(categoryFloorPct);
  return null;
}

/** Lowest supply rate per unit: cost x (1 + floor%). Null when there is no cost or no floor %. */
export function lineFloorRate(costRate: number | null | undefined, floorPct: number | null | undefined): number | null {
  const c = num(costRate);
  if (c <= 0 || floorPct == null || !Number.isFinite(Number(floorPct))) return null;
  return round2(c * (1 + Number(floorPct) / 100));
}

/** Project floor = fully loaded cost / (1 - target margin). Null when there is no cost or the margin is 100% or more. */
export function projectFloor(totalCost: number, fixedOverhead: number, targetMarginPct: number): number | null {
  const loaded = num(totalCost) + Math.max(0, num(fixedOverhead));
  const t = num(targetMarginPct) / 100;
  if (loaded <= 0 || t >= 1) return null;
  return round2(loaded / (1 - t));
}

export type FloorLine = {
  qty: number;
  supplyRate: number;
  erectionRate?: number | null;
  costRate?: number | null;
  /** per-unit supply floor stored on the line (null = no line floor) */
  lineFloor?: number | null;
};

export type FloorCheck = {
  /** taxable value before discount (supply + erection) */
  initialPrice: number;
  /** taxable value after the discount */
  finalPrice: number;
  totalCost: number;
  fullyLoadedCost: number;
  projectFloor: number | null;
  belowProjectFloor: boolean;
  /** indexes (into the given lines) of quantified lines whose discounted supply rate is under their floor */
  linesBelowFloor: number[];
  /** sum of qty x line floor over lines that have one */
  sumLineFloors: number;
  /** most discount % that still meets the project floor and every line floor (0 when none) */
  maxDiscountPct: number;
  profit: number;
  marginPct: number;
  /** true when both floors pass */
  ok: boolean;
};

/** Checks a priced quote (with its discount) against its line floors and the project floor. */
export function checkFloors(
  lines: readonly FloorLine[],
  opts: { discountPct: number; fixedOverhead: number; targetMarginPct: number },
): FloorCheck {
  const d = Math.max(0, num(opts.discountPct));
  const factor = 1 - d / 100;
  let gross = 0, cost = 0, sumLineFloors = 0;
  let lineMax = 100;
  const linesBelowFloor: number[] = [];
  lines.forEach((l, i) => {
    const q = num(l.qty);
    if (q <= 0) return;
    const supply = num(l.supplyRate);
    gross += q * (supply + num(l.erectionRate));
    cost += q * num(l.costRate);
    const f = l.lineFloor == null ? null : num(l.lineFloor);
    if (f != null && f > 0) {
      sumLineFloors += q * f;
      if (supply * factor + EPS < f) linesBelowFloor.push(i);
      lineMax = Math.min(lineMax, supply > 0 ? Math.max(0, (1 - f / supply) * 100) : 0);
    }
  });
  const initialPrice = round2(gross);
  const finalPrice = round2(gross * factor);
  const totalCost = round2(cost);
  const fullyLoadedCost = round2(cost + Math.max(0, num(opts.fixedOverhead)));
  const pf = projectFloor(cost, opts.fixedOverhead, opts.targetMarginPct);
  const belowProjectFloor = pf != null && finalPrice + EPS < pf;
  const projMax = pf == null ? 100 : initialPrice > 0 ? Math.max(0, (1 - pf / initialPrice) * 100) : 0;
  const maxDiscountPct = Math.floor(Math.min(lineMax, projMax) * 100) / 100;
  const profit = round2(finalPrice - fullyLoadedCost);
  return {
    initialPrice, finalPrice, totalCost, fullyLoadedCost, projectFloor: pf, belowProjectFloor, linesBelowFloor,
    sumLineFloors: round2(sumLineFloors), maxDiscountPct, profit, marginPct: finalPrice > 0 ? round2((profit / finalPrice) * 100) : 0,
    ok: !belowProjectFloor && linesBelowFloor.length === 0,
  };
}

/**
 * Plain reasons a price is under a floor (it then needs the owner's approval). Safe to show to any role: no amounts,
 * costs or floor values.
 */
export function floorBlockReasons(c: Pick<FloorCheck, "belowProjectFloor" | "linesBelowFloor">): string[] {
  const out: string[] = [];
  const n = c.linesBelowFloor.length;
  if (n) out.push(`${n} line${n === 1 ? " is" : "s are"} below the minimum allowed price`);
  if (c.belowProjectFloor) out.push("The total is below the minimum allowed price for this project");
  return out;
}

// ---------------------------------------------------------------- discount authority
export type DiscountTier = "sales" | "operations" | "owner";
export const TIER_LABEL: Record<DiscountTier, string> = { sales: "Sales", operations: "Operations", owner: "Owner" };
const RANK: Record<DiscountTier, number> = { sales: 1, operations: 2, owner: 3 };

/**
 * Who must approve a discount %: "none" for 0, else the lowest tier whose limit covers it. Anything above the
 * operations limit (including above the owner's usual limit) goes to the owner, who decides; nothing is blocked.
 * With sales discount authority switched off, the sales band moves up to operations.
 */
export function requiredTier(discountPct: number, tiers: DiscountTiers, salesDiscountEnabled: boolean): DiscountTier | "none" {
  const d = num(discountPct);
  if (d <= EPS) return "none";
  if (d <= tiers.sales + EPS) return salesDiscountEnabled ? "sales" : "operations";
  if (d <= tiers.operations + EPS) return "operations";
  return "owner";
}

/** True when a discount is above the owner's usual limit (allowed, but the owner confirms a warning). */
export function aboveOwnerLimit(discountPct: number, tiers: Pick<DiscountTiers, "owner">): boolean {
  return num(discountPct) > num(tiers.owner) + EPS;
}

// ---------------------------------------------------------------- approval reasons including floors
/**
 * Why a quotation needs the owner's approval: the rule 11 reasons (approval mode, margin, unpriced lines) plus any
 * line or project floor it breaks (floors apply whatever the approval mode), and always for a refill quotation.
 * Safe for every role (no amounts).
 * Lines carry their stored lineFloor; lines without one only take part in the project floor.
 */
export function quoteApprovalReasons(
  lines: readonly (FloorLine & { erectionRate?: number })[],
  pricing: Pick<PricingSettings, "approvalMode" | "noApprovalBelow" | "minMarginPct" | "targetMarginPct">,
  q: { discountPct: number; gstPct: number; fixedOverheadAmount?: number | null; targetMarginPct?: number | null; system?: string | null },
): string[] {
  const base = approvalReasons(lines, {
    mode: pricing.approvalMode, noApprovalBelow: pricing.noApprovalBelow, minMarginPct: pricing.minMarginPct, discountPct: q.discountPct, gstPct: q.gstPct,
    refill: isRefillQuote(q),
  });
  const floors = floorBlockReasons(checkFloors(lines, {
    discountPct: q.discountPct, fixedOverhead: num(q.fixedOverheadAmount), targetMarginPct: q.targetMarginPct ?? pricing.targetMarginPct,
  }));
  return [...base, ...floors.filter((r) => !base.includes(r))];
}

// ---------------------------------------------------------------- owner override warnings
export type OverrideFacts = {
  /** estimated margin % after discount (materials, labour and overheads) */
  marginPct: number;
  minMarginPct: number;
  /** quantified lines whose discounted supply rate is under their buying cost */
  linesBelowCost: number;
  linesBelowFloor: number;
  belowProjectFloor: boolean;
  discountPct: number;
  ownerLimitPct: number;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pctText = (v: number) => `${Math.round(num(v) * 100) / 100}%`;

/**
 * What the owner confirms before approving anyway (shown in a popup, saved in the approval history).
 * Owner only: these carry margins and limits. Empty = nothing unusual.
 */
export function ownerOverrideWarnings(f: OverrideFacts): string[] {
  const out: string[] = [];
  if (num(f.marginPct) < 0) out.push(`This job makes a loss: margin is ${pctText(f.marginPct)}, the floor is ${pctText(f.minMarginPct)}`);
  else if (num(f.marginPct) + EPS < num(f.minMarginPct)) out.push(`Margin ${pctText(f.marginPct)} is below the ${pctText(f.minMarginPct)} floor`);
  if (f.linesBelowCost > 0) out.push(`${plural(f.linesBelowCost, "line", "lines")} below buying cost`);
  if (f.linesBelowFloor > 0) out.push(`${plural(f.linesBelowFloor, "line", "lines")} below the minimum price for the item`);
  if (f.belowProjectFloor) out.push("The total is below the project's minimum price");
  if (num(f.discountPct) > num(f.ownerLimitPct) + EPS) out.push(`Discount ${pctText(f.discountPct)} is above the usual ${pctText(f.ownerLimitPct)} limit`);
  return out;
}

/** Quantified lines whose supply rate after the discount is under their buying cost. */
export function countLinesBelowCost(lines: readonly FloorLine[], discountPct: number): number {
  const factor = 1 - Math.max(0, num(discountPct)) / 100;
  return lines.filter((l) => num(l.qty) > 0 && num(l.costRate) > 0 && num(l.supplyRate) * factor + EPS < num(l.costRate)).length;
}

/** True when a user of `roleTier` may grant (or approve) a discount that needs `needed`. */
export function tierCovers(roleTier: DiscountTier | null | undefined, needed: DiscountTier): boolean {
  return !!roleTier && RANK[roleTier] >= RANK[needed];
}

export type NegotiationLike = { discountPct: number; status: string };

/** Highest discount % already approved (or auto-granted) on a quotation. 0 when none. */
export function coveredDiscount(negs: readonly NegotiationLike[]): number {
  return negs.reduce((m, n) => (n.status === "approved" || n.status === "auto" ? Math.max(m, num(n.discountPct)) : m), 0);
}

/** True when the quote's discount is 0 or covered by an approved / auto negotiation. */
export function discountCovered(discountPct: number, negs: readonly NegotiationLike[]): boolean {
  const d = num(discountPct);
  return d <= EPS || coveredDiscount(negs) + EPS >= d;
}

// ---------------------------------------------------------------- issued quotes are locked
/** A quote that was sent or issued to the customer can no longer be edited in place (use Revise). */
export function isQuoteLocked(q: { status: string; issuedAt?: Date | string | null }): boolean {
  return q.issuedAt != null || q.status !== "draft";
}

// ---------------------------------------------------------------- credit limit
export type CreditCheck = { limit: number; netDue: number; orderValue: number; exposure: number; over: boolean; overBy: number };

/** Credit limit 0 = no limit. Exposure = what the customer already owes + this order. */
export function creditCheck(limit: number, netDue: number, orderValue: number): CreditCheck {
  const l = Math.max(0, num(limit));
  const exposure = round2(Math.max(0, num(netDue)) + Math.max(0, num(orderValue)));
  const over = l > 0 && exposure > l + 0.5;
  return { limit: l, netDue: round2(num(netDue)), orderValue: round2(num(orderValue)), exposure, over, overBy: over ? round2(exposure - l) : 0 };
}
