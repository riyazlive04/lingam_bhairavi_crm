import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { eq } from "drizzle-orm";
import { amcContracts } from "@/db/schema";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { LinkButton } from "@/components/ui";
import { Callout } from "@/components/patterns";
import { ExtinguisherReport } from "../../../_components/extinguisher-report";
import { loadExtinguisherReport } from "../../../_lib/extinguisher-report-data";
import { PrintFooterLogo } from "@/components/print-format/print-footer";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Fire extinguishers sheet", async () => (await (await getDb()).select({ n: amcContracts.number }).from(amcContracts).where(eq(amcContracts.id, id)))[0]?.n);
}

/** Blank hand-tick sheet for the next visit to do (dates from that visit and the one after). */
export default async function ExtinguisherBlankSheetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ letterhead?: string }> }) {
  await requireUser("amc");
  const cid = Number((await params).id);
  if (!Number.isInteger(cid) || cid <= 0) notFound();
  const letterhead = (await searchParams).letterhead !== "0"; // the logo prints by default; "Customer format" leaves it out
  const data = await loadExtinguisherReport(await getDb(), cid, null, { letterhead });
  if (!data) notFound();
  const base = `/amc/${cid}/extinguishers/print`;
  return (
    <>
      <ExtinguisherReport
        customerName={data.customerName} sites={data.sites} serviceOn={data.serviceOn} serviceDue={data.serviceDue} blank company={data.company}
        backHref={`/amc/${cid}?tab=extinguishers`} backLabel={`Back to ${data.contract.number}`}
        actions={<LinkButton variant="ghost" href={letterhead ? `${base}?letterhead=0` : base}>{letterhead ? "Customer format (no letterhead)" : "Add our letterhead"}</LinkButton>}
        notice={data.sites.length === 0 ? <Callout tone="info" title="No extinguishers on this contract">Import the customer&apos;s list first.</Callout> : null}
      />
      <PrintFooterLogo />
    </>
  );
}
