"use server";
/** Leads: server actions (capture, activity log, status, customer and quotation links). Maintainer: Sirah Digital. */
import { LOST_CATEGORIES, LOST_CATEGORY_LABEL } from "@/lib/lost-reasons";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { customers, leadActivities, leads, users } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getCustomerDefaults } from "@/lib/document-settings";
import { canWrite } from "@/lib/rbac";
import { nextNumber } from "@/lib/sequence";
import { todayIST } from "@/lib/format";
import {
  composeActivityNote, isOpenLead, LEAD_ACTIVITY_MODES, LEAD_OUTCOMES, leadStatusAfterActivity, leadStatusLabel,
} from "@/lib/leads";
import type { SessionUser } from "@/lib/session";
import { UserError, errMsg, flashUrl, zId, zOptDate, zOptText } from "../projects/_lib/forms";
import { LeadInput, leadValues, requireContact } from "./_lib/capture";
import { diffFields } from "@/lib/audit-diff"; // v5 follow-up and control
import { NOT_YOUR_LEAD, leadInScope } from "@/lib/record-scope-server";

async function assertOwner(db: DB, ownerId: number | undefined) {
  if (!ownerId) return;
  const [u] = await db.select({ id: users.id, role: users.role, active: users.active }).from(users).where(eq(users.id, ownerId)).limit(1);
  if (!u || !u.active || (u.role !== "sales" && u.role !== "admin")) throw new UserError("Choose an active sales person as the owner");
}
/** Lead of: any active staff member. */
async function assertLeadOf(db: DB, id: number | undefined) {
  if (!id) return;
  const [u] = await db.select({ id: users.id, active: users.active }).from(users).where(eq(users.id, id)).limit(1);
  if (!u || !u.active) throw new UserError("Choose an active staff member for Lead of");
}
async function assertCustomer(db: DB, customerId: number | undefined) {
  if (!customerId) return;
  const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId)).limit(1);
  if (!c) throw new UserError("That customer no longer exists");
}
function parseLead(form: FormData) {
  const d = LeadInput.parse(Object.fromEntries(form));
  requireContact(d);
  return d;
}
/** Editing: the form always sends Introduction or Enquiry and Lead of, but a save without them keeps what the lead had (older leads have none). */
function parseLeadEdit(form: FormData) {
  const d = LeadInput.extend({
    leadType: LeadInput.shape.leadType.optional(),
    leadOfId: z.preprocess((v) => (v === "" || v == null ? undefined : v), zId.optional()),
  }).parse(Object.fromEntries(form));
  requireContact(d);
  return d;
}
async function loadLead(db: DB, id: number) {
  const [l] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
  if (!l) throw new UserError("Lead not found");
  if (!(await leadInScope(l))) throw new UserError(NOT_YOUR_LEAD); // v5: sales works only its own leads
  return l;
}
/** v5 lost verification: a fresh loss waits for the coordinator; reopening clears the old decision. */
const LOST_PENDING = { lostVerificationStatus: "pending", lostVerifiedBy: null, lostVerifiedAt: null, lostVerificationNote: null };
const LOST_CLEARED = { lostVerificationStatus: null, lostVerifiedBy: null, lostVerifiedAt: null, lostVerificationNote: null };
function revalidateLead(id?: number) {
  revalidatePath("/leads");
  if (id) revalidatePath(`/leads/${id}`);
}

/** Capture a new enquiry. Number via nextNumber("lead") → LBE/LD/2026-27/0001. */
export async function createLead(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  let target = "/leads";
  try {
    const d = parseLead(form);
    await assertOwner(db, d.ownerId);
    await assertLeadOf(db, d.leadOfId);
    await assertCustomer(db, d.customerId);
    const created = await db.transaction(async (tx) => {
      const number = await nextNumber(tx as unknown as DB, "lead");
      const [row] = await tx.insert(leads).values({ ...leadValues(d), number, status: "new", createdBy: user.id }).returning({ id: leads.id });
      return { id: row.id, number };
    });
    await audit(db, user.id, "create", "lead", created.id, { number: created.number, leadType: d.leadType, leadOfId: d.leadOfId ?? null, source: d.source, customerId: d.customerId ?? null });
    target = flashUrl(`/leads/${created.id}`, "ok", `Lead ${created.number} saved`);
  } catch (e) {
    target = flashUrl("/leads/new", "err", errMsg(e));
  }
  revalidateLead();
  redirect(target);
}

/** Edit the lead's contact and enquiry details. Status is changed with its own actions. */
export async function updateLead(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/leads/${id}`;
  try {
    const before = await loadLead(db, id);
    const d = parseLeadEdit(form);
    await assertOwner(db, d.ownerId);
    await assertLeadOf(db, d.leadOfId);
    await assertCustomer(db, d.customerId);
    const v = { ...leadValues({ ...d, leadType: d.leadType ?? "enquiry" }), leadType: d.leadType ?? before.leadType, leadOfId: d.leadOfId ?? before.leadOfId };
    // keep an existing customer link when the form leaves it empty (it is set by "Create customer" or a quotation)
    const next = { ...v, customerId: v.customerId ?? before.customerId };
    await db.update(leads).set(next).where(eq(leads.id, id));
    await audit(db, user.id, "update", "lead", id, { fields: Object.keys(v) }, diffFields(before, next, Object.keys(next) as (keyof typeof next)[]));
    target = flashUrl(`/leads/${id}`, "ok", "Lead updated");
  } catch (e) {
    target = flashUrl(`/leads/${id}/edit`, "err", errMsg(e));
  }
  revalidateLead(id);
  redirect(target);
}

const ActivityInput = z.object({
  leadId: zId,
  mode: z.enum(LEAD_ACTIVITY_MODES, { message: "Choose how you contacted them" }),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date"),
  outcome: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(LEAD_OUTCOMES).optional()),
  notes: zOptText(2000),
  nextDate: zOptDate,
});

/** Log a call, visit, WhatsApp, email, meeting or note. Sets the next follow-up date; a new lead becomes contacted. */
export async function logLeadActivity(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  const id = Number(form.get("leadId")) || 0;
  let target = `/leads/${id}`;
  try {
    const d = ActivityInput.parse({ ...Object.fromEntries(form), date: form.get("date") || todayIST() });
    if (d.date > todayIST()) throw new UserError("The activity date cannot be in the future");
    if (d.nextDate && d.nextDate < d.date) throw new UserError("The next follow-up must be on or after the activity date");
    const notes = composeActivityNote(d.outcome, d.notes);
    if (!notes) throw new UserError("Add what happened, or pick an outcome");
    const lead = await loadLead(db, d.leadId);
    const status = leadStatusAfterActivity(lead.status, d.mode);
    const open = isOpenLead(lead.status);
    await db.transaction(async (tx) => {
      await tx.insert(leadActivities).values({ leadId: lead.id, date: d.date, mode: d.mode, notes, nextDate: d.nextDate ?? null, userId: user.id });
      await tx.update(leads).set({ status, ...(open ? { nextFollowUpDate: d.nextDate ?? null } : {}) }).where(eq(leads.id, lead.id));
    });
    await audit(db, user.id, "create", "lead_activity", lead.id, { mode: d.mode, outcome: d.outcome ?? null, nextDate: d.nextDate ?? null });
    target = flashUrl(`/leads/${id}`, "ok", `Activity logged${d.nextDate && open ? `. Next follow-up ${d.nextDate}` : ""}`);
  } catch (e) {
    target = flashUrl(`/leads/${id}`, "err", errMsg(e));
  }
  revalidateLead(id);
  redirect(target);
}

const MANUAL_STATUSES = ["new", "contacted", "quoted", "negotiation", "won"] as const;

/** Quick status change. Won closes the lead; lost has its own action because it needs a reason. */
export async function changeLeadStatus(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/leads/${id}`;
  try {
    const status = z.enum(MANUAL_STATUSES, { message: "Choose a status" }).parse(form.get("status"));
    const lead = await loadLead(db, id);
    if (lead.status === status) throw new UserError(`The lead is already ${leadStatusLabel(status).toLowerCase()}`);
    const closing = status === "won";
    await db.transaction(async (tx) => {
      await tx.update(leads).set({
        status, closedAt: closing ? new Date() : null, lostReason: null, lostCategory: null, ...LOST_CLEARED,
        ...(closing ? { nextFollowUpDate: null } : {}),
      }).where(eq(leads.id, id));
      await tx.insert(leadActivities).values({ leadId: id, date: todayIST(), mode: "status", userId: user.id, notes: `${leadStatusLabel(lead.status)} to ${leadStatusLabel(status)}` });
    });
    await audit(db, user.id, "update", "lead", id, { status: [lead.status, status] });
    target = flashUrl(`/leads/${id}`, "ok", `Lead moved to ${leadStatusLabel(status).toLowerCase()}`);
  } catch (e) {
    target = flashUrl(`/leads/${id}`, "err", errMsg(e));
  }
  revalidateLead(id);
  redirect(target);
}

/** Mark lost with a reason (price, chose another vendor, no budget, ...). */
export async function markLeadLost(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/leads/${id}`;
  try {
    const category = z.enum(LOST_CATEGORIES, { message: "Choose why the lead was lost" }).parse(form.get("category") || undefined);
    const note = z.string().trim().max(1000).parse(form.get("reason") ?? "");
    if (category === "other" && note.length < 3) throw new UserError("Please describe the reason (Other needs a note)");
    const reason = note || LOST_CATEGORY_LABEL[category];
    const lead = await loadLead(db, id);
    if (lead.status === "lost") throw new UserError("The lead is already lost");
    await db.transaction(async (tx) => {
      await tx.update(leads).set({ status: "lost", lostCategory: category, lostReason: reason, closedAt: new Date(), nextFollowUpDate: null, ...LOST_PENDING }).where(eq(leads.id, id));
      await tx.insert(leadActivities).values({ leadId: id, date: todayIST(), mode: "status", userId: user.id, notes: `Lost: ${reason}` });
    });
    await audit(db, user.id, "update", "lead", id, { status: [lead.status, "lost"], category, reason });
    target = flashUrl(`/leads/${id}`, "ok", "Lead marked lost");
  } catch (e) {
    target = flashUrl(`/leads/${id}`, "err", errMsg(e));
  }
  revalidateLead(id);
  redirect(target);
}

/** Reopen a lost or won lead as contacted, with a follow-up tomorrow. */
export async function reopenLead(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/leads/${id}`;
  try {
    const lead = await loadLead(db, id);
    if (isOpenLead(lead.status)) throw new UserError("The lead is already open");
    const next = todayIST(1);
    await db.transaction(async (tx) => {
      await tx.update(leads).set({ status: "contacted", closedAt: null, nextFollowUpDate: next, ...LOST_CLEARED }).where(eq(leads.id, id));
      await tx.insert(leadActivities).values({ leadId: id, date: todayIST(), mode: "status", userId: user.id, notes: `Reopened (was ${leadStatusLabel(lead.status).toLowerCase()})` });
    });
    await audit(db, user.id, "update", "lead", id, { status: [lead.status, "contacted"], reopened: true });
    target = flashUrl(`/leads/${id}`, "ok", "Lead reopened. Follow-up set for tomorrow");
  } catch (e) {
    target = flashUrl(`/leads/${id}`, "err", errMsg(e));
  }
  revalidateLead(id);
  redirect(target);
}

/** Make sure the lead has a customer: create one from the lead's details when it has none. Returns the customer id. */
async function ensureCustomer(db: DB, user: SessionUser, lead: typeof leads.$inferSelect): Promise<{ id: number; created: boolean }> {
  if (lead.customerId) {
    const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, lead.customerId)).limit(1);
    if (c) return { id: c.id, created: false };
  }
  if (!canWrite(user, "customers")) throw new UserError("You cannot create customers. Ask the office to add this customer");
  const [c] = await db.insert(customers).values({
    name: (lead.company || lead.name).slice(0, 200),
    contactPerson: lead.company ? lead.name.slice(0, 120) : null,
    phone: lead.phone, email: lead.email, city: lead.city, type: "customer",
    creditLimit: (await getCustomerDefaults(db)).creditLimit, // owner's default for new customers
    notes: `Created from lead ${lead.number}${lead.source ? ` (${lead.source.replace(/_/g, " ")})` : ""}`,
  }).returning({ id: customers.id });
  await db.update(leads).set({ customerId: c.id }).where(eq(leads.id, lead.id));
  await audit(db, user.id, "create", "customer", c.id, { name: lead.company || lead.name, via: "lead", leadId: lead.id });
  revalidatePath("/customers");
  return { id: c.id, created: true };
}

/** One click: create the customer from the lead (prefilled with its name, phone, email and city). */
export async function createCustomerFromLead(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/leads/${id}`;
  try {
    const lead = await loadLead(db, id);
    const c = await ensureCustomer(db, user, lead);
    target = flashUrl(`/leads/${id}`, "ok", c.created ? "Customer created from this lead" : "This lead already has a customer");
  } catch (e) {
    target = flashUrl(`/leads/${id}`, "err", errMsg(e));
  }
  revalidateLead(id);
  redirect(target);
}

/** Link the lead to an existing customer (offered when the phone or email matches). */
export async function linkLeadCustomer(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/leads/${id}`;
  try {
    const customerId = zId.parse(form.get("customerId"));
    await assertCustomer(db, customerId);
    await loadLead(db, id);
    await db.update(leads).set({ customerId }).where(eq(leads.id, id));
    await audit(db, user.id, "update", "lead", id, { customerId });
    target = flashUrl(`/leads/${id}`, "ok", "Lead linked to the customer");
  } catch (e) {
    target = flashUrl(`/leads/${id}`, "err", errMsg(e));
  }
  revalidateLead(id);
  redirect(target);
}

/**
 * "Create quotation": make sure the customer exists, then open step 1 of a new quotation with the customer
 * preselected and the lead id passed along, so the saved quotation links back to this lead.
 */
export async function quoteFromLead(form: FormData) {
  const user = await requireWrite("leads");
  const db = await getDb();
  const id = Number(form.get("id")) || 0;
  let target = `/leads/${id}`;
  try {
    if (!canWrite(user, "quotations")) throw new UserError("You cannot create quotations");
    const lead = await loadLead(db, id);
    if (lead.quotationId) throw new UserError("This lead already has a quotation. Open it from the journey card");
    const c = await ensureCustomer(db, user, lead);
    const qs = new URLSearchParams({ customerId: String(c.id), leadId: String(lead.id) });
    const project = (lead.requirement ?? "").split(/\r?\n/)[0].trim().slice(0, 120);
    if (project) qs.set("projectName", project);
    if (lead.city) qs.set("site", lead.city);
    target = `/quotations/new?${qs.toString()}`;
  } catch (e) {
    target = flashUrl(`/leads/${id}`, "err", errMsg(e));
  }
  revalidateLead(id);
  redirect(target);
}
