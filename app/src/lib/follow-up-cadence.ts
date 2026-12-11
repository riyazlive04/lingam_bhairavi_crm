/**
 * v5 independent follow-up cadence (Quotation Reference Pack: "Follow-up | Independent coordinator | Receipt and
 * outcome verification" and "Independently follow up on days 1, 5 and 15").
 *
 * When a quotation is issued, three follow_ups rows are planned for the coordinator: day 1, 5 and 15 after the
 * issue date (`independent = true`, `day_offset` set, no outcome and no notes yet). A planned row is "open" until
 * someone records what the customer said; logged follow-ups always have an outcome or a note (logFollowUp
 * requires one), so `outcome IS NULL AND notes IS NULL` marks a planned slot. Recording a slot as coordinator,
 * operations or owner sets `outcome_verified`.
 * Maintainer: Sirah Digital.
 */
import { and, asc, eq, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import { followUps, quotations, users } from "@/db/schema";
import { audit } from "./audit";
import type { Role } from "./constants";
import { addDays, todayIST } from "./format";
import { canVerifyLost } from "./rbac";

export const CADENCE_DAYS = [1, 5, 15] as const;
export type CadenceDay = (typeof CADENCE_DAYS)[number];

/** Planned slot dates for a quote issued on `issuedOn` (YYYY-MM-DD, IST). */
export function cadenceDates(issuedOn: string): { dayOffset: CadenceDay; date: string }[] {
  return CADENCE_DAYS.map((d) => ({ dayOffset: d, date: addDays(issuedOn, d) }));
}

/** A planned slot nobody has recorded yet. */
export function isPlannedFollowUp(f: { outcome: string | null; notes: string | null }): boolean {
  return f.outcome == null && (f.notes == null || f.notes === "");
}

/** SQL: follow-ups that really happened (excludes planned, unrecorded cadence slots). */
export const followUpLogged: SQL = or(isNotNull(followUps.outcome), isNotNull(followUps.notes))!;
/** SQL: planned cadence slots still waiting for a call. */
export const followUpPlanned: SQL = and(isNotNull(followUps.dayOffset), isNull(followUps.outcome), isNull(followUps.notes))!;

export type SlotState = "done" | "overdue" | "due" | "upcoming";
export function slotState(f: { date: string; outcome: string | null; notes: string | null }, today: string): SlotState {
  if (!isPlannedFollowUp(f)) return "done";
  return f.date < today ? "overdue" : f.date === today ? "due" : "upcoming";
}

/** "Did the customer receive the quotation?" asked on every independent call (pack: receipt verification). */
export const RECEIPT_OPTIONS = ["yes", "no", "unknown"] as const;
export const RECEIPT_TEXT: Record<(typeof RECEIPT_OPTIONS)[number], string> = {
  yes: "Customer confirmed they received the quotation.",
  no: "Customer says they did not receive the quotation.",
  unknown: "Could not confirm receipt.",
};
export const RECEIPT_LABEL: Record<(typeof RECEIPT_OPTIONS)[number], string> = { yes: "Received", no: "Not received", unknown: "Not confirmed" };

/** Who records an outcome as verified: the independent roles (coordinator, operations, owner). Never sales. */
export const isIndependentRole = (role: Role | undefined) => canVerifyLost(role);

const istDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);

/** The active coordinator with the fewest open planned slots (null when the company has no coordinator). */
export async function pickCoordinator(db: DB): Promise<number | null> {
  const rows = await db
    .select({
      id: users.id,
      open: sql<number>`(select count(*) from ${followUps} f where f.user_id = ${users.id} and f.day_offset is not null and f.outcome is null and f.notes is null)`.mapWith(Number),
    })
    .from(users)
    .where(and(eq(users.role, "coordinator"), eq(users.active, true)))
    .orderBy(asc(users.id));
  if (!rows.length) return null;
  return [...rows].sort((a, b) => a.open - b.open || a.id - b.id)[0].id;
}

/**
 * Plans the day 1 / 5 / 15 coordinator follow-ups for an issued quotation. Idempotent: a quotation that already
 * has cadence rows gets none. Uses quotations.issued_at, else sent_at, else now. Never throws (sending a quote
 * must not fail because of the plan); returns how many rows it created.
 */
export async function scheduleQuoteFollowUps(db: DB, quotationId: number, actorId: number | null): Promise<number> {
  try {
    const [q] = await db.select({ id: quotations.id, issuedAt: quotations.issuedAt, sentAt: quotations.sentAt })
      .from(quotations).where(eq(quotations.id, quotationId)).limit(1);
    if (!q) return 0;
    const [existing] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(followUps)
      .where(and(eq(followUps.quotationId, quotationId), isNotNull(followUps.dayOffset)));
    if (Number(existing?.n ?? 0) > 0) return 0;
    const issuedOn = istDay(q.issuedAt ?? q.sentAt ?? new Date());
    const coordinator = await pickCoordinator(db);
    const rows = cadenceDates(issuedOn).map((s) => ({
      quotationId, date: s.date, mode: "call", independent: true, dayOffset: s.dayOffset, userId: coordinator,
    }));
    const inserted = await db.insert(followUps).values(rows).returning({ id: followUps.id });
    await audit(db, actorId, "create", "follow_up_plan", quotationId, {
      days: [...CADENCE_DAYS], dates: rows.map((r) => r.date), assignedTo: coordinator, followUpIds: inserted.map((r) => r.id),
    });
    return inserted.length;
  } catch (e) {
    console.error("scheduleQuoteFollowUps failed", e);
    return 0;
  }
}

export type SlotRow = {
  id: number; quotationId: number; date: string; dayOffset: number | null; userId: number | null;
  outcome: string | null; notes: string | null; outcomeVerified: boolean;
};

/** The earliest open slot that is due (date <= today) for a quotation, if any. */
export async function dueOpenSlot(db: DB, quotationId: number, today = todayIST()): Promise<SlotRow | null> {
  const [r] = await db.select({
    id: followUps.id, quotationId: followUps.quotationId, date: followUps.date, dayOffset: followUps.dayOffset, userId: followUps.userId,
    outcome: followUps.outcome, notes: followUps.notes, outcomeVerified: followUps.outcomeVerified,
  }).from(followUps)
    .where(and(eq(followUps.quotationId, quotationId), followUpPlanned, sql`${followUps.date} <= ${today}::date`))
    .orderBy(asc(followUps.date), asc(followUps.id)).limit(1);
  return r ?? null;
}
