/**
 * Extinguisher refill tracker helpers (business rule 8). Maintainer: Sirah Digital.
 * Customer reminder emails are sent by the Refill & HPT Reminder Agent (src/lib/agents/operations.ts) on the days set by the admin.
 */
import "server-only";
import { and, asc, desc, eq, inArray, lte, ne, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, emailOutbox, extinguisherAssets, refillReminders, refillServices, salesInvoices } from "@/db/schema";
import { addDays, addMonths, daysBetween, todayIST } from "./format";

export const REFILL_INTERVALS = [12, 36] as const;
export const REFILL_KINDS = { refill: "Refill", service: "Service / inspection", hpt: "Hydraulic pressure test", replacement: "Replacement" } as const;
export type RefillKind = keyof typeof REFILL_KINDS;
/** Default HPT cycle when a pressure test is recorded without an explicit next date. */
export const HPT_INTERVAL_MONTHS = 60;

/** Rule 8: next due = date + interval months. */
export function computeNextDue(fromDate: string, intervalMonths: number) {
  return addMonths(fromDate, intervalMonths);
}

/** History labels: the kinds staff record by hand, plus "supply" written when an invoice sells a new extinguisher. */
export const SERVICE_KIND_LABELS: Record<string, string> = { ...REFILL_KINDS, supply: "New extinguisher supplied" };

/**
 * What recording a service does to one unit (rule 8), shared by "Record refill" and invoices:
 * refill and replacement set lastRefillDate = date and nextDueDate = date + interval (replacement also resets the
 * install date and brings a retired unit back); an HPT sets the next pressure test (given date or date + 5 years).
 */
export function refillPatch(a: { refillIntervalMonths: number; status: string }, kind: RefillKind, date: string, hptDueDate?: string | null) {
  const patch: { lastRefillDate?: string; nextDueDate?: string; installDate?: string; hptDueDate?: string; status?: string } = {};
  if (kind === "refill" || kind === "replacement") {
    patch.lastRefillDate = date;
    patch.nextDueDate = computeNextDue(date, a.refillIntervalMonths);
    if (kind === "replacement") patch.installDate = date;
  }
  if (kind === "hpt" || hptDueDate) patch.hptDueDate = hptDueDate ?? addMonths(date, HPT_INTERVAL_MONTHS);
  if (a.status === "retired" && kind === "replacement") patch.status = "active";
  return patch;
}

export type RefillBucket = "overdue" | "due10" | "due30" | "later";
export const BUCKET_LABELS: Record<RefillBucket, string> = {
  overdue: "Overdue", due10: "Due in 10 days", due30: "Due in 30 days", later: "Later",
};

export function refillBucket(nextDueDate: string, today = todayIST()): RefillBucket {
  const d = daysBetween(today, nextDueDate);
  if (d < 0) return "overdue";
  if (d <= 10) return "due10";
  if (d <= 30) return "due30";
  return "later";
}

export type RefillDueRow = {
  id: number;
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  location: string | null;
  extType: string;
  make: string | null;
  serialNo: string | null;
  qty: number;
  lastRefillDate: string | null;
  refillIntervalMonths: number;
  nextDueDate: string;
  hptDueDate: string | null;
  /** negative = overdue by that many days */
  daysLeft: number;
};

/**
 * Active assets whose refill is due on/before today + `withinDays` (overdue ones included),
 * soonest first. Used by the dashboard and the Refill-Due automation agent (10-day rule).
 */
export async function refillsDue(db: DB, withinDays: number): Promise<RefillDueRow[]> {
  const today = todayIST();
  const until = addDays(today, Math.max(0, Math.floor(withinDays)));
  const rows = await db
    .select({
      id: extinguisherAssets.id,
      customerId: extinguisherAssets.customerId,
      customerName: customers.name,
      customerPhone: customers.phone,
      location: extinguisherAssets.location,
      extType: extinguisherAssets.extType,
      make: extinguisherAssets.make,
      serialNo: extinguisherAssets.serialNo,
      qty: extinguisherAssets.qty,
      lastRefillDate: extinguisherAssets.lastRefillDate,
      refillIntervalMonths: extinguisherAssets.refillIntervalMonths,
      nextDueDate: extinguisherAssets.nextDueDate,
      hptDueDate: extinguisherAssets.hptDueDate,
    })
    .from(extinguisherAssets)
    .innerJoin(customers, eq(customers.id, extinguisherAssets.customerId))
    .where(and(eq(extinguisherAssets.status, "active"), lte(extinguisherAssets.nextDueDate, until)))
    .orderBy(asc(extinguisherAssets.nextDueDate), asc(customers.name));
  return rows.map((r) => ({ ...r, qty: Number(r.qty), daysLeft: daysBetween(today, r.nextDueDate) }));
}

/** Internal WhatsApp/phone reminder text (client-safe implementation lives with the refills module). */
export { reminderText } from "@/app/(app)/refills/_lib/reminder";

export type ReminderHistoryRow = {
  id: number;
  customerId: number;
  customerName: string;
  kind: "refill" | "hpt";
  dueDate: string;
  stage: number;
  units: number;
  sentAt: Date;
  emailTo: string | null;
  /** queued | sent | failed | logged, or null when no email was sent */
  emailStatus: string | null;
};

/** Customer reminder emails recorded by the Refill & HPT Reminder Agent, newest first. */
export async function reminderHistory(
  db: DB,
  opts: { customerId?: number; kind?: "refill" | "hpt"; limit?: number; offset?: number } = {},
): Promise<{ rows: ReminderHistoryRow[]; total: number }> {
  const conds: SQL[] = [];
  if (opts.customerId) conds.push(eq(refillReminders.customerId, opts.customerId));
  if (opts.kind) conds.push(eq(refillReminders.kind, opts.kind));
  const where = conds.length ? and(...conds) : undefined;
  const [rows, [cnt]] = await Promise.all([
    db
      .select({
        id: refillReminders.id, customerId: refillReminders.customerId, customerName: customers.name, kind: refillReminders.kind,
        dueDate: refillReminders.dueDate, stage: refillReminders.stage, units: refillReminders.units, sentAt: refillReminders.createdAt,
        emailTo: emailOutbox.to, emailStatus: emailOutbox.status,
      })
      .from(refillReminders)
      .innerJoin(customers, eq(customers.id, refillReminders.customerId))
      .leftJoin(emailOutbox, eq(emailOutbox.id, refillReminders.emailOutboxId))
      .where(where)
      .orderBy(desc(refillReminders.createdAt), desc(refillReminders.id))
      .limit(opts.limit ?? 50)
      .offset(opts.offset ?? 0),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(refillReminders).where(where),
  ]);
  return {
    rows: rows.map((r) => ({ ...r, kind: r.kind === "hpt" ? "hpt" : "refill", units: Number(r.units) })),
    total: cnt?.n ?? 0,
  };
}

export type AssetInvoice = { invoiceId: number; number: string; date: string };

/**
 * The latest invoice (not cancelled) each unit was refilled or supplied on, from refill_services.salesInvoiceId.
 * Used by the refill lists, the unit page and the reminder agent's alerts and e-mails.
 */
export async function lastInvoiceByAsset(db: DB, assetIds: number[]): Promise<Map<number, AssetInvoice>> {
  const out = new Map<number, AssetInvoice>();
  const ids = [...new Set(assetIds)];
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    const rows = await db
      .select({ assetId: refillServices.assetId, invoiceId: salesInvoices.id, number: salesInvoices.number, date: salesInvoices.invoiceDate })
      .from(refillServices)
      .innerJoin(salesInvoices, eq(salesInvoices.id, refillServices.salesInvoiceId))
      .where(and(inArray(refillServices.assetId, part), ne(salesInvoices.status, "cancelled")))
      .orderBy(desc(refillServices.date), desc(refillServices.id));
    for (const r of rows) if (!out.has(r.assetId)) out.set(r.assetId, { invoiceId: r.invoiceId, number: r.number, date: r.date });
  }
  return out;
}
