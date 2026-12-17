import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { amcContracts, customers, extinguisherAssets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { groupBySite, sheetDate, splitExtType } from "@/lib/amc-extinguishers";
import { Callout } from "@/components/patterns";
import { loadSheetCompany } from "../../../_lib/extinguisher-report-data";
import { SheetToolbar } from "../../../_components/extinguisher-report";
import { MasterList } from "../../../_components/master-list";
import { PrintFooterLogo } from "@/components/print-format/print-footer";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Fire extinguisher master list", async () => (await (await getDb()).select({ n: amcContracts.number }).from(amcContracts).where(eq(amcContracts.id, id)))[0]?.n);
}

export default async function MasterListPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("amc");
  const cid = Number((await params).id);
  if (!Number.isInteger(cid) || cid <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ number: amcContracts.number, company: amcContracts.company, customerName: customers.name })
    .from(amcContracts).innerJoin(customers, eq(customers.id, amcContracts.customerId)).where(eq(amcContracts.id, cid)).limit(1);
  if (!row) notFound();
  const assets = await db.select().from(extinguisherAssets)
    .where(and(eq(extinguisherAssets.contractId, cid), eq(extinguisherAssets.status, "active")))
    .orderBy(asc(extinguisherAssets.sortOrder), asc(extinguisherAssets.id));
  const sites = groupBySite(assets).map((g) => ({
    site: g.site,
    rows: g.items.map((a, i) => {
      const t = splitExtType(a.extType, a.capacity);
      return { no: a.serialNo || String(i + 1), type: t.type, capacity: t.capacity, location: a.location ?? "",
        last: sheetDate(a.lastRefillDate, "."), next: sheetDate(a.nextDueDate, "."), remark: a.notes ?? "" };
    }),
  }));
  return (
    <>
      <SheetToolbar backHref={`/amc/${cid}?tab=extinguishers`} backLabel={`Back to ${row.number}`} printHelp="amc-ext-master-print"
        notice={sites.length === 0 ? <Callout tone="info" title="No extinguishers on this contract">Import the customer&apos;s list first.</Callout> : null} />
      <MasterList customerName={row.customerName} company={await loadSheetCompany(db, row.company)} sites={sites} />
      <PrintFooterLogo />
    </>
  );
}
