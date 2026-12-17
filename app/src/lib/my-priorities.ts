import "server-only";
import { and, asc, eq, inArray, lte, not, notInArray, or, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { CHANGES_REQUESTED_VALUES, parseApprovalStatus } from "@/lib/pricing";
import { alerts, customers, expenses, leads, purchaseInvoices, quotations, salesInvoices, serviceCalls, siteSurveys, siteVisits, vendors } from "@/db/schema";
import type { Role } from "@/lib/constants";
import type { AccessOverrides } from "@/lib/rbac";
import { canApproveExpenses, canOpen, canRead, canReadArea, canReadTechBoq, canSeeSellingValues } from "@/lib/rbac";
import { EDITABLE_QUOTE_STATUSES } from "@/lib/quotations";
import { leadScope, quoteScope } from "@/lib/record-scope";
import { alertScope } from "@/lib/agents/scope";
import { SEVERITY_ORDER } from "@/lib/agents/queries";
import { toISTDate } from "@/lib/agents/rules";
import { money0, moneyShort } from "@/lib/format";
import { slotLabel } from "@/lib/site-visits";
import { TEAM_TASK_AGENT, sortPriorities, type PriorityItem } from "./team-task-rules";
import { listTasks } from "./team-tasks";

/**
 * Home, first thing after sign-in (17 Dec): this person's own priorities, overdue first, then today, then tasks and
 * items with no date, then what is coming up. Every source checks the person's access; Sales see only their own
 * leads and quotations; nothing here shows a buying cost, and the site engineer sees no selling values either.
 * Maintainer: Sirah Digital.
 */

export type Priority = PriorityItem & {
  kind: string;
  title: string;
  sub?: string | null;
  href: string;
  /** set on team tasks: the alert id, so Home can offer Done */
  taskId?: number;
};

type Who = { id: number; role: Role; access?: AccessOverrides | null };
const OPEN_LEADS = ["new", "contacted", "quoted", "negotiation"];
const n = (v: unknown) => Number(v ?? 0) || 0;

export async function myPriorities(db: DB, user: Who, today: string, limit = 15): Promise<{ items: Priority[]; total: number }> {
  const role = user.role;
  const money = canSeeSellingValues(role);
  const none = Promise.resolve([] as never[]);
  const ownLead = role === "sales" ? leadScope(user) : eq(leads.ownerId, user.id);
  const ownQuote = role === "sales" ? quoteScope(user) : or(eq(quotations.preparedBy, user.id), eq(quotations.salespersonId, user.id)); // v9: or picked as its salesperson
  const isEngineer = role === "engineer";
  const isAccounts = role === "accounts" && canRead(user, "billing");
  const hidden = [TEAM_TASK_AGENT, ...(isEngineer ? ["site_visit"] : [])];

  const [tasks, leadRows, quoteRows, decided, visits, calls, boqs, surveys, invDue, billsDue, exp, alertRows] = await Promise.all([
    listTasks(db, { assigneeId: user.id, status: "open", limit: 50 }),
    canRead(user, "leads")
      ? db.select({ id: leads.id, number: leads.number, name: leads.name, company: leads.company, due: leads.nextFollowUpDate })
        .from(leads).where(and(ownLead, inArray(leads.status, OPEN_LEADS), lte(leads.nextFollowUpDate, today)))
        .orderBy(asc(leads.nextFollowUpDate)).limit(10)
      : none,
    canReadArea(user, "quotations", "quotations")
      ? db.select({ id: quotations.id, number: quotations.number, customer: customers.name, due: quotations.nextFollowUpDate, value: quotations.grandTotal })
        .from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId))
        .where(and(ownQuote, inArray(quotations.status, ["draft", "sent", "negotiation"]), lte(quotations.nextFollowUpDate, today)))
        .orderBy(asc(quotations.nextFollowUpDate)).limit(10)
      : none,
    canReadArea(user, "quotations", "quotations")
      ? db.select({ id: quotations.id, number: quotations.number, customer: customers.name, approval: quotations.approvalStatus, note: quotations.approvalNote, decidedAt: quotations.approvedAt })
        .from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId))
        .where(or(
          and(eq(quotations.preparedBy, user.id), eq(quotations.status, "draft"), eq(quotations.approvalStatus, "approved")),
          // owner meeting 17 Dec: the owner asked for changes; whoever asked for approval or prepared it updates it
          and(or(eq(quotations.preparedBy, user.id), eq(quotations.approvalRequestedBy, user.id)), inArray(quotations.status, [...EDITABLE_QUOTE_STATUSES]),
            inArray(quotations.approvalStatus, [...CHANGES_REQUESTED_VALUES])),
        ))
        .limit(10)
      : none,
    isEngineer && canReadArea(user, "surveys", "visits")
      ? db.select({ id: siteVisits.id, siteName: siteVisits.siteName, address: siteVisits.address, due: siteVisits.visitDate, slot: siteVisits.timeSlot })
        .from(siteVisits).where(and(eq(siteVisits.engineerId, user.id), eq(siteVisits.status, "scheduled"), lte(siteVisits.visitDate, today)))
        .orderBy(asc(siteVisits.visitDate)).limit(10)
      : none,
    canReadArea(user, "amc", "serviceCalls")
      ? db.select({ id: serviceCalls.id, number: serviceCalls.number, customer: customers.name, description: serviceCalls.description, dueBy: serviceCalls.dueBy, priority: serviceCalls.priority })
        .from(serviceCalls).innerJoin(customers, eq(customers.id, serviceCalls.customerId))
        .where(and(eq(serviceCalls.engineerId, user.id), inArray(serviceCalls.status, ["open", "assigned", "in_progress"])))
        .orderBy(sql`${serviceCalls.dueBy} asc nulls last`).limit(10)
      : none,
    isEngineer && canReadTechBoq(user)
      ? db.select({ id: quotations.id, number: quotations.number, customer: customers.name, status: quotations.techBoqStatus })
        .from(quotations).leftJoin(customers, eq(customers.id, quotations.customerId))
        .where(and(inArray(quotations.status, [...EDITABLE_QUOTE_STATUSES]), inArray(quotations.techBoqStatus, ["pending", "rejected"])))
        .orderBy(asc(quotations.id)).limit(5)
      : none,
    role === "admin" && canReadArea(user, "surveys", "surveys")
      ? db.select({ id: siteSurveys.id, number: siteSurveys.number, projectName: siteSurveys.projectName }).from(siteSurveys)
        .where(eq(siteSurveys.status, "recommended")).orderBy(asc(siteSurveys.id)).limit(5)
      : none,
    isAccounts
      ? db.select({ id: salesInvoices.id, number: salesInvoices.number, customer: customers.name, due: salesInvoices.dueDate, balance: sql<number>`${salesInvoices.total} - ${salesInvoices.paidAmount}`.mapWith(Number) })
        .from(salesInvoices).innerJoin(customers, eq(customers.id, salesInvoices.customerId))
        .where(and(inArray(salesInvoices.status, ["issued", "partially_paid"]), lte(salesInvoices.dueDate, today), sql`${salesInvoices.total} - ${salesInvoices.paidAmount} > 0.5`))
        .orderBy(asc(salesInvoices.dueDate)).limit(8)
      : none,
    isAccounts
      ? db.select({ id: purchaseInvoices.id, invoiceNo: purchaseInvoices.invoiceNo, vendor: vendors.name,
        due: sql<string>`coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate} + ${vendors.paymentTermsDays})::text`,
        balance: sql<number>`${purchaseInvoices.total} - ${purchaseInvoices.paidAmount}`.mapWith(Number) })
        .from(purchaseInvoices).innerJoin(vendors, eq(vendors.id, purchaseInvoices.vendorId))
        .where(and(eq(purchaseInvoices.status, "posted"), sql`${purchaseInvoices.total} - ${purchaseInvoices.paidAmount} > 0.5`,
          sql`coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate} + ${vendors.paymentTermsDays}) <= ${today}::date`))
        .orderBy(sql`coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate} + ${vendors.paymentTermsDays}) asc`).limit(8)
      : none,
    canApproveExpenses(role) && canRead(user, "expenses")
      ? db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${expenses.amount}),0)`.mapWith(Number) }).from(expenses).where(eq(expenses.status, "pending"))
      : none,
    canRead(user, "agents")
      ? db.select().from(alerts)
        .where(and(eq(alerts.status, "open"), alertScope(user), notInArray(alerts.agent, hidden),
          not(sql`${alerts.dedupeKey} like 'changes:quote:%'`), // shown as the quotation itself, at the top
          role === "admin" ? or(eq(alerts.assignedRole, "admin"), eq(alerts.assignedUserId, user.id)) : undefined))
        .orderBy(SEVERITY_ORDER, sql`${alerts.dueDate} asc nulls last`).limit(8)
      : none,
  ]);

  const items: Priority[] = [
    ...tasks.map((t) => ({
      key: `task:${t.id}`, kind: "Task", task: true, taskId: t.id, title: t.title, href: "/tasks", due: t.dueDate, severity: "warning",
      createdAt: t.createdAt ? new Date(t.createdAt).getTime() : 0, sub: t.giver ? `From ${t.giver}` : null,
    })),
    ...leadRows.map((l) => ({ key: `lead:${l.id}`, kind: "Lead follow-up", title: `Call ${l.name}${l.company ? `, ${l.company}` : ""}`, sub: l.number, href: `/leads/${l.id}`, due: l.due, severity: "warning" })),
    ...quoteRows.map((q) => ({ key: `qfu:${q.id}`, kind: "Quote follow-up", title: `Follow up ${q.number} with ${q.customer}`, sub: money ? moneyShort(n(q.value)) : null, href: `/quotations/${q.id}`, due: q.due, severity: "warning" })),
    ...decided.map((q) => {
      const changes = parseApprovalStatus(q.approval) === "changes_requested";
      return {
        key: `qdec:${q.id}`, kind: changes ? "Changes requested" : "Quotation", href: `/quotations/${q.id}`,
        // top priority: dated the day the owner asked (overdue from the next day) and first inside its group
        due: changes ? (q.decidedAt ? toISTDate(q.decidedAt) : today) : null, task: changes, severity: changes ? "critical" : "info",
        title: changes ? `Update ${q.number} for ${q.customer} and send it back for approval` : `${q.number} for ${q.customer} is approved. Send it`,
        sub: q.note ? `Owner's note: ${q.note.slice(0, 160)}` : null,
      };
    }),
    ...visits.map((v) => ({ key: `visit:${v.id}`, kind: "Site visit", title: v.siteName, sub: [v.address, v.slot !== "any" ? slotLabel(v.slot) : null].filter(Boolean).join(" · ") || null, href: "/site-visits", due: v.due, severity: "warning" })),
    ...calls.map((c) => ({ key: `call:${c.id}`, kind: "Service call", title: `${c.number} · ${c.customer}`, sub: c.description.slice(0, 120), href: `/service-calls/${c.id}`, due: toISTDate(c.dueBy), severity: c.priority === "critical" || c.priority === "high" ? "critical" : "warning" })),
    ...boqs.map((b) => ({ key: `boq:${b.id}`, kind: "Technical BOQ", title: `${b.number} · ${b.customer ?? "-"}`, sub: b.status === "rejected" ? "Sent back, fix it" : "Confirm the specifications", href: `/tech-boq/${b.id}`, due: null, severity: b.status === "rejected" ? "warning" : "info" })),
    ...surveys.map((sv) => ({ key: `survey:${sv.id}`, kind: "Survey to approve", title: `${sv.number} · ${sv.projectName}`, href: `/site-surveys/${sv.id}`, due: null, severity: "warning" })),
    ...invDue.map((i) => ({ key: `inv:${i.id}`, kind: "To collect", title: `${i.number} · ${i.customer}`, sub: `${money0(n(i.balance))} due`, href: `/billing/invoices/${i.id}`, due: i.due, severity: i.due < today ? "critical" : "warning" })),
    ...billsDue.map((b) => ({ key: `bill:${b.id}`, kind: "To pay", title: `${b.invoiceNo} · ${b.vendor}`, sub: `${money0(n(b.balance))} due`, href: `/purchases/${b.id}`, due: b.due, severity: "warning" })),
    ...exp.filter((e) => n(e.c) > 0).map((e) => ({ key: "expenses", kind: "Approval", title: `${n(e.c)} expense voucher${n(e.c) === 1 ? "" : "s"} waiting for approval`, sub: `${money0(n(e.v))} in all`, href: "/expenses?status=pending", due: null, severity: "warning" })),
    ...alertRows.map((a) => ({ key: `alert:${a.id}`, kind: "Alert", title: a.title, href: a.link ?? "/alerts", due: a.dueDate, severity: a.severity, createdAt: a.createdAt ? new Date(a.createdAt).getTime() : 0 })),
  ];
  // v8: never list something whose page (module or area) this person cannot open
  const sorted = sortPriorities(items.filter((i) => canOpen(user, i.href)), today);
  return { items: sorted.slice(0, limit), total: sorted.length };
}
