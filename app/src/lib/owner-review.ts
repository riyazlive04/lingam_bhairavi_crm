/**
 * What the owner looks at before approving a quotation (owner meeting 17 Dec 2026): the project estimate (actual cost
 * of materials, labour and overheads against the quoted value after discount), the lines under cost or under their
 * floor, and the warnings they confirm when approving anyway. Pure, so it runs in unit tests. Owner and cost roles only.
 * Maintainer: Sirah Digital.
 */
import { computeEstimate, type EstimateSettings } from "./estimate";
import { checkFloors, countLinesBelowCost, ownerOverrideWarnings, type FloorLine } from "./price-controls";

export type OwnerReview = {
  /** materials at buying cost (rule 10 snapshot) */
  materials: number;
  /** our labour cost for the erection */
  labour: number;
  overheads: number;
  totalCost: number;
  /** supply + erection before discount */
  gross: number;
  discountPct: number;
  discount: number;
  /** quoted value before GST, after discount */
  quoted: number;
  profit: number;
  marginPct: number;
  minMarginPct: number;
  linesBelowCost: number;
  linesBelowFloor: number;
  belowProjectFloor: boolean;
  ownerLimitPct: number;
  warnings: string[];
};

export function buildOwnerReview(
  lines: readonly (FloorLine & { erectionRate?: number | null })[],
  opts: {
    discountPct: number; minMarginPct: number; ownerLimitPct: number; fixedOverhead: number; targetMarginPct: number;
    estimate: EstimateSettings;
  },
): OwnerReview {
  const est = computeEstimate(
    lines.map((l) => ({ qty: Number(l.qty) || 0, supplyRate: Number(l.supplyRate) || 0, erectionRate: Number(l.erectionRate ?? 0) || 0, costRate: Number(l.costRate ?? 0) || 0 })),
    opts.discountPct, opts.estimate,
  );
  const floors = checkFloors(lines, { discountPct: opts.discountPct, fixedOverhead: opts.fixedOverhead, targetMarginPct: opts.targetMarginPct });
  const linesBelowCost = countLinesBelowCost(lines, opts.discountPct);
  const facts = {
    marginPct: est.marginPct, minMarginPct: opts.minMarginPct, linesBelowCost, linesBelowFloor: floors.linesBelowFloor.length,
    belowProjectFloor: floors.belowProjectFloor, discountPct: opts.discountPct, ownerLimitPct: opts.ownerLimitPct,
  };
  return {
    materials: est.materials, labour: est.labour, overheads: est.overheads, totalCost: est.totalCost, gross: est.gross,
    discountPct: est.discountPct, discount: est.discount, quoted: est.quoted, profit: est.profit, marginPct: est.marginPct,
    minMarginPct: opts.minMarginPct, linesBelowCost, linesBelowFloor: facts.linesBelowFloor, belowProjectFloor: facts.belowProjectFloor,
    ownerLimitPct: opts.ownerLimitPct, warnings: ownerOverrideWarnings(facts),
  };
}

/** One line for the owner's bell note and lists: cost, quoted value and margin. */
export function reviewLine(r: Pick<OwnerReview, "totalCost" | "quoted" | "profit" | "marginPct">, money: (n: number) => string): string {
  return `Estimate: cost ${money(r.totalCost)}, quoted ${money(r.quoted)} after discount, margin ${money(r.profit)} (${Math.round(r.marginPct * 10) / 10}%)`;
}

/** Totals-only estimate for lists (no line detail): materials = cost total, labour and overheads from the settings. */
export function estimateFromTotals(t: { supply: number; erection: number; cost: number; discountPct: number }, s: EstimateSettings) {
  const gross = (Number(t.supply) || 0) + (Number(t.erection) || 0);
  const quoted = Math.round(gross * (1 - (Number(t.discountPct) || 0) / 100) * 100) / 100;
  const labour = ((Number(t.erection) || 0) * s.labourCostPctOfErection) / 100;
  const overheads = (quoted * s.overheadPct) / 100;
  const totalCost = Math.round(((Number(t.cost) || 0) + labour + overheads) * 100) / 100;
  const profit = Math.round((quoted - totalCost) * 100) / 100;
  return { quoted, totalCost, profit, marginPct: quoted > 0 ? Math.round((profit / quoted) * 10000) / 100 : 0 };
}
