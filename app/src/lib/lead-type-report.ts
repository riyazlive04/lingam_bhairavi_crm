/**
 * Leads by employee (v9): every lead added in the period with who added it, whose lead it is (Lead of) and whether it began as an Introduction
 * (we approached them: a new lead) or an Enquiry (they contacted us first), plus totals per employee.
 * "Added by" is the person who saved the lead; leads from the website or phone system have no person.
 * Maintainer: Sirah Digital.
 */
import "server-only";
import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DB } from "@/db";
import { leads, users } from "@/db/schema";
import { istDate } from "@/lib/quotations";

export const AUTO_ADDED = "Website / automatic";

export type LeadTypeRow = {
  id: number; number: string; date: string; name: string; company: string | null; leadType: string | null; source: string; status: string;
  addedBy: string; leadOf: string | null; owner: string | null; estValue: number;
};
export type EmployeeLeadStat = {
  name: string; introductions: number; enquiries: number; notSet: number; total: number; won: number; lost: number; open: number;
};
export type LeadTypeReport = { rows: LeadTypeRow[]; byEmployee: EmployeeLeadStat[]; byLeadOf: EmployeeLeadStat[]; totals: EmployeeLeadStat };
export const LEAD_OF_NOT_SET = "Not set (older leads)";

const blank = (name: string): EmployeeLeadStat => ({ name, introductions: 0, enquiries: 0, notSet: 0, total: 0, won: 0, lost: 0, open: 0 });

/** Pure: totals per person (most leads first) and overall. `by` picks the person: who added it (default) or whose lead it is. */
export function summariseLeadTypes<R extends Pick<LeadTypeRow, "leadType" | "status">>(
  rows: readonly R[], by: (r: R) => string = (r) => (r as unknown as LeadTypeRow).addedBy,
): { byEmployee: EmployeeLeadStat[]; totals: EmployeeLeadStat } {
  const map = new Map<string, EmployeeLeadStat>();
  const totals = blank("Total");
  for (const r of rows) {
    const k = by(r);
    const e = map.get(k) ?? blank(k);
    for (const s of [e, totals]) {
      s.total++;
      if (r.leadType === "introduction") s.introductions++;
      else if (r.leadType === "enquiry") s.enquiries++;
      else s.notSet++;
      if (r.status === "won") s.won++;
      else if (r.status === "lost") s.lost++;
      else s.open++;
    }
    map.set(k, e);
  }
  const byEmployee = [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return { byEmployee, totals };
}

/** Leads added in the period (IST dates, either end open), newest first. Optionally only one person's: leads they added or that are theirs (Lead of). */
export async function leadTypeReport(db: DB, range: { from?: string; to?: string } | null, opts: { person?: number } = {}): Promise<LeadTypeReport> {
  const owner = alias(users, "lead_owner");
  const leadOf = alias(users, "lead_of");
  const raw = await db.select({
    id: leads.id, number: leads.number, createdAt: leads.createdAt, name: leads.name, company: leads.company, leadType: leads.leadType,
    source: leads.source, status: leads.status, createdBy: leads.createdBy, leadOfId: leads.leadOfId, addedBy: users.name, leadOf: leadOf.name, owner: owner.name, estValue: leads.estValue,
  }).from(leads)
    .leftJoin(users, eq(users.id, leads.createdBy))
    .leftJoin(owner, eq(owner.id, leads.ownerId))
    .leftJoin(leadOf, eq(leadOf.id, leads.leadOfId))
    .orderBy(desc(leads.createdAt), desc(leads.id));
  const rows: LeadTypeRow[] = raw
    .map((r) => ({
      id: r.id, number: r.number, date: istDate(r.createdAt), name: r.name, company: r.company, leadType: r.leadType, source: r.source, status: r.status,
      addedBy: r.addedBy ?? (r.createdBy ? "Former user" : AUTO_ADDED), leadOf: r.leadOf, owner: r.owner, estValue: Number(r.estValue) || 0, createdBy: r.createdBy, leadOfId: r.leadOfId,
    }))
    .filter((r) => (!range?.from || r.date >= range.from) && (!range?.to || r.date <= range.to) && (!opts.person || r.createdBy === opts.person || r.leadOfId === opts.person))
    .map(({ createdBy: _c, leadOfId: _l, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
  return { rows, ...summariseLeadTypes(rows), byLeadOf: summariseLeadTypes(rows, (r) => r.leadOf ?? LEAD_OF_NOT_SET).byEmployee };
}
