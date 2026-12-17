/**
 * v6 quotation presentation options (pure, client-safe):
 * - lump sum (REQ-076): the whole quotation, or chosen sections, print as one amount; lines keep quantities but no rates.
 *   Totals, GST, margin, approvals, orders and invoices always stay line-based.
 * - alternative options (REQ-098): option groups printed beside the scope with their own subtotal, never in the grand total.
 * - a discount approved after the quotation was issued (Revise carries it to the customer before the order).
 */
import { round2 } from "@/lib/format";
import { isQuoteLocked } from "@/lib/price-controls";

// ---------------------------------------------------------------- lump sum
export type LumpSumSettings = { lumpSum: boolean; lumpSumSections: readonly string[] | null | undefined };

/** Clean list of lump-sum section names (trimmed, unique, at most 100). */
export function cleanSections(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const s of v) {
    if (typeof s !== "string") continue;
    const t = s.trim().slice(0, 120);
    if (t) out.add(t);
    if (out.size >= 100) break;
  }
  return [...out];
}

export function lumpSumView(q: LumpSumSettings): { whole: boolean; isSection: (section: string) => boolean; any: boolean } {
  const set = new Set(cleanSections(q.lumpSumSections));
  return { whole: !!q.lumpSum, isSection: (section: string) => !!q.lumpSum || set.has(section.trim()), any: !!q.lumpSum || set.size > 0 };
}

// ---------------------------------------------------------------- alternative options
type Priced = { qty: number; supplyRate: number; erectionRate: number };
export type OptionLineLike = Priced & { optionGroup: string; replacesSection: string | null };

export type OptionGroup<T> = { group: string; replacesSection: string | null; lines: T[]; supply: number; erection: number; total: number };

/** Option lines grouped by heading in their saved order, each with its own subtotal (before discount and GST). */
export function groupOptions<T extends OptionLineLike>(lines: readonly T[]): OptionGroup<T>[] {
  const map = new Map<string, OptionGroup<T>>();
  for (const l of lines) {
    if (!(l.qty > 0)) continue;
    const key = l.optionGroup.trim();
    const g = map.get(key) ?? { group: key, replacesSection: l.replacesSection?.trim() || null, lines: [], supply: 0, erection: 0, total: 0 };
    g.lines.push(l);
    g.supply += l.qty * l.supplyRate;
    g.erection += l.qty * l.erectionRate;
    map.set(key, g);
  }
  return [...map.values()].map((g) => ({ ...g, supply: round2(g.supply), erection: round2(g.erection), total: round2(g.supply + g.erection) }));
}

/** Heading given to the main-scope lines an option replaces, so the swap can be undone the same way. */
export function replacedGroupName(section: string): string {
  return `Original: ${section || "Main scope"}`.slice(0, 120);
}

// ---------------------------------------------------------------- discount approved after issue
type NegLike = { id: number; status: string; discountPct: number };

/**
 * The latest approved (or self-granted) discount that is not on the quotation yet because it was already issued
 * (issued quotations are locked; the price reaches the customer through Revise). null when nothing is waiting.
 */
export function unappliedDiscount(q: { status: string; issuedAt?: Date | string | null; discountPct: number }, negs: readonly NegLike[]): number | null {
  if (!isQuoteLocked(q)) return null;
  const granted = negs.filter((n) => n.status === "approved" || n.status === "auto").sort((a, b) => b.id - a.id)[0];
  if (!granted) return null;
  return Math.abs((Number(granted.discountPct) || 0) - (Number(q.discountPct) || 0)) > 1e-9 ? granted.discountPct : null;
}
