/** Sales invoice list filters, shared by the Invoices page and its Excel download so both always match. */
import { gte, eq, ilike, inArray, isNull, lt, lte, or, type SQL } from "drizzle-orm";
import { customers, salesInvoices, salesOrders } from "@/db/schema";
import { OPEN_INVOICE_STATUSES, gstFilterDocType } from "@/lib/billing";
import { addDays, addMonths } from "@/lib/format";

export const INVOICE_STATUSES = ["issued", "partially_paid", "paid", "cancelled"] as const;
export type InvoiceSearch = { q?: string; status?: string; customer?: string; overdue?: string; from?: string; to?: string; period?: string; gst?: string; sp?: string };
export type InvoiceFilters = {
  q?: string; status?: string; customerId?: number; overdue: boolean; from?: string; to?: string; period?: PeriodKey; gst?: "with" | "without";
  /** v9: the invoice's salesperson (a user id) or "none" (not set) */
  salesperson?: number | "none";
};

export const PERIODS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "last_month", label: "Last month" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

export const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Date range of a quick period, by IST calendar. Weeks start on Monday. */
export function periodRange(key: PeriodKey, today: string): { from: string; to: string } {
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (key) {
    case "today": return { from: today, to: today };
    case "yesterday": { const y = addDays(today, -1); return { from: y, to: y }; }
    case "week": {
      const dow = new Date(today + "T00:00:00Z").getUTCDay(); // 0 = Sunday
      return { from: addDays(today, -((dow + 6) % 7)), to: today };
    }
    case "month": return { from: monthStart, to: today };
    case "last_month": { const s = addMonths(monthStart, -1); return { from: s, to: addDays(monthStart, -1) }; }
  }
}

/** Reads the query string. A quick period wins over typed dates; From after To is swapped. */
export function parseInvoiceFilters(sp: InvoiceSearch, today: string): InvoiceFilters {
  const status = (INVOICE_STATUSES as readonly string[]).includes(sp.status ?? "") ? sp.status : undefined;
  const period = PERIODS.some((p) => p.key === sp.period) ? (sp.period as PeriodKey) : undefined;
  let from = isDate(sp.from) ? sp.from : undefined;
  let to = isDate(sp.to) ? sp.to : undefined;
  if (period) ({ from, to } = periodRange(period, today));
  else if (from && to && from > to) [from, to] = [to, from];
  const gst = sp.gst === "with" || sp.gst === "without" ? sp.gst : undefined;
  const salesperson = sp.sp === "none" ? "none" as const : /^\d+$/.test(sp.sp ?? "") && Number(sp.sp) > 0 ? Number(sp.sp) : undefined;
  return { q: sp.q?.trim() || undefined, status, customerId: Number(sp.customer) || undefined, overdue: sp.overdue === "1", from, to, period, gst, salesperson };
}

/** WHERE conditions. The query must left-join customers and salesOrders (search uses their columns). */
export function invoiceWhere(f: InvoiceFilters, today: string): SQL[] {
  const where: SQL[] = [];
  if (f.status) where.push(eq(salesInvoices.status, f.status));
  if (f.customerId) where.push(eq(salesInvoices.customerId, f.customerId));
  if (f.salesperson != null) where.push(f.salesperson === "none" ? isNull(salesInvoices.salespersonId) : eq(salesInvoices.salespersonId, f.salesperson));
  if (f.overdue) {
    where.push(inArray(salesInvoices.status, [...OPEN_INVOICE_STATUSES]));
    where.push(lt(salesInvoices.dueDate, today));
  }
  const docType = gstFilterDocType(f.gst);
  if (docType) where.push(eq(salesInvoices.docType, docType));
  if (f.from) where.push(gte(salesInvoices.invoiceDate, f.from));
  if (f.to) where.push(lte(salesInvoices.invoiceDate, f.to));
  if (f.q) {
    const c = or(ilike(salesInvoices.number, `%${f.q}%`), ilike(customers.name, `%${f.q}%`), ilike(salesOrders.customerPoNumber, `%${f.q}%`), ilike(salesInvoices.customerPoNumber, `%${f.q}%`));
    if (c) where.push(c);
  }
  return where;
}

/** Query string for these filters plus a patch (undefined removes a key). */
export function invoiceQuery(f: InvoiceFilters, patch: Record<string, string | undefined> = {}) {
  const base: Record<string, string | undefined> = {
    q: f.q, status: f.status, customer: f.customerId ? String(f.customerId) : undefined, overdue: f.overdue ? "1" : undefined,
    gst: f.gst, period: f.period, from: f.period ? undefined : f.from, to: f.period ? undefined : f.to,
    sp: f.salesperson != null ? String(f.salesperson) : undefined,
  };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
  return p.toString();
}
