import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { amcContracts, customers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { loadSheetCompany } from "../../_lib/extinguisher-report-data";
import { SheetToolbar } from "../../_components/extinguisher-report";
import { HydrantSheet } from "../../_components/hydrant-sheet";
import { PrintFooterLogo } from "@/components/print-format/print-footer";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Check sheet for hydrant", async () => (await (await getDb()).select({ n: amcContracts.number }).from(amcContracts).where(eq(amcContracts.id, id)))[0]?.n);
}

/** Blank monthly hydrant check sheet (weekly ticks) for a contract, printed for the site to fill in. */
export default async function HydrantSheetPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("amc");
  const cid = Number((await params).id);
  if (!Number.isInteger(cid) || cid <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ number: amcContracts.number, company: amcContracts.company, customerName: customers.name })
    .from(amcContracts).innerJoin(customers, eq(customers.id, amcContracts.customerId)).where(eq(amcContracts.id, cid)).limit(1);
  if (!row) notFound();
  return (
    <>
      <SheetToolbar backHref={`/amc/${cid}`} backLabel={`Back to ${row.number}`} printHelp="amc-hydrant-print" />
      <HydrantSheet customerName={row.customerName} company={await loadSheetCompany(db, row.company)} />
      <PrintFooterLogo />
    </>
  );
}
