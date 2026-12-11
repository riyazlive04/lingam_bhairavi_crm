/**
 * v5 management control metrics (Quotation Reference Pack, page 8 "Management dashboard": lead conversion by
 * salesperson, open quotation value, overdue follow-ups, unverified lost orders, discounts). Read-only queries.
 * Cost and margin figures are only computed when the caller passes showCost (canSeeBuyingCost).
 * Maintainer: Sirah Digital.
 */
import "server-only";
import { and, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { followUps, leads, quotationNegotiations, quotations, users } from "@/db/schema";
import { followUpPlanned } from "./follow-up-cadence";
import { addDays, daysBetween, todayIST } from "./format";

const istDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const conv = (won: number, lost: number) => (won + lost > 0 ? (won / (won + lost)) * 100 : null);

/** Lost leads + quotations: waiting for verification now, and decisions in the last 90 days. */
export async function lostVerificationCounts(db: DB, today = todayIST()) {
  const since = new Date(`${addDays(today, -90)}T00:00:00+05:30`);
  const [l, q] = await Promise.all([
    db.select({ status: leads.lostVerificationStatus, closedAt: leads.closedAt, at: leads.lostVerifiedAt }).from(leads)
      .where(and(eq(leads.status, "lost"), isNotNull(leads.lostVerificationStatus))),
    db.select({ status: quotations.lostVerificationStatus, closedAt: quotations.closedAt, at: quotations.lostVerifiedAt }).from(quotations)
      .where(and(eq(quotations.status, "lost"), isNotNull(quotations.lostVerificationStatus))),
  ]);
  const all = [...l, ...q];
  const pending = all.filter((r) => r.status === "pending");
  const oldest = pending.reduce<Date | null>((m, r) => (r.closedAt && (!m || r.closedAt < m) ? r.closedAt : m), null);
  const recent = (s: string) => all.filter((r) => r.status === s && r.at && r.at >= since).length;
  return {
    pending: pending.length,
    oldestDays: oldest ? daysBetween(istDay(oldest), today) : null,
    verified: recent("verified"),
    exception: recent("exception"),
  };
}

export type SalespersonRow = { userId: number; name: string; leadsWon: number; leadsLost: number; quotesWon: number; quotesLost: number; openValue: number; conversion: number | null };

/** Everything the owner / operations control strip shows. */
export async function controlMetrics(db: DB, opts: { today?: string; showCost: boolean }) {
  const today = opts.today ?? todayIST();
  const since = new Date(`${addDays(today, -90)}T00:00:00+05:30`);
  const [[q], [neg], [fu], [slots], lost, perQuote, perLead, [marg]] = await Promise.all([
    db.select({
      won: sql<number>`count(*) filter (where ${quotations.status} = 'won' and ${quotations.closedAt} >= ${since})`.mapWith(Number),
      lost: sql<number>`count(*) filter (where ${quotations.status} = 'lost' and ${quotations.closedAt} >= ${since})`.mapWith(Number),
      openValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} in ('sent','negotiation')),0)`.mapWith(Number),
      avgDiscount: sql<number | null>`avg(${quotations.discountPct}) filter (where ${quotations.status} <> 'draft' and ${quotations.sentAt} >= ${since})`.mapWith((v) => (v == null ? null : Number(v))),
      discounted: sql<number>`count(*) filter (where ${quotations.status} <> 'draft' and ${quotations.sentAt} >= ${since} and ${quotations.discountPct} > 0)`.mapWith(Number),
      sent: sql<number>`count(*) filter (where ${quotations.status} <> 'draft' and ${quotations.sentAt} >= ${since})`.mapWith(Number),
      approvals: sql<number>`count(*) filter (where ${quotations.approvalStatus} = 'pending')`.mapWith(Number),
    }).from(quotations),
    db.select({ pending: sql<number>`count(*)`.mapWith(Number) }).from(quotationNegotiations).where(eq(quotationNegotiations.status, "pending")),
    db.select({
      overdue: sql<number>`count(*) filter (where ${quotations.nextFollowUpDate} < ${today}::date)`.mapWith(Number),
      due: sql<number>`count(*) filter (where ${quotations.nextFollowUpDate} = ${today}::date)`.mapWith(Number),
    }).from(quotations).where(inArray(quotations.status, ["sent", "negotiation"])),
    db.select({
      overdue: sql<number>`count(*) filter (where ${followUps.date} < ${today}::date)`.mapWith(Number),
      due: sql<number>`count(*) filter (where ${followUps.date} = ${today}::date)`.mapWith(Number),
    }).from(followUps).innerJoin(quotations, eq(quotations.id, followUps.quotationId))
      .where(and(followUpPlanned, inArray(quotations.status, ["sent", "negotiation"]))),
    lostVerificationCounts(db, today),
    db.select({
      userId: quotations.preparedBy, name: users.name,
      won: sql<number>`count(*) filter (where ${quotations.status} = 'won' and ${quotations.closedAt} >= ${since})`.mapWith(Number),
      lost: sql<number>`count(*) filter (where ${quotations.status} = 'lost' and ${quotations.closedAt} >= ${since})`.mapWith(Number),
      openValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} in ('sent','negotiation')),0)`.mapWith(Number),
    }).from(quotations).innerJoin(users, eq(users.id, quotations.preparedBy)).where(isNotNull(quotations.preparedBy)).groupBy(quotations.preparedBy, users.name),
    db.select({
      userId: leads.ownerId, name: users.name,
      won: sql<number>`count(*) filter (where ${leads.status} = 'won')`.mapWith(Number),
      lost: sql<number>`count(*) filter (where ${leads.status} = 'lost')`.mapWith(Number),
    }).from(leads).innerJoin(users, eq(users.id, leads.ownerId)).where(and(isNotNull(leads.ownerId), gte(leads.closedAt, since))).groupBy(leads.ownerId, users.name),
    opts.showCost
      ? db.select({
        revenue: sql<number>`coalesce(sum((${quotations.subtotalSupply} + ${quotations.subtotalErection}) * (1 - ${quotations.discountPct} / 100)),0)`.mapWith(Number),
        cost: sql<number>`coalesce(sum(${quotations.costTotal}),0)`.mapWith(Number),
      }).from(quotations).where(and(eq(quotations.status, "won"), gte(quotations.closedAt, since)))
      : Promise.resolve([null]),
  ]);

  const people = new Map<number, SalespersonRow>();
  const row = (id: number, name: string) => {
    let r = people.get(id);
    if (!r) { r = { userId: id, name, leadsWon: 0, leadsLost: 0, quotesWon: 0, quotesLost: 0, openValue: 0, conversion: null }; people.set(id, r); }
    return r;
  };
  for (const p of perQuote) if (p.userId != null) Object.assign(row(p.userId, p.name), { quotesWon: p.won, quotesLost: p.lost, openValue: p.openValue });
  for (const p of perLead) if (p.userId != null) Object.assign(row(p.userId, p.name), { leadsWon: p.won, leadsLost: p.lost });
  const bySalesperson = [...people.values()]
    .map((r) => ({ ...r, conversion: conv(r.quotesWon, r.quotesLost) }))
    .filter((r) => r.quotesWon + r.quotesLost + r.leadsWon + r.leadsLost > 0 || r.openValue > 0)
    .sort((a, b) => b.openValue - a.openValue || a.name.localeCompare(b.name));

  return {
    conversion: conv(q.won, q.lost), won: q.won, lost: q.lost, openValue: q.openValue,
    avgDiscount: q.avgDiscount, discounted: q.discounted, sent: q.sent,
    pendingApprovals: q.approvals + Number(neg?.pending ?? 0), quoteApprovals: q.approvals, discountRequests: Number(neg?.pending ?? 0),
    followUpsOverdue: fu.overdue, followUpsDue: fu.due, slotsOverdue: slots.overdue, slotsDue: slots.due,
    lostVerification: lost,
    bySalesperson,
    /** quoted margin % on quotations won in the last 90 days (null when cost is hidden or nothing won) */
    quotedMargin: marg && marg.revenue > 0 ? ((marg.revenue - marg.cost) / marg.revenue) * 100 : null,
  };
}
