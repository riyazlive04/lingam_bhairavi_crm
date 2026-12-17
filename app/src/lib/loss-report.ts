/**
 * Loss report (REQ-077): lost quotations and lost leads by reason category, by month and by salesperson, with value lost.
 * A lost lead whose quotation is on record is counted once, through the quotation (its value is the quoted value).
 * Records lost before categories existed have no category and are counted as Other.
 */
import "server-only";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, leads, quotations, users } from "@/db/schema";
import { round2 } from "@/lib/format";
import { LOST_CATEGORIES, LOST_CATEGORY_LABEL, parseLostCategory, type LostCategory } from "@/lib/lost-reasons";
import { istDate } from "@/lib/quotations";

export type LossRow = {
  kind: "quotation" | "lead"; id: number; number: string; name: string; date: string; category: LostCategory; legacy: boolean;
  reason: string | null; value: number; salesperson: string | null;
};

export type LossSummary = {
  count: number; value: number;
  byCategory: { category: LostCategory; label: string; count: number; value: number }[];
  byMonth: { month: string; count: number; value: number }[];
  bySalesperson: { name: string; count: number; value: number }[];
};

/** Pure: totals by category (every category listed, in order), by month (oldest first) and by salesperson (highest value first). */
export function summariseLosses(rows: readonly Pick<LossRow, "category" | "date" | "value" | "salesperson">[]): LossSummary {
  const cat = new Map<LostCategory, { count: number; value: number }>(LOST_CATEGORIES.map((c) => [c, { count: 0, value: 0 }]));
  const month = new Map<string, { count: number; value: number }>();
  const person = new Map<string, { count: number; value: number }>();
  let value = 0;
  for (const r of rows) {
    value += r.value;
    const c = cat.get(r.category)!;
    c.count++; c.value += r.value;
    const m = month.get(r.date.slice(0, 7)) ?? { count: 0, value: 0 };
    m.count++; m.value += r.value;
    month.set(r.date.slice(0, 7), m);
    const k = r.salesperson ?? "Not assigned";
    const p = person.get(k) ?? { count: 0, value: 0 };
    p.count++; p.value += r.value;
    person.set(k, p);
  }
  return {
    count: rows.length, value: round2(value),
    byCategory: LOST_CATEGORIES.map((c) => ({ category: c, label: LOST_CATEGORY_LABEL[c], count: cat.get(c)!.count, value: round2(cat.get(c)!.value) })),
    byMonth: [...month.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, v]) => ({ month: m, count: v.count, value: round2(v.value) })),
    bySalesperson: [...person.entries()].map(([name, v]) => ({ name, count: v.count, value: round2(v.value) })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)),
  };
}

/** Lost quotations and leads closed in the range (all time when no range), newest first. */
export async function lossReport(db: DB, range: { from: string; to: string } | null, opts: { salesperson?: number | "none" | null } = {}): Promise<{ rows: LossRow[]; summary: LossSummary }> {
  const [qs, ls, people] = await Promise.all([
    db.select({
      id: quotations.id, number: quotations.number, name: customers.name, closedAt: quotations.closedAt, createdAt: quotations.createdAt,
      category: quotations.lostCategory, reason: quotations.lostReason, value: quotations.grandTotal, by: quotations.preparedBy, sp: quotations.salespersonId,
    }).from(quotations).leftJoin(customers, eq(customers.id, quotations.customerId)).where(eq(quotations.status, "lost")),
    db.select({
      id: leads.id, number: leads.number, name: leads.name, company: leads.company, closedAt: leads.closedAt, createdAt: leads.createdAt,
      category: leads.lostCategory, reason: leads.lostReason, value: leads.estValue, by: leads.ownerId, quotationId: leads.quotationId,
    }).from(leads).where(eq(leads.status, "lost")),
    db.select({ id: users.id, name: users.name }).from(users),
  ]);
  const who = new Map(people.map((u) => [u.id, u.name]));
  const lostQuoteIds = new Set(qs.map((q) => q.id));
  const rows: LossRow[] = [
    ...qs.map((q) => ({
      kind: "quotation" as const, id: q.id, number: q.number, name: q.name ?? "", date: istDate(q.closedAt ?? q.createdAt),
      category: parseLostCategory(q.category) ?? "other", legacy: !parseLostCategory(q.category), reason: q.reason, value: Number(q.value) || 0,
      // v9: the quotation's salesperson, else whoever prepared it
      salesperson: (q.sp ?? q.by) != null ? who.get((q.sp ?? q.by)!) ?? null : null, spId: q.sp ?? q.by,
    })),
    ...ls.filter((l) => !(l.quotationId != null && lostQuoteIds.has(l.quotationId))).map((l) => ({
      kind: "lead" as const, id: l.id, number: l.number, name: l.company ? `${l.name}, ${l.company}` : l.name, date: istDate(l.closedAt ?? l.createdAt),
      category: parseLostCategory(l.category) ?? "other", legacy: !parseLostCategory(l.category), reason: l.reason, value: Number(l.value) || 0,
      salesperson: l.by != null ? who.get(l.by) ?? null : null, spId: l.by,
    })),
  ].filter((r) => !range || (r.date >= range.from && r.date <= range.to))
    .filter((r) => opts.salesperson == null || (opts.salesperson === "none" ? r.spId == null : r.spId === opts.salesperson))
    .map(({ spId, ...r }) => { void spId; return r; })
    .sort((a, b) => b.date.localeCompare(a.date) || b.value - a.value);
  return { rows, summary: summariseLosses(rows) };
}
