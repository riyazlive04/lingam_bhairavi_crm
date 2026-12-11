/**
 * Landed cost (v5, Quotation Reference Pack p.6): landed unit cost = purchase price + allocated freight
 * + non-recoverable taxes and handling. Pure functions, safe on server and client. Maintainer: Sirah Digital.
 *
 * A purchase bill's add-ons (freight, handling, non-recoverable tax) are spread over its lines pro rata on line
 * value (qty x rate) in whole paise, using the largest-remainder method, so the allocations add up to the add-on
 * total exactly. The per-unit landed cost is then rounded to paise.
 */

export type LandedExtras = { freight?: number | null; handling?: number | null; nonRecoverableTax?: number | null };

export type LandedLineInput = { qty: number; rate: number };

export type LandedLine = {
  /** pre-tax line value, qty x rate (rounded to paise) */
  amount: number;
  /** this line's share of the add-ons (paise-exact; all lines add up to the add-on total) */
  allocated: number;
  /** amount + allocated */
  landedAmount: number;
  /** landedAmount / qty, rounded to paise (the purchase rate when qty is 0) */
  landedUnitCost: number;
};

const toPaise = (rupees: number) => Math.round((Number(rupees) || 0) * 100);
const fromPaise = (p: number) => p / 100;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Total of the bill's add-ons, in rupees (negative or missing values count as 0). */
export function extrasTotal(e: LandedExtras): number {
  const parts = [e.freight, e.handling, e.nonRecoverableTax].map((v) => Math.max(0, toPaise(Number(v ?? 0))));
  return fromPaise(parts.reduce((s, p) => s + p, 0));
}

/**
 * Split `total` rupees over `weights` pro rata, in whole paise, so the parts add up to `total` exactly.
 * Largest remainder: every part gets floor(share), then the leftover paise go to the largest fractions
 * (ties to the earlier line). When all weights are 0 the total is split evenly.
 */
export function allocatePaise(total: number, weights: readonly number[]): number[] {
  const n = weights.length;
  if (!n) return [];
  const totalP = toPaise(total);
  if (totalP === 0) return weights.map(() => 0);
  const sign = totalP < 0 ? -1 : 1;
  const absP = Math.abs(totalP);
  const w = weights.map((x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : 0));
  const sumW = w.reduce((s, x) => s + x, 0);
  const shares = sumW > 0 ? w.map((x) => (absP * x) / sumW) : w.map(() => absP / n);
  const base = shares.map((s) => Math.floor(s));
  let left = absP - base.reduce((s, x) => s + x, 0);
  const order = shares.map((s, i) => ({ i, frac: s - Math.floor(s) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % n, left--) base[order[k].i]++;
  return base.map((p) => fromPaise(sign * p));
}

/** Allocate the bill's add-ons over its lines by value and work out each line's landed unit cost. */
export function allocateLandedCost(lines: readonly LandedLineInput[], extras: LandedExtras): LandedLine[] {
  const amounts = lines.map((l) => r2(Number(l.qty) * Number(l.rate)));
  const alloc = allocatePaise(extrasTotal(extras), amounts);
  return lines.map((l, i) => {
    const qty = Number(l.qty);
    const landedAmount = r2(amounts[i] + alloc[i]);
    return {
      amount: amounts[i],
      allocated: alloc[i],
      landedAmount,
      landedUnitCost: qty > 0 ? r2(landedAmount / qty) : r2(Number(l.rate)),
    };
  });
}

/** Item cost fields used to pick the cost basis of a quotation line. */
export type CostBasisItem = { landedCost?: number | null; lastPurchaseRate?: number | null; listPrice?: number | null };

/**
 * Cost basis for pricing: the landed cost when it is set (> 0), else CONVENTIONS rule 1
 * (lastPurchaseRate, falling back to listPrice, else 0). Shared by quotation pricing and price floors.
 */
export function effectiveCost(item: CostBasisItem): number {
  const landed = item.landedCost == null ? NaN : Number(item.landedCost);
  if (Number.isFinite(landed) && landed > 0) return landed;
  const n = Number(item.lastPurchaseRate ?? item.listPrice ?? 0);
  return Number.isFinite(n) ? n : 0;
}
