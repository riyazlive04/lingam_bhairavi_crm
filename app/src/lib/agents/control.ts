/**
 * v5 control agent (Quotation Reference Pack, page 7: "Flag overdue follow-ups, repeated unverified losses and unusual
 * discount patterns; flags are not proof of misconduct"). Deterministic SQL + TypeScript rules, no AI.
 *
 * 1. Discount watch: an open quotation with repeated discount requests, or a large discount (asked or applied).
 * 2. Lost awaiting verification: a lead or quotation marked lost that nobody has verified after N days.
 * 3. Loss rate: a salesperson whose recent losses are unusually high, or with several losses flagged as exceptions.
 * 4. Independent follow-up overdue: a day 1 / 5 / 15 coordinator call not recorded N days after it was due.
 * Maintainer: Sirah Digital.
 */
import "server-only";
import { and, eq, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { customers, followUps, leads, quotationNegotiations, quotations, users } from "@/db/schema";
import { addDays, daysBetween, fmtDate, moneyShort, pct } from "@/lib/format";
import { followUpPlanned } from "@/lib/follow-up-cadence";
import { defineAgent, numericParams } from "./define";
import { plural, toISTDate } from "./rules";
import type { AlertDraft } from "./types";

const meta = {
  repeatedRequests: { label: "Flag a quotation after this many discount requests", min: 2, max: 20 },
  largeDiscountPct: { label: "Flag a discount at or above (%)", hint: "The pack sends anything above 6% to special review", min: 1, max: 100, unit: "%" },
  lostUnverifiedDays: { label: "Flag a loss not verified after (days)", min: 1, max: 60, unit: "days" },
  lossRatePct: { label: "Flag a salesperson whose loss rate is at or above (%)", min: 10, max: 100, unit: "%" },
  lossRateMinClosed: { label: "Only when they closed at least (quotations, last 90 days)", min: 2, max: 100 },
  exceptionCount: { label: "Flag a salesperson with this many loss exceptions (last 90 days)", min: 1, max: 50 },
  cadenceGraceDays: { label: "Flag a day 1 / 5 / 15 call still not made after (days)", hint: "0 = flag on the day after it was due", min: 0, max: 30, unit: "days" },
};

/** Pure: is this salesperson's loss rate a flag? */
export function lossRateFlag(won: number, lost: number, ratePct: number, minClosed: number): { flag: boolean; rate: number | null } {
  const closed = won + lost;
  if (closed <= 0) return { flag: false, rate: null };
  const rate = (lost / closed) * 100;
  return { flag: closed >= minClosed && rate >= ratePct, rate };
}

/** Pure: why a quotation's discounts are flagged (empty = not flagged). */
export function discountFlags(o: { requests: number; maxAskedPct: number; appliedPct: number }, repeated: number, largePct: number): string[] {
  const out: string[] = [];
  if (o.requests >= repeated) out.push(`${plural(o.requests, "discount request")}`);
  const top = Math.max(o.maxAskedPct, o.appliedPct);
  if (top >= largePct) out.push(`${pct(top, top % 1 ? 1 : 0)} discount ${o.appliedPct >= largePct ? "applied" : "asked"}`);
  return out;
}

export const controlAgent = defineAgent({
  key: "loss_discount_watch",
  name: "Discount & Loss Watch",
  description: "Flags unusual discount patterns (repeated or large discount requests), losses waiting too long for independent verification, salespeople with a high loss rate or repeated loss exceptions, and coordinator calls (day 1, 5, 15) that were not made. Flags are prompts to look, not proof of misconduct.",
  ownerRole: "admin",
  defaultParams: { repeatedRequests: 3, largeDiscountPct: 6, lostUnverifiedDays: 3, lossRatePct: 60, lossRateMinClosed: 5, exceptionCount: 2, cadenceGraceDays: 1 },
  paramSchema: numericParams(meta),
  paramMeta: meta,
  minutesSavedPerAlert: 6,
  async run({ db, today, params }) {
    const out: AlertDraft[] = [];

    // ------------------------------------------------------------ 1) discount watch (open quotations)
    const neg = db.select({
      qid: quotationNegotiations.quotationId,
      requests: sql<number>`count(*) filter (where ${quotationNegotiations.status} <> 'auto')`.mapWith(Number).as("requests"),
      maxAsked: sql<number>`coalesce(max(${quotationNegotiations.discountPct}), 0)`.mapWith(Number).as("max_asked"),
    }).from(quotationNegotiations).groupBy(quotationNegotiations.quotationId).as("neg");
    const open = await db.select({
      id: quotations.id, number: quotations.number, customer: customers.name, preparedBy: quotations.preparedBy, discountPct: quotations.discountPct,
      grandTotal: quotations.grandTotal, requests: neg.requests, maxAsked: neg.maxAsked,
    }).from(quotations)
      .innerJoin(customers, eq(customers.id, quotations.customerId))
      .leftJoin(neg, eq(neg.qid, quotations.id))
      .where(inArray(quotations.status, ["draft", "sent", "negotiation"]));
    for (const q of open) {
      const why = discountFlags({ requests: Number(q.requests ?? 0), maxAskedPct: Number(q.maxAsked ?? 0), appliedPct: Number(q.discountPct ?? 0) },
        params.repeatedRequests, params.largeDiscountPct);
      if (!why.length) continue;
      out.push({
        dedupeKey: `ctl:disc:${q.id}`,
        severity: Math.max(Number(q.maxAsked ?? 0), q.discountPct) >= params.largeDiscountPct ? "critical" : "warning",
        title: `Unusual discount pattern on ${q.number} · ${q.customer}: ${why.join(", ")}`,
        message: `${moneyShort(q.grandTotal)}. Check the negotiation history and the reason before approving more. This is a prompt to look, not proof of misconduct.`,
        link: `/quotations/${q.id}`, entityType: "quotation", entityId: q.id, assignedRole: "operations", dueDate: today,
      });
    }

    // ------------------------------------------------------------ 2) losses not verified in time
    const cutoff = new Date(`${addDays(today, -params.lostUnverifiedDays)}T23:59:59+05:30`);
    const [lostLeads, lostQuotes] = await Promise.all([
      db.select({ id: leads.id, number: leads.number, name: leads.name, closedAt: leads.closedAt, reason: leads.lostReason, ownerId: leads.ownerId })
        .from(leads).where(and(eq(leads.status, "lost"), eq(leads.lostVerificationStatus, "pending"), sql`coalesce(${leads.closedAt}, ${leads.createdAt}) <= ${cutoff}`)),
      db.select({ id: quotations.id, number: quotations.number, name: customers.name, closedAt: quotations.closedAt, reason: quotations.lostReason, ownerId: quotations.preparedBy })
        .from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId))
        .where(and(eq(quotations.status, "lost"), eq(quotations.lostVerificationStatus, "pending"), sql`coalesce(${quotations.closedAt}, ${quotations.createdAt}) <= ${cutoff}`)),
    ]);
    const lostRows = [
      ...lostLeads.map((r) => ({ ...r, kind: "lead" as const, link: `/leads/${r.id}` })),
      ...lostQuotes.map((r) => ({ ...r, kind: "quotation" as const, link: `/quotations/${r.id}` })),
    ];
    for (const r of lostRows) {
      const on = toISTDate(r.closedAt) ?? today;
      const age = daysBetween(on, today);
      out.push({
        dedupeKey: `ctl:lost:${r.kind}:${r.id}`,
        severity: age > params.lostUnverifiedDays * 3 ? "critical" : "warning",
        title: `Lost ${r.kind} ${r.number} · ${r.name} not verified for ${plural(age, "day")}`,
        message: `Marked lost on ${fmtDate(on)}${r.reason ? `: "${r.reason.slice(0, 120)}"` : ""}. Call the customer and record verified or exception.`,
        link: "/leads/lost-review", entityType: r.kind, entityId: r.id, assignedRole: "coordinator", dueDate: addDays(on, params.lostUnverifiedDays),
      });
    }

    // ------------------------------------------------------------ 3) loss rate and repeated exceptions per salesperson (last 90 days)
    const since = new Date(`${addDays(today, -90)}T00:00:00+05:30`);
    const per = await db.select({
      userId: quotations.preparedBy, name: users.name,
      won: sql<number>`count(*) filter (where ${quotations.status} = 'won')`.mapWith(Number),
      lost: sql<number>`count(*) filter (where ${quotations.status} = 'lost')`.mapWith(Number),
      exceptions: sql<number>`count(*) filter (where ${quotations.lostVerificationStatus} = 'exception')`.mapWith(Number),
    }).from(quotations)
      .innerJoin(users, eq(users.id, quotations.preparedBy))
      .where(and(isNotNull(quotations.preparedBy), inArray(quotations.status, ["won", "lost"]), gte(quotations.closedAt, since), ne(users.role, "admin")))
      .groupBy(quotations.preparedBy, users.name);
    const leadExc = await db.select({ userId: leads.ownerId, n: sql<number>`count(*)`.mapWith(Number) }).from(leads)
      .where(and(eq(leads.lostVerificationStatus, "exception"), gte(leads.closedAt, since), isNotNull(leads.ownerId))).groupBy(leads.ownerId);
    const leadExcBy = new Map(leadExc.map((r) => [r.userId, Number(r.n)]));
    for (const p of per) {
      const { flag, rate } = lossRateFlag(p.won, p.lost, params.lossRatePct, params.lossRateMinClosed);
      if (flag && rate != null) {
        out.push({
          dedupeKey: `ctl:lossrate:${p.userId}`,
          severity: "warning",
          title: `High loss rate for ${p.name}: ${pct(rate, 0)} of quotations closed in the last 90 days were lost`,
          message: `${p.lost} lost and ${p.won} won. Review the lost reasons and their verification. This is a prompt to look, not proof of misconduct.`,
          link: "/leads/lost-review?tab=done", entityType: "user", entityId: p.userId, assignedRole: "admin", dueDate: today,
        });
      }
      const exc = p.exceptions + (leadExcBy.get(p.userId) ?? 0);
      if (exc >= params.exceptionCount) {
        out.push({
          dedupeKey: `ctl:exc:${p.userId}`,
          severity: "critical",
          title: `${plural(exc, "loss", "losses")} by ${p.name} did not check out with the customer (last 90 days)`,
          message: "The coordinator marked these losses as exceptions: the customer said something different from the lost reason. Review them with the salesperson.",
          link: "/leads/lost-review?tab=done", entityType: "user", entityId: p.userId, assignedRole: "admin", dueDate: today,
        });
      }
    }

    // ------------------------------------------------------------ 4) independent follow-up not made
    const slotCutoff = addDays(today, -(params.cadenceGraceDays + 1));
    const slots = await db.select({
      id: followUps.id, quotationId: followUps.quotationId, date: followUps.date, dayOffset: followUps.dayOffset, userId: followUps.userId,
      number: quotations.number, customer: customers.name,
    }).from(followUps)
      .innerJoin(quotations, eq(quotations.id, followUps.quotationId))
      .innerJoin(customers, eq(customers.id, quotations.customerId))
      .where(and(followUpPlanned, inArray(quotations.status, ["sent", "negotiation"]), sql`${followUps.date} <= ${slotCutoff}::date`));
    for (const s of slots) {
      const late = daysBetween(s.date, today);
      out.push({
        dedupeKey: `ctl:cad:${s.id}`,
        severity: late > 7 ? "critical" : "warning",
        title: `Day ${s.dayOffset} follow-up call on ${s.number} · ${s.customer} is ${plural(late, "day")} late`,
        message: `Due ${fmtDate(s.date)}. Call the customer, confirm they received the quotation and record what they said.`,
        link: "/follow-ups?bucket=independent", entityType: "quotation", entityId: s.quotationId, assignedRole: "coordinator", assignedUserId: s.userId ?? null, dueDate: s.date,
      });
    }

    return { alerts: out };
  },
});
