/**
 * Site visits (v6, REQ-092): assign, reschedule, cancel, mark visited, and the engineer's alert.
 * Sales, Operations or the Owner assign a visit from a lead, customer or project; the engineer sees it in
 * My visits, on Home and in the Start my day pop-up. Every change is audited. Maintainer: Sirah Digital.
 */
import "server-only";
import { and, asc, count, desc, eq, inArray, lte, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DB } from "@/db";
import { alerts, customers, leads, projects, siteVisits, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { fmtDate } from "@/lib/format";
import { canAssignVisits } from "@/lib/rbac";
import type { Role } from "@/lib/constants";
import { UserError } from "../../projects/_lib/forms";
import { cleanMapLink, cleanSystems, slotLabel, systemLabel, TIME_SLOT_KEYS, type TimeSlot } from "@/lib/site-visits";

/** agent column of the bell alert: not a scheduled agent, so the daily run never auto-closes it */
export const VISIT_ALERT_AGENT = "site_visit";
export const visitAlertKey = (visitId: number) => `visit:${visitId}`;

type Actor = { id: number; role: Role; name?: string };
export type VisitRow = typeof siteVisits.$inferSelect & { engineer: string | null; assignedByName: string | null; leadNumber: string | null; customer: string | null; projectCode: string | null };

/** Active site engineers with their system tags and how many visits each already has on `day`. */
export async function listEngineers(db: DB, day?: string) {
  const rows = await db.select({ id: users.id, name: users.name, systems: users.systems }).from(users)
    .where(and(eq(users.role, "engineer"), eq(users.active, true))).orderBy(asc(users.name));
  const load = day
    ? await db.select({ id: siteVisits.engineerId, n: count() }).from(siteVisits)
      .where(and(eq(siteVisits.visitDate, day), eq(siteVisits.status, "scheduled"))).groupBy(siteVisits.engineerId)
    : [];
  const byId = new Map(load.map((r) => [r.id, Number(r.n)]));
  return rows.map((r) => ({ ...r, systems: r.systems ?? [], openVisitsOnDay: byId.get(r.id) ?? 0 }));
}

const engineerUser = alias(users, "visit_engineer");
const assigner = alias(users, "visit_assigner");

/** Visits with names, newest date first unless `order` says otherwise. */
export async function listVisits(db: DB, where: SQL | undefined, opts: { order?: "asc" | "desc"; limit?: number } = {}): Promise<VisitRow[]> {
  const q = db.select({
    v: siteVisits, engineer: engineerUser.name, assignedByName: assigner.name, leadNumber: leads.number, customer: customers.name, projectCode: projects.code,
  })
    .from(siteVisits)
    .leftJoin(engineerUser, eq(engineerUser.id, siteVisits.engineerId))
    .leftJoin(assigner, eq(assigner.id, siteVisits.assignedBy))
    .leftJoin(leads, eq(leads.id, siteVisits.leadId))
    .leftJoin(customers, eq(customers.id, siteVisits.customerId))
    .leftJoin(projects, eq(projects.id, siteVisits.projectId))
    .where(where)
    .orderBy(opts.order === "asc" ? asc(siteVisits.visitDate) : desc(siteVisits.visitDate), asc(siteVisits.id))
    .limit(opts.limit ?? 200);
  const rows = await q;
  return rows.map((r) => ({ ...r.v, engineer: r.engineer, assignedByName: r.assignedByName, leadNumber: r.leadNumber, customer: r.customer, projectCode: r.projectCode }));
}

/** Today's and overdue scheduled visits of one engineer (Home tile, Start my day). */
export function dueVisitsFor(db: DB, engineerId: number, today: string, limit = 20) {
  return listVisits(db, and(eq(siteVisits.engineerId, engineerId), eq(siteVisits.status, "scheduled"), lte(siteVisits.visitDate, today)), { order: "asc", limit });
}

export async function loadVisit(db: DB, id: number) {
  const [v] = await db.select().from(siteVisits).where(eq(siteVisits.id, id)).limit(1);
  if (!v) throw new UserError("Site visit not found");
  return v;
}

/** The engineer on the visit, whoever assigned it, and the Owner may change it. Sales and Operations may change any visit. */
export function canChangeVisit(user: Actor, v: { engineerId: number; assignedBy: number | null }) {
  return canAssignVisits(user.role) || v.engineerId === user.id || v.assignedBy === user.id;
}

export type VisitInput = {
  leadId?: number; customerId?: number; projectId?: number;
  engineerId: number; visitDate: string; timeSlot: string; systems: string[];
  siteName?: string; address?: string; contactName?: string; phone?: string; mapLink?: string; notes?: string;
};

/** Fills site name, address, contact and phone from the lead / customer / project when the form left them blank. */
async function sourceDefaults(db: DB, d: VisitInput) {
  let siteName = d.siteName?.trim() || "";
  let address = d.address?.trim() || "";
  let contactName = d.contactName?.trim() || "";
  let phone = d.phone?.trim() || "";
  let customerId = d.customerId;
  if (d.projectId) {
    const [p] = await db.select({ name: projects.name, siteAddress: projects.siteAddress, customerId: projects.customerId }).from(projects).where(eq(projects.id, d.projectId));
    if (!p) throw new UserError("That project no longer exists");
    siteName ||= p.name; address ||= p.siteAddress ?? ""; customerId ??= p.customerId;
  }
  if (d.leadId) {
    const [l] = await db.select({ name: leads.name, company: leads.company, phone: leads.phone, city: leads.city, customerId: leads.customerId }).from(leads).where(eq(leads.id, d.leadId));
    if (!l) throw new UserError("That lead no longer exists");
    siteName ||= l.company || l.name; contactName ||= l.name; phone ||= l.phone ?? ""; address ||= l.city ?? ""; customerId ??= l.customerId ?? undefined;
  }
  if (customerId) {
    const [c] = await db.select({ name: customers.name, contactPerson: customers.contactPerson, phone: customers.phone, address: customers.address, city: customers.city })
      .from(customers).where(eq(customers.id, customerId));
    if (c) {
      siteName ||= c.name; contactName ||= c.contactPerson ?? ""; phone ||= c.phone ?? "";
      address ||= [c.address, c.city].filter(Boolean).join(", ");
    }
  }
  if (!siteName) throw new UserError("Enter the site or customer name");
  return { siteName: siteName.slice(0, 200), address: address || null, contactName: contactName.slice(0, 120) || null, phone: phone.slice(0, 30) || null, customerId: customerId ?? null };
}

async function assertEngineer(db: DB, id: number) {
  const [u] = await db.select({ id: users.id, role: users.role, active: users.active, name: users.name }).from(users).where(eq(users.id, id)).limit(1);
  if (!u || !u.active || u.role !== "engineer") throw new UserError("Choose an active site engineer");
  return u;
}

const slotOf = (s: string): TimeSlot => ((TIME_SLOT_KEYS as string[]).includes(s) ? (s as TimeSlot) : "any");

/** Bell alert for the engineer (only they and the Owner see it: assignedRole admin + assignedUserId). */
async function upsertVisitAlert(db: DB, v: typeof siteVisits.$inferSelect) {
  const what = v.systems.length ? ` (${v.systems.map(systemLabel).join(", ")})` : "";
  const content = {
    severity: "info", title: `Site visit on ${fmtDate(v.visitDate)}, ${slotLabel(v.timeSlot).toLowerCase()}: ${v.siteName}`.slice(0, 200),
    message: `${v.address ?? "Address not given"}${v.phone ? ` · ${v.phone}` : ""}${what}${v.notes ? `. ${v.notes}` : ""}`,
    link: "/site-visits", entityType: "site_visit", entityId: v.id, assignedRole: "admin", assignedUserId: v.engineerId, dueDate: v.visitDate,
  };
  await db.insert(alerts).values({ agent: VISIT_ALERT_AGENT, dedupeKey: visitAlertKey(v.id), status: "open", ...content })
    .onConflictDoUpdate({ target: alerts.dedupeKey, set: { ...content, status: "open", snoozedUntil: null, resolvedAt: null } });
}

async function closeVisitAlert(db: DB, visitId: number) {
  await db.update(alerts).set({ status: "done", resolvedAt: new Date(), snoozedUntil: null })
    .where(and(eq(alerts.dedupeKey, visitAlertKey(visitId)), inArray(alerts.status, ["open", "snoozed"])));
}

export async function assignVisit(db: DB, user: Actor, d: VisitInput, today: string): Promise<number> {
  if (!canAssignVisits(user.role)) throw new UserError("Only Sales, Operations or the Owner can assign site visits");
  if (!d.leadId && !d.customerId && !d.projectId && !d.siteName?.trim()) throw new UserError("Assign the visit from a lead, customer or project");
  if (d.visitDate < today) throw new UserError("The visit date cannot be in the past");
  await assertEngineer(db, d.engineerId);
  const filled = await sourceDefaults(db, d);
  const systems = cleanSystems(d.systems);
  const [v] = await db.insert(siteVisits).values({
    leadId: d.leadId ?? null, customerId: filled.customerId, projectId: d.projectId ?? null, engineerId: d.engineerId,
    visitDate: d.visitDate, timeSlot: slotOf(d.timeSlot), systems, siteName: filled.siteName, address: filled.address,
    contactName: filled.contactName, phone: filled.phone, mapLink: cleanMapLink(d.mapLink), notes: d.notes?.trim() || null,
    status: "scheduled", assignedBy: user.id,
  }).returning();
  await upsertVisitAlert(db, v);
  await audit(db, user.id, "create", "site_visit", v.id, { engineerId: v.engineerId, visitDate: v.visitDate, timeSlot: v.timeSlot, systems, leadId: v.leadId, customerId: v.customerId, projectId: v.projectId });
  return v.id;
}

export async function rescheduleVisit(db: DB, user: Actor, id: number, d: { visitDate: string; timeSlot: string; engineerId?: number; reason?: string }, today: string) {
  const v = await loadVisit(db, id);
  if (!canChangeVisit(user, v)) throw new UserError("You cannot change this visit");
  if (v.status !== "scheduled") throw new UserError("Only a scheduled visit can be moved");
  if (d.visitDate < today) throw new UserError("The new date cannot be in the past");
  let engineerId = v.engineerId;
  if (d.engineerId && d.engineerId !== v.engineerId) {
    if (!canAssignVisits(user.role)) throw new UserError("Only Sales, Operations or the Owner can hand the visit to another engineer");
    await assertEngineer(db, d.engineerId);
    engineerId = d.engineerId;
  }
  const note = d.reason?.trim() ? `Moved from ${fmtDate(v.visitDate)}: ${d.reason.trim()}` : `Moved from ${fmtDate(v.visitDate)}`;
  const [nv] = await db.update(siteVisits).set({
    visitDate: d.visitDate, timeSlot: slotOf(d.timeSlot), engineerId, rescheduled: v.rescheduled + 1, outcome: note.slice(0, 1000),
  }).where(eq(siteVisits.id, id)).returning();
  await upsertVisitAlert(db, nv);
  await audit(db, user.id, "reschedule", "site_visit", id, { reason: d.reason ?? null }, {
    visitDate: [v.visitDate, nv.visitDate], timeSlot: [v.timeSlot, nv.timeSlot], ...(engineerId !== v.engineerId ? { engineerId: [v.engineerId, engineerId] } : {}),
  });
}

export async function cancelVisit(db: DB, user: Actor, id: number, reason: string) {
  const v = await loadVisit(db, id);
  if (!canChangeVisit(user, v)) throw new UserError("You cannot change this visit");
  if (v.status !== "scheduled") throw new UserError("Only a scheduled visit can be cancelled");
  if (reason.trim().length < 3) throw new UserError("Say why the visit is cancelled");
  await db.update(siteVisits).set({ status: "cancelled", outcome: reason.trim().slice(0, 1000) }).where(eq(siteVisits.id, id));
  await closeVisitAlert(db, id);
  await audit(db, user.id, "cancel", "site_visit", id, { reason: reason.trim() }, { status: [v.status, "cancelled"] });
}

export async function markVisited(db: DB, user: Actor, id: number, outcome: string | undefined) {
  const v = await loadVisit(db, id);
  if (!canChangeVisit(user, v)) throw new UserError("You cannot change this visit");
  if (v.status === "cancelled") throw new UserError("This visit was cancelled");
  if (v.status === "visited") return;
  await db.update(siteVisits).set({ status: "visited", visitedAt: new Date(), outcome: outcome?.trim().slice(0, 1000) || v.outcome }).where(eq(siteVisits.id, id));
  await closeVisitAlert(db, id);
  await audit(db, user.id, "visited", "site_visit", id, { outcome: outcome ?? null }, { status: [v.status, "visited"] });
}

/** A survey started from the visit is linked back to it (and the visit counts as done). */
export async function linkVisitSurvey(db: DB, userId: number, visitId: number, surveyId: number) {
  const [v] = await db.select({ id: siteVisits.id, status: siteVisits.status }).from(siteVisits).where(eq(siteVisits.id, visitId)).limit(1);
  if (!v) return;
  await db.update(siteVisits).set({ surveyId, ...(v.status === "scheduled" ? { status: "visited", visitedAt: new Date() } : {}) }).where(eq(siteVisits.id, visitId));
  if (v.status === "scheduled") await closeVisitAlert(db, visitId);
  await audit(db, userId, "update", "site_visit", visitId, { surveyId });
}
