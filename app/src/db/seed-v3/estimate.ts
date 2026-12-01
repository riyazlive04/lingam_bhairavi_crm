/**
 * v3 demo data for the quotation estimate (client review 30 Nov 2026, topic 11). Maintainer: Sirah Digital.
 * Adds price re-check history to open demo quotations so the "Price re-check history" card has something to show:
 *  - the first open quotation with pipe lines: an older check with small moves, then a recent one where pipe went up 4.2%
 *  - another open quotation: a check where pipe came down 2% (margin improves)
 * Nothing on the quotations themselves changes (applied = false). Idempotent: skips when any check already exists.
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "../index";
import { items, quotationLines, quotationPriceChecks, quotations, users } from "../schema";
import { getEstimateSettings, itemLabel, recheckEstimate, type PriceCheckInput } from "../../lib/estimate";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const daysAgo = (d: number, hour = 11) => {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() - d);
  t.setUTCHours(hour - 5, 30, 0, 0); // hh:00 IST
  return t;
};
const dateOf = (t: Date) => new Date(t.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

export async function seedEstimateDemo(db: DB): Promise<void> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(quotationPriceChecks);
  if (n > 0) return;

  const open = await db.select({ id: quotations.id, discountPct: quotations.discountPct }).from(quotations)
    .where(inArray(quotations.status, ["sent", "negotiation"])).orderBy(asc(quotations.id));
  if (!open.length) return;
  const [who] = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "sales"), eq(users.active, true))).orderBy(asc(users.id)).limit(1);
  const [admin] = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).orderBy(asc(users.id)).limit(1);
  const userId = who?.id ?? admin?.id ?? null;
  const settings = await getEstimateSettings(db);

  // lines of every open quote, with the item group so pipes can be found
  const rows = await db.select({ l: quotationLines, groupName: items.groupName, size: items.size, name: items.name, vendorId: items.lastPurchaseVendorId })
    .from(quotationLines).innerJoin(items, eq(items.id, quotationLines.itemId))
    .where(inArray(quotationLines.quotationId, open.map((q) => q.id))).orderBy(asc(quotationLines.id));
  const byQuote = new Map<number, typeof rows>();
  for (const r of rows) {
    if (!(Number(r.l.qty) > 0)) continue;
    const arr = byQuote.get(r.l.quotationId);
    if (arr) arr.push(r);
    else byQuote.set(r.l.quotationId, [r]);
  }
  const isPipe = (g: string) => /pipe/i.test(g);
  const withPipe = open.filter((q) => (byQuote.get(q.id) ?? []).some((r) => isPipe(r.groupName)));
  const first = withPipe[0] ?? open.find((q) => byQuote.has(q.id));
  const second = withPipe.find((q) => q.id !== first?.id) ?? open.find((q) => q.id !== first?.id && byQuote.has(q.id));
  if (!first) return;

  /** Builds and inserts one check: pipes move by `pipePct`, every 4th other item by `otherPct`. */
  async function addCheck(quote: { id: number; discountPct: number }, ago: number, pipePct: number, otherPct: number) {
    const ls = byQuote.get(quote.id) ?? [];
    const at = daysAgo(ago);
    const inputs: PriceCheckInput[] = ls.map((r, i) => {
      const pipe = isPipe(r.groupName);
      const move = pipe ? pipePct : i % 4 === 1 ? otherPct : 0;
      const oldRate = round2(Number(r.l.costRate) || 0);
      return {
        lineId: r.l.id, itemId: r.l.itemId!, description: r.l.description, label: itemLabel(r), qty: Number(r.l.qty),
        oldRate, newRate: round2(oldRate * (1 + move / 100)),
        oldDate: r.l.costDate ?? null, newDate: move ? dateOf(daysAgo(ago + 1)) : r.l.costDate ?? null,
        oldVendorId: r.l.costVendorId ?? null, newVendorId: move ? r.vendorId ?? r.l.costVendorId ?? null : r.l.costVendorId ?? null,
        newSource: "purchase",
      };
    });
    if (!inputs.length) return;
    const res = recheckEstimate(ls.map((r) => r.l), quote.discountPct, settings, inputs);
    await db.insert(quotationPriceChecks).values({
      quotationId: quote.id, userId, costBefore: res.before.totalCost, costAfter: res.after.totalCost,
      marginPctBefore: res.before.marginPct, marginPctAfter: res.after.marginPct, details: res.details, applied: false, createdAt: at,
    });
  }

  await addCheck(first, 12, 0.8, 1.5);   // small moves a fortnight ago
  await addCheck(first, 1, 4.2, 0.6);    // pipe up 4.2% yesterday: margin drops
  if (second) await addCheck(second, 3, -2, 0); // pipe down 2%: margin improves
}
