/**
 * Leads: database helpers (status sync with quotations, linking, customer matching).
 * Pure rules and labels live in ./leads-rules (safe for tests and client components).
 * Maintainer: Sirah Digital.
 */
import "server-only";
import { and, desc, eq, inArray, isNotNull, ne, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, leadActivities, leads, projects, quotations, salesInvoices, salesOrders } from "@/db/schema";
import { audit } from "@/lib/audit";
import { todayIST } from "@/lib/format";
import { leadStatusAfterQuoteCreated, leadStatusFromQuote, leadStatusLabel, OPEN_LEAD_STATUSES, phoneKey } from "./leads-rules";

export * from "./leads-rules";

/** SQL: last 10 digits of a phone column, to compare numbers typed in different formats. */
const phoneDigits = (col: typeof leads.phone | typeof customers.phone) => sql<string>`right(regexp_replace(coalesce(${col}, ''), '[^0-9]', '', 'g'), 10)`;

/**
 * Bring leads in line with their linked quotation: sent → quoted, negotiation → negotiation,
 * won → won (fills projectId from the quotation's project and closedAt), lost → lost (copies the reason).
 * Pass `leadId` to sync just one lead (the lead page does this on load). Returns how many leads changed.
 */
export async function syncLeadStatuses(db: DB, opts: { leadId?: number } = {}): Promise<number> {
  const conds: SQL[] = [isNotNull(leads.quotationId)];
  if (opts.leadId) conds.push(eq(leads.id, opts.leadId));
  const rows = await db
    .select({
      id: leads.id, status: leads.status, projectId: leads.projectId, closedAt: leads.closedAt, lostReason: leads.lostReason,
      quotationId: leads.quotationId, qStatus: quotations.status, qNumber: quotations.number, qLostReason: quotations.lostReason, qClosedAt: quotations.closedAt,
    })
    .from(leads)
    .innerJoin(quotations, eq(quotations.id, leads.quotationId))
    .where(and(...conds));
  if (!rows.length) return 0;

  // projects created when a quotation was won (newest first, so the latest project wins)
  const wonIds = rows.filter((r) => r.qStatus === "won").map((r) => r.quotationId as number);
  const projectByQuote = new Map<number, number>();
  if (wonIds.length) {
    const prs = await db.select({ id: projects.id, quotationId: projects.quotationId }).from(projects)
      .where(inArray(projects.quotationId, wonIds)).orderBy(desc(projects.id));
    for (const p of prs) if (p.quotationId != null && !projectByQuote.has(p.quotationId)) projectByQuote.set(p.quotationId, p.id);
  }

  let changed = 0;
  const today = todayIST();
  for (const r of rows) {
    const next = leadStatusFromQuote(r.qStatus, r.status);
    const projectId = r.qStatus === "won" ? projectByQuote.get(r.quotationId as number) ?? null : null;
    const patch: Partial<typeof leads.$inferInsert> = {};
    if (next) {
      patch.status = next;
      if (next === "won" || next === "lost") { patch.closedAt = r.qClosedAt ?? new Date(); patch.nextFollowUpDate = null; }
      if (next === "lost" && !r.lostReason && r.qLostReason) patch.lostReason = r.qLostReason;
    }
    if (projectId && projectId !== r.projectId && (next === "won" || r.status === "won")) patch.projectId = projectId;
    if (!Object.keys(patch).length) continue;
    // Conditional update: only if nobody changed the status in between (safe when the agent and a page run together).
    const upd = await db.update(leads).set(patch).where(and(eq(leads.id, r.id), eq(leads.status, r.status))).returning({ id: leads.id });
    if (!upd.length) continue;
    changed++;
    if (next) {
      await db.insert(leadActivities).values({
        leadId: r.id, date: today, mode: "status",
        notes: `${leadStatusLabel(next)}: quotation ${r.qNumber} is ${r.qStatus === "negotiation" ? "under negotiation" : r.qStatus}`,
      });
      await audit(db, null, "update", "lead", r.id, { status: [r.status, next], by: "lead sync", quotationId: r.quotationId });
    }
  }
  return changed;
}

/**
 * Link a quotation created from a lead. Sets quotationId (and customerId when empty), moves a new or contacted
 * lead to quoted, and adds a timeline entry. Never throws: a broken link must not fail the quotation save.
 */
export async function linkQuotationToLead(db: DB, leadId: number, quotationId: number, userId: number): Promise<boolean> {
  try {
    const [l] = await db.select({ id: leads.id, status: leads.status, customerId: leads.customerId }).from(leads).where(eq(leads.id, leadId)).limit(1);
    const [q] = await db.select({ id: quotations.id, number: quotations.number, customerId: quotations.customerId }).from(quotations).where(eq(quotations.id, quotationId)).limit(1);
    if (!l || !q) return false;
    const status = leadStatusAfterQuoteCreated(l.status);
    await db.update(leads).set({ quotationId: q.id, customerId: l.customerId ?? q.customerId, status }).where(eq(leads.id, l.id));
    await db.insert(leadActivities).values({ leadId: l.id, date: todayIST(), mode: "status", userId, notes: `Quotation ${q.number} created${status !== l.status ? `. ${leadStatusLabel(status)}` : ""}` });
    await audit(db, userId, "update", "lead", l.id, { quotationId: q.id, status: [l.status, status] });
    return true;
  } catch (e) {
    console.error("[leads] could not link quotation to lead", e);
    return false;
  }
}

/** Open leads with the same phone (last 10 digits), excluding `exceptId`. */
export async function openLeadsWithPhone(db: DB, phone: string | null | undefined, exceptId?: number) {
  const key = phoneKey(phone);
  if (!key) return [];
  const conds: SQL[] = [inArray(leads.status, [...OPEN_LEAD_STATUSES]), sql`${phoneDigits(leads.phone)} = ${key}`];
  if (exceptId) conds.push(ne(leads.id, exceptId));
  return db.select({ id: leads.id, number: leads.number, name: leads.name, status: leads.status }).from(leads).where(and(...conds)).limit(5);
}

/** Money still owed on the lead's order or project: issued invoices minus what is paid. */
export async function leadOutstanding(db: DB, quotationId: number | null, projectId: number | null) {
  if (!quotationId && !projectId) return { invoiced: 0, outstanding: 0, invoices: 0 };
  const orderIds = quotationId
    ? (await db.select({ id: salesOrders.id }).from(salesOrders).where(eq(salesOrders.quotationId, quotationId))).map((o) => o.id)
    : [];
  const scope: SQL[] = [];
  if (projectId) scope.push(eq(salesInvoices.projectId, projectId));
  if (orderIds.length) scope.push(inArray(salesInvoices.orderId, orderIds));
  if (!scope.length) return { invoiced: 0, outstanding: 0, invoices: 0 };
  const [r] = await db
    .select({
      invoiced: sql<number>`coalesce(sum(${salesInvoices.total}),0)`.mapWith(Number),
      outstanding: sql<number>`coalesce(sum(greatest(${salesInvoices.total} - ${salesInvoices.paidAmount}, 0)),0)`.mapWith(Number),
      invoices: sql<number>`count(*)`.mapWith(Number),
    })
    .from(salesInvoices)
    .where(and(inArray(salesInvoices.status, ["issued", "partially_paid", "paid"]), sql`(${sql.join(scope, sql` or `)})`));
  return { invoiced: Number(r?.invoiced ?? 0), outstanding: Number(r?.outstanding ?? 0), invoices: Number(r?.invoices ?? 0) };
}
