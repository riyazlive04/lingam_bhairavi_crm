"use server";
import { inheritCompany, parseCompany } from "@/lib/companies";
import { getActiveCompany } from "@/lib/active-company";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, gte, isNull, ne, notInArray, or } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { amcContracts, amcExtinguisherChecks, amcVisits, projects, serviceCalls } from "@/db/schema";
import { requireUser, requireWrite } from "@/lib/auth";
import type { SessionUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { addDays, round2, todayIST } from "@/lib/format";
import { nextNumber } from "@/lib/sequence";
import {
  AMC_SYSTEM_KEYS, BILLING_FREQUENCIES, COVERAGE, OPEN_CALL_STATUSES, defaultEndDate, renewalDates, replanVisitDates, serviceDueBy, visitFollowUpText, type BillingFrequency, type Coverage,
} from "@/lib/amc";
import { UserError, errMsg, flashUrl, zDate, zId, zMoney, zOptDate, zOptId, zOptText } from "../projects/_lib/forms";
import { amcAccess } from "./_lib/access";
import { assertCustomer, assertEngineer, assertProjectOf, insertContract } from "./_lib/contracts";
import { SalespersonError, formSalesperson, lastSalespersonOfCustomer } from "@/lib/salesperson-server";

/** v9: the optional salesperson on the contract form (a wrong pick reads as a normal form error). */
async function contractSalesperson(db: DB, form: FormData, opts: Parameters<typeof formSalesperson>[2]): Promise<number | null> {
  try {
    return await formSalesperson(db, form, opts);
  } catch (e) {
    if (e instanceof SalespersonError) throw new UserError(e.message);
    throw e;
  }
}

const FREQ = Object.keys(BILLING_FREQUENCIES) as [BillingFrequency, ...BillingFrequency[]];
const COV = Object.keys(COVERAGE) as [Coverage, ...Coverage[]];

function requireManage(role: Parameters<typeof amcAccess>[0]) {
  if (!amcAccess(role).manage) throw new UserError("Only the owner or sales can change contracts");
}

const ContractInput = z.object({
  customerId: zId,
  projectId: zOptId,
  siteAddress: zOptText(1000),
  systems: z.array(z.enum(AMC_SYSTEM_KEYS)).min(1, "Pick at least one system").max(10),
  scope: zOptText(5000),
  startDate: zDate,
  endDate: zDate,
  value: zMoney,
  billingFrequency: z.enum(FREQ),
  visitsPerYear: z.coerce.number().int("Visits per year must be a whole number").min(0).max(52, "Visits per year cannot be more than 52"),
  coverage: z.enum(COV),
  responseHours: z.coerce.number().int("Response time must be whole hours").min(1, "Response time must be at least 1 hour").max(720),
  engineerId: zOptId,
  notes: zOptText(5000),
}).refine((d) => d.endDate >= d.startDate, { message: "End date must be on or after the start date", path: ["endDate"] })
  .refine((d) => d.endDate <= addDays(d.startDate, 366 * 5), { message: "A contract can run for at most 5 years", path: ["endDate"] });

/** Create a contract: number via nextNumber("amc"), status active, visits auto-scheduled (rule 19). */
export async function createContract(form: FormData) {
  const user = await requireWrite("amc", "contracts");
  const db = await getDb();
  let target = "/amc";
  try {
    requireManage(user);
    const d = ContractInput.parse({ ...Object.fromEntries(form), systems: form.getAll("systems") });
    await assertCustomer(db, d.customerId);
    if (d.projectId) await assertProjectOf(db, d.projectId, d.customerId);
    if (d.engineerId) await assertEngineer(db, d.engineerId);
    const salespersonId = await contractSalesperson(db, form, { fallback: async () => (user.role === "sales" ? user.id : lastSalespersonOfCustomer(db, d.customerId)) });
    // v7: the project's company when it is for a project, else the company this session works in
    const [proj] = d.projectId ? await db.select({ company: projects.company }).from(projects).where(eq(projects.id, d.projectId)) : [];
    const company = inheritCompany(proj, await getActiveCompany(user));
    const created = await db.transaction((tx) => insertContract(tx, {
      company, customerId: d.customerId, projectId: d.projectId ?? null, siteAddress: d.siteAddress ?? null, systems: [...new Set(d.systems)],
      scope: d.scope ?? null, startDate: d.startDate, endDate: d.endDate, value: round2(d.value), billingFrequency: d.billingFrequency,
      visitsPerYear: d.visitsPerYear, coverage: d.coverage, responseHours: d.responseHours, engineerId: d.engineerId ?? null, notes: d.notes ?? null, salespersonId,
    }, user.id));
    await audit(db, user.id, "create", "amc_contract", created.id, { number: created.number, customerId: d.customerId, value: d.value, visits: created.visits, salespersonId });
    target = flashUrl(`/amc/${created.id}`, "ok", `Contract ${created.number} created with ${created.visits} visit${created.visits === 1 ? "" : "s"} scheduled`);
  } catch (e) {
    target = flashUrl("/amc/new", "err", errMsg(e));
  }
  revalidatePath("/amc");
  redirect(target);
}

const RenewInput = z.object({
  id: zId,
  value: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().min(0, "Value cannot be negative").max(1e11).optional()),
  startDate: zOptDate,
  endDate: zOptDate,
  visitsPerYear: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().min(0).max(52).optional()),
});

/**
 * Renew: new contract from this one with dates moved on a year (rule 19). A lapsed contract becomes "renewed" now;
 * one renewed early keeps running (visits, calls, billing) until its end date, when the service agent marks it renewed.
 */
export async function renewContract(form: FormData) {
  const user = await requireWrite("amc", "contracts");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/amc/${id}`;
  try {
    requireManage(user);
    const d = RenewInput.parse(Object.fromEntries(form));
    const [old] = await db.select().from(amcContracts).where(eq(amcContracts.id, d.id)).limit(1);
    if (!old) throw new UserError("Contract not found");
    if (old.status !== "active" && old.status !== "expired") throw new UserError(`A ${old.status} contract cannot be renewed`);
    const dates = renewalDates(old.endDate);
    const startDate = d.startDate ?? dates.startDate;
    const endDate = d.endDate ?? (d.startDate ? defaultEndDate(d.startDate) : dates.endDate);
    if (endDate < startDate) throw new UserError("End date must be on or after the start date");
    const value = round2(d.value ?? Number(old.value));
    const lapsed = old.endDate < todayIST();
    const created = await db.transaction(async (tx) => {
      // row lock: a double click or a second user cannot renew the same contract twice
      const [cur] = await tx.select({ status: amcContracts.status }).from(amcContracts).where(eq(amcContracts.id, old.id)).for("update");
      if (!cur || (cur.status !== "active" && cur.status !== "expired")) throw new UserError("This contract was already renewed or cancelled");
      const [dup] = await tx.select({ number: amcContracts.number }).from(amcContracts)
        .where(and(eq(amcContracts.renewalOf, old.id), ne(amcContracts.status, "cancelled"))).limit(1);
      if (dup) throw new UserError(`This contract is already renewed as ${dup.number}`);
      if (lapsed) await tx.update(amcContracts).set({ status: "renewed" }).where(eq(amcContracts.id, old.id));
      return insertContract(tx, {
        company: parseCompany(old.company), customerId: old.customerId, projectId: old.projectId, siteAddress: old.siteAddress, systems: old.systems ?? [], scope: old.scope,
        startDate, endDate, value, billingFrequency: old.billingFrequency, visitsPerYear: d.visitsPerYear ?? old.visitsPerYear,
        coverage: old.coverage, responseHours: old.responseHours, engineerId: old.engineerId, notes: old.notes, renewalOf: old.id,
        salespersonId: old.salespersonId, // v9: a renewal stays with the same salesperson
      }, user.id);
    });
    await audit(db, user.id, "create", "amc_contract", created.id, { renewalOf: old.id, number: created.number, value, oldValue: old.value });
    await audit(db, user.id, "update", "amc_contract", old.id, { status: lapsed ? [old.status, "renewed"] : old.status, renewedAs: created.id });
    target = flashUrl(`/amc/${created.id}`, "ok", `Renewed as ${created.number}`);
  } catch (e) {
    target = flashUrl(`/amc/${id}`, "err", errMsg(e));
  }
  revalidatePath("/amc");
  redirect(target);
}

/** Cancel a contract; its remaining scheduled visits are cancelled too. */
export async function cancelContract(form: FormData) {
  const user = await requireWrite("amc", "contracts");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/amc/${id}`;
  try {
    requireManage(user);
    const reason = zOptText(500).parse(form.get("reason"));
    const [c] = await db.select({ status: amcContracts.status, notes: amcContracts.notes, renewalOf: amcContracts.renewalOf }).from(amcContracts).where(eq(amcContracts.id, id)).limit(1);
    if (!c) throw new UserError("Contract not found");
    if (c.status === "cancelled" || c.status === "renewed") throw new UserError(`This contract is already ${c.status}`);
    const note = `Cancelled on ${todayIST()}${reason ? `: ${reason}` : ""}`;
    const visits = await db.transaction(async (tx) => {
      await tx.update(amcContracts).set({ status: "cancelled", notes: c.notes ? `${c.notes}\n${note}` : note }).where(eq(amcContracts.id, id));
      // Cancelling a renewal gives the old contract back its own status (a lapsed one was marked "renewed"), so it can be renewed again.
      if (c.renewalOf) {
        const [old] = await tx.select({ status: amcContracts.status, endDate: amcContracts.endDate }).from(amcContracts).where(eq(amcContracts.id, c.renewalOf));
        if (old?.status === "renewed") await tx.update(amcContracts).set({ status: old.endDate < todayIST() ? "expired" : "active" }).where(eq(amcContracts.id, c.renewalOf));
      }
      return tx.update(amcVisits).set({ status: "cancelled" })
        .where(and(eq(amcVisits.contractId, id), eq(amcVisits.status, "scheduled"))).returning({ id: amcVisits.id });
    });
    await audit(db, user.id, "update", "amc_contract", id, { status: [c.status, "cancelled"], reason: reason ?? null, visitsCancelled: visits.length });
    target = flashUrl(`/amc/${id}`, "ok", "Contract cancelled");
  } catch (e) {
    target = flashUrl(`/amc/${id}`, "err", errMsg(e));
  }
  revalidatePath("/amc");
  redirect(target);
}

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

/** Scheduled visits that had no engineer or the old one move to the new engineer. */
async function moveScheduledVisits(tx: Tx, contractId: number, oldEngineerId: number | null, engineerId: number | null) {
  await tx.update(amcVisits).set({ engineerId }).where(and(
    eq(amcVisits.contractId, contractId), eq(amcVisits.status, "scheduled"),
    oldEngineerId ? or(isNull(amcVisits.engineerId), eq(amcVisits.engineerId, oldEngineerId)) : isNull(amcVisits.engineerId),
  ));
}

/**
 * Edit a saved contract: every field of the new-contract form except the customer. A new engineer takes over the
 * upcoming visits. With "replan" (dates or visits per year changed), scheduled visits from today on are planned again;
 * done and missed visits, and visits with extinguisher checks saved, are never touched. Owner, sales and coordinator.
 */
export async function updateContract(form: FormData) {
  const user = await requireUser("amc", "contracts");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/amc/${id}/edit`;
  try {
    if (!amcAccess(user).edit) throw new UserError("Only the owner, sales or the coordinator can edit contracts");
    const [old] = await db.select().from(amcContracts).where(eq(amcContracts.id, id)).limit(1);
    if (!old) throw new UserError("Contract not found");
    if (old.status === "cancelled" || old.status === "renewed") throw new UserError(`A ${old.status} contract cannot be edited`);
    const d = ContractInput.parse({ ...Object.fromEntries(form), customerId: old.customerId, systems: form.getAll("systems") });
    if (d.projectId) await assertProjectOf(db, d.projectId, old.customerId);
    const engineerId = d.engineerId ?? null;
    if (engineerId && engineerId !== old.engineerId) await assertEngineer(db, engineerId);
    const salespersonId = await contractSalesperson(db, form, { current: old.salespersonId });
    const today = todayIST();
    const planChanged = d.startDate !== old.startDate || d.endDate !== old.endDate || d.visitsPerYear !== old.visitsPerYear;
    const replan = planChanged && form.get("replan") === "1";
    const values = {
      projectId: d.projectId ?? null, siteAddress: d.siteAddress ?? null, systems: [...new Set(d.systems)], scope: d.scope ?? null,
      startDate: d.startDate, endDate: d.endDate, value: round2(d.value), billingFrequency: d.billingFrequency, visitsPerYear: d.visitsPerYear,
      coverage: d.coverage, responseHours: d.responseHours, engineerId, notes: d.notes ?? null, salespersonId,
      // a lapsed contract whose end date moves forward runs again
      status: old.status === "expired" && d.endDate >= today ? "active" : old.status,
    };
    const plan = await db.transaction(async (tx) => {
      await tx.update(amcContracts).set(values).where(eq(amcContracts.id, id));
      if (engineerId !== old.engineerId) await moveScheduledVisits(tx, id, old.engineerId, engineerId);
      if (!replan) return null;
      const withChecks = tx.select({ v: amcExtinguisherChecks.visitId }).from(amcExtinguisherChecks)
        .innerJoin(amcVisits, eq(amcVisits.id, amcExtinguisherChecks.visitId)).where(eq(amcVisits.contractId, id));
      const removed = await tx.delete(amcVisits).where(and(
        eq(amcVisits.contractId, id), eq(amcVisits.status, "scheduled"), gte(amcVisits.scheduledDate, today), notInArray(amcVisits.id, withChecks),
      )).returning({ id: amcVisits.id });
      const kept = await tx.select({ d: amcVisits.scheduledDate }).from(amcVisits).where(and(eq(amcVisits.contractId, id), ne(amcVisits.status, "cancelled")));
      const dates = replanVisitDates(d.startDate, d.endDate, d.visitsPerYear, today, kept.map((k) => k.d));
      if (dates.length) await tx.insert(amcVisits).values(dates.map((date) => ({ contractId: id, scheduledDate: date, status: "scheduled", engineerId })));
      return { removed: removed.length, added: dates.length };
    });
    const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((old as Record<string, unknown>)[k]))
      .map(([k, v]) => [k, [(old as Record<string, unknown>)[k], v]]));
    await audit(db, user.id, "update", "amc_contract", id, { ...changed, ...(plan ? { visitsReplanned: plan } : {}) });
    target = flashUrl(`/amc/${id}`, "ok", plan ? `Contract saved. Upcoming visits planned again: ${plan.added} scheduled` : "Contract saved");
  } catch (e) {
    target = flashUrl(`/amc/${id}/edit`, "err", errMsg(e));
  }
  revalidatePath("/amc");
  revalidatePath(`/amc/${id}`);
  redirect(target);
}

/** Change the contract engineer; scheduled visits that had no engineer or the old one move to the new engineer. */
export async function assignContractEngineer(form: FormData) {
  const user = await requireWrite("amc", "contracts");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/amc/${id}`;
  try {
    requireManage(user);
    const engineerId = zOptId.parse(form.get("engineerId")) ?? null;
    if (engineerId) await assertEngineer(db, engineerId);
    const [c] = await db.select({ engineerId: amcContracts.engineerId }).from(amcContracts).where(eq(amcContracts.id, id)).limit(1);
    if (!c) throw new UserError("Contract not found");
    await db.transaction(async (tx) => {
      await tx.update(amcContracts).set({ engineerId }).where(eq(amcContracts.id, id));
      await moveScheduledVisits(tx, id, c.engineerId, engineerId);
    });
    await audit(db, user.id, "update", "amc_contract", id, { engineerId: [c.engineerId, engineerId] });
    target = flashUrl(`/amc/${id}`, "ok", engineerId ? "Engineer assigned" : "Engineer removed");
  } catch (e) {
    target = flashUrl(`/amc/${id}`, "err", errMsg(e));
  }
  revalidatePath(`/amc/${id}`);
  redirect(target);
}

// ---------------------------------------------------------------- visits
/** Engineers work on visits assigned to them or unassigned ones; owner and sales can act on any visit (same rule as service calls). */
function assertVisitWork(user: SessionUser, visitEngineerId: number | null) {
  if (amcAccess(user).manage) return;
  if (visitEngineerId != null && visitEngineerId !== user.id) throw new UserError("This visit is assigned to another engineer");
}

async function loadVisit(visitId: number) {
  const db = await getDb();
  const [v] = await db.select({ v: amcVisits, contractStatus: amcContracts.status, contractId: amcContracts.id })
    .from(amcVisits).innerJoin(amcContracts, eq(amcContracts.id, amcVisits.contractId)).where(eq(amcVisits.id, visitId)).limit(1);
  if (!v) throw new UserError("Visit not found");
  if (v.contractStatus === "cancelled") throw new UserError("This contract is cancelled");
  return v;
}

const ChecklistItem = z.object({
  item: z.string().trim().min(1).max(300),
  ok: z.boolean(),
  remark: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(300).optional()),
});
const VisitInput = z.object({
  doneDate: zDate,
  engineerId: zOptId,
  findings: zOptText(5000),
  recommendations: zOptText(5000),
  customerSignoff: zOptText(120),
});

/** Record (or correct) a visit report: checklist OK / Not OK + remark per item, findings, sign-off. Marks the visit done. */
export async function recordVisit(form: FormData) {
  const user = await requireWrite("amc", "contracts");
  const db = await getDb();
  const visitId = Number(form.get("visitId")) || 0;
  const contractId = Number(form.get("contractId")) || 0;
  const back = `/amc/${contractId}/visits/${visitId}`;
  let target = back;
  try {
    const v = await loadVisit(visitId);
    if (v.contractId !== contractId) throw new UserError("Visit not found");
    assertVisitWork(user, v.v.engineerId);
    if (v.v.status === "cancelled") throw new UserError("This visit was cancelled");
    const d = VisitInput.parse(Object.fromEntries(form));
    if (d.doneDate > todayIST()) throw new UserError("Visit date cannot be in the future");
    let raw: unknown = [];
    try { raw = JSON.parse(String(form.get("checklist") ?? "[]")); } catch { throw new UserError("Checklist data is invalid"); }
    const checklist = z.array(ChecklistItem).max(300).parse(raw);
    if (!checklist.length && !d.findings) throw new UserError("Tick the checklist or write the findings before saving");
    // an engineer records the visit as themselves; only the owner or sales can name another engineer
    const engineerId = amcAccess(user).manage
      ? d.engineerId ?? v.v.engineerId ?? null
      : v.v.engineerId ?? user.id;
    if (engineerId && engineerId !== v.v.engineerId) await assertEngineer(db, engineerId);
    const notOkItems = checklist.filter((c) => !c.ok);
    const notOk = notOkItems.length;
    // Not OK items become one service call per visit, so the fault is tracked to a fix under the contract's response time.
    // Correcting the report updates that call while it is still open; a resolved or closed call is left as it is.
    const call = await db.transaction(async (tx) => {
      await tx.update(amcVisits).set({
        status: "done", doneDate: d.doneDate, engineerId, checklist, findings: d.findings ?? null,
        recommendations: d.recommendations ?? null, customerSignoff: d.customerSignoff ?? null,
      }).where(eq(amcVisits.id, visitId));
      if (!notOk) return null;
      const [k] = await tx.select().from(amcContracts).where(eq(amcContracts.id, contractId)).for("update");
      const description = visitFollowUpText(k.number, d.doneDate, notOkItems);
      const [existing] = await tx.select({ id: serviceCalls.id, number: serviceCalls.number, status: serviceCalls.status })
        .from(serviceCalls).where(eq(serviceCalls.amcVisitId, visitId)).limit(1);
      if (existing) {
        if (!(OPEN_CALL_STATUSES as readonly string[]).includes(existing.status)) return { ...existing, action: "kept" as const };
        await tx.update(serviceCalls).set({ description }).where(eq(serviceCalls.id, existing.id));
        return { ...existing, action: "updated" as const };
      }
      const raisedAt = new Date();
      const company = parseCompany(k.company); // v7: the call is in the contract's company
      const number = await nextNumber(tx as unknown as DB, "service_call", undefined, company);
      const [row] = await tx.insert(serviceCalls).values({
        company, number, customerId: k.customerId, contractId: k.id, projectId: k.projectId, raisedAt, dueBy: serviceDueBy(raisedAt, k.responseHours),
        reportedBy: "AMC visit", priority: "normal", description, status: engineerId ? "assigned" : "open", engineerId,
        chargeable: false, amcVisitId: visitId, createdBy: user.id,
      }).returning({ id: serviceCalls.id });
      return { id: row.id, number, status: engineerId ? "assigned" : "open", action: "created" as const };
    });
    await audit(db, user.id, v.v.status === "done" ? "update" : "create", "amc_visit", visitId, { contractId, doneDate: d.doneDate, items: checklist.length, notOk, serviceCallId: call?.id });
    if (call?.action === "created") await audit(db, user.id, "create", "service_call", call.id, { number: call.number, contractId, amcVisitId: visitId, notOk });
    const callMsg = !call ? "" : call.action === "created" ? `: service call ${call.number} raised` : call.action === "updated" ? `: service call ${call.number} updated` : ` (service call ${call.number} is already ${call.status})`;
    target = flashUrl(`/amc/${contractId}`, "ok", `Visit report saved${notOk ? `. ${notOk} item${notOk === 1 ? " needs" : "s need"} attention${callMsg}` : ""}`);
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  revalidatePath(`/amc/${contractId}`);
  revalidatePath("/amc");
  revalidatePath("/service-calls");
  redirect(target);
}

/** Move a scheduled (or missed) visit to a new date. */
export async function rescheduleVisit(form: FormData) {
  const user = await requireWrite("amc", "contracts");
  const db = await getDb();
  const visitId = Number(form.get("visitId")) || 0;
  const contractId = Number(form.get("contractId")) || 0;
  const back = `/amc/${contractId}/visits/${visitId}`;
  let target = back;
  try {
    const v = await loadVisit(visitId);
    if (v.contractId !== contractId) throw new UserError("Visit not found");
    assertVisitWork(user, v.v.engineerId);
    if (v.v.status !== "scheduled" && v.v.status !== "missed") throw new UserError("Only scheduled or missed visits can be rescheduled");
    const date = zDate.parse(form.get("date"));
    if (date < addDays(todayIST(), -1)) throw new UserError("Pick today or a later date");
    await db.update(amcVisits).set({ scheduledDate: date, status: "scheduled" }).where(eq(amcVisits.id, visitId));
    await audit(db, user.id, "update", "amc_visit", visitId, { scheduledDate: [v.v.scheduledDate, date], status: [v.v.status, "scheduled"] });
    target = flashUrl(`/amc/${contractId}`, "ok", "Visit rescheduled");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  revalidatePath(`/amc/${contractId}`);
  redirect(target);
}

/** Mark a scheduled visit as missed, with a reason (kept in findings). */
export async function markVisitMissed(form: FormData) {
  const user = await requireWrite("amc", "contracts");
  const db = await getDb();
  const visitId = Number(form.get("visitId")) || 0;
  const contractId = Number(form.get("contractId")) || 0;
  const back = `/amc/${contractId}/visits/${visitId}`;
  let target = back;
  try {
    const v = await loadVisit(visitId);
    if (v.contractId !== contractId) throw new UserError("Visit not found");
    assertVisitWork(user, v.v.engineerId);
    if (v.v.status !== "scheduled") throw new UserError("Only a scheduled visit can be marked missed");
    const reason = zOptText(500).parse(form.get("reason"));
    await db.update(amcVisits).set({ status: "missed", findings: reason ? `Missed: ${reason}` : "Missed" }).where(eq(amcVisits.id, visitId));
    await audit(db, user.id, "update", "amc_visit", visitId, { status: ["scheduled", "missed"], reason: reason ?? null });
    target = flashUrl(`/amc/${contractId}`, "ok", "Visit marked missed");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  revalidatePath(`/amc/${contractId}`);
  redirect(target);
}

/** Assign the engineer for one visit. */
export async function assignVisitEngineer(form: FormData) {
  const user = await requireWrite("amc", "contracts");
  const db = await getDb();
  const visitId = Number(form.get("visitId")) || 0;
  const contractId = Number(form.get("contractId")) || 0;
  const back = `/amc/${contractId}/visits/${visitId}`;
  let target = back;
  try {
    const v = await loadVisit(visitId);
    if (v.contractId !== contractId) throw new UserError("Visit not found");
    assertVisitWork(user, v.v.engineerId);
    const engineerId = zOptId.parse(form.get("engineerId")) ?? null;
    // engineers may take a visit themselves; assigning someone else is for the owner or sales
    if (!amcAccess(user).manage && engineerId !== user.id) throw new UserError("You can only assign a visit to yourself");
    if (engineerId) await assertEngineer(db, engineerId);
    await db.update(amcVisits).set({ engineerId }).where(eq(amcVisits.id, visitId));
    await audit(db, user.id, "update", "amc_visit", visitId, { engineerId: [v.v.engineerId, engineerId] });
    target = flashUrl(back, "ok", "Engineer updated");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  revalidatePath(`/amc/${contractId}`);
  redirect(target);
}
