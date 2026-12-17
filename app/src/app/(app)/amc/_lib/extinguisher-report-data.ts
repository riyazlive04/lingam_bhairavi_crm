/** Data for the Fire Extinguishers Monthly Report print (per visit, or blank for the next visit). Server only. */
import "server-only";
import { and, asc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { amcContracts, amcExtinguisherChecks, amcVisits, customers, extinguisherAssets } from "@/db/schema";
import { getCompany } from "@/lib/billing";
import { parseCompany } from "@/lib/companies";
import { getDocPrintBranding } from "@/lib/document-settings";
import { groupBySite, remarkText, sheetDate, splitExtType } from "@/lib/amc-extinguishers";
import type { ReportSite } from "../_components/extinguisher-report";

/** Logo, name and phone for the top of an AMC sheet, from the contract's company. */
export async function loadSheetCompany(db: DB, company: string | null | undefined): Promise<{ name: string; logo: string | null; phone: string | null }> {
  const key = parseCompany(company);
  const [co, branding] = await Promise.all([getCompany(db, key), getDocPrintBranding(db, key)]);
  return { name: co.name, logo: branding.logo, phone: co.phone ?? null };
}

export async function loadExtinguisherReport(db: DB, contractId: number, visitId: number | null, opts: { letterhead: boolean }) {
  const [row] = await db.select({ c: amcContracts, customerName: customers.name })
    .from(amcContracts).innerJoin(customers, eq(customers.id, amcContracts.customerId)).where(eq(amcContracts.id, contractId)).limit(1);
  if (!row) return null;
  const visits = await db.select({ id: amcVisits.id, scheduledDate: amcVisits.scheduledDate, doneDate: amcVisits.doneDate, status: amcVisits.status })
    .from(amcVisits).where(eq(amcVisits.contractId, contractId)).orderBy(asc(amcVisits.scheduledDate), asc(amcVisits.id));
  const live = visits.filter((v) => v.status !== "cancelled");
  // without a visit: the next one to do (earliest scheduled or missed)
  const visit = visitId != null ? visits.find((v) => v.id === visitId) ?? null : live.find((v) => v.status === "scheduled" || v.status === "missed") ?? null;
  if (visitId != null && !visit) return null;
  const at = visit ? live.findIndex((v) => v.id === visit.id) : -1;
  const next = at >= 0 ? live[at + 1] ?? null : null;

  const [assets, checks] = await Promise.all([
    db.select().from(extinguisherAssets).where(and(eq(extinguisherAssets.contractId, contractId), eq(extinguisherAssets.status, "active")))
      .orderBy(asc(extinguisherAssets.sortOrder), asc(extinguisherAssets.id)),
    visit ? db.select().from(amcExtinguisherChecks).where(eq(amcExtinguisherChecks.visitId, visit.id)) : Promise.resolve([]),
  ]);
  const byAsset = new Map(checks.map((c) => [c.assetId, c]));
  const sites: ReportSite[] = groupBySite(assets).map((g) => ({
    site: g.site,
    rows: g.items.map((a) => {
      const t = splitExtType(a.extType, a.capacity);
      const ch = byAsset.get(a.id);
      return {
        no: a.serialNo ?? "", location: a.location ?? "", type: t.type, capacity: t.capacity,
        refill: sheetDate(a.lastRefillDate), due: sheetDate(a.nextDueDate), hpt: sheetDate(a.hptDueDate),
        remark: ch ? remarkText(ch.result, ch.remarks) : "",
      };
    }),
  }));

  let company: { name: string; logo: string | null; phone: string | null } | null = null;
  if (opts.letterhead) company = await loadSheetCompany(db, row.c.company);
  return {
    contract: row.c, customerName: row.customerName, visit, sites, company, checked: checks.length,
    serviceOn: sheetDate(visit ? visit.doneDate ?? visit.scheduledDate : null, "."),
    serviceDue: sheetDate(next?.scheduledDate ?? null, "."),
  };
}
