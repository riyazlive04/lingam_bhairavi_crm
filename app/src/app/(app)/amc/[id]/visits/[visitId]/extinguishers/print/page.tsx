import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { eq } from "drizzle-orm";
import { amcContracts } from "@/db/schema";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { LinkButton } from "@/components/ui";
import { Callout } from "@/components/patterns";
import { ExtinguisherReport } from "../../../../../_components/extinguisher-report";
import { loadExtinguisherReport } from "../../../../../_lib/extinguisher-report-data";
import { PrintFooterLogo } from "@/components/print-format/print-footer";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Fire extinguishers monthly report", async () => (await (await getDb()).select({ n: amcContracts.number }).from(amcContracts).where(eq(amcContracts.id, id)))[0]?.n);
}

export default async function ExtinguisherReportPrintPage({ params, searchParams }: {
  params: Promise<{ id: string; visitId: string }>; searchParams: Promise<{ blank?: string; letterhead?: string }>;
}) {
  await requireUser("amc");
  const { id, visitId } = await params;
  const sp = await searchParams;
  const cid = Number(id), vid = Number(visitId);
  if (!Number.isInteger(cid) || cid <= 0 || !Number.isInteger(vid) || vid <= 0) notFound();
  const blank = sp.blank === "1";
  const letterhead = sp.letterhead !== "0"; // the logo prints by default; "Customer format" leaves it out
  const data = await loadExtinguisherReport(await getDb(), cid, vid, { letterhead });
  if (!data) notFound();
  const base = `/amc/${cid}/visits/${vid}/extinguishers/print`;
  const q = (b: boolean, l: boolean) => { const p = new URLSearchParams(); if (b) p.set("blank", "1"); if (!l) p.set("letterhead", "0"); const s = p.toString(); return s ? `${base}?${s}` : base; };
  return (
    <>
      <ExtinguisherReport
        customerName={data.customerName} sites={data.sites} serviceOn={data.serviceOn} serviceDue={data.serviceDue} blank={blank} company={data.company}
        backHref={`/amc/${cid}/visits/${vid}`} backLabel="Back to visit"
        actions={
          <>
            <LinkButton variant="secondary" href={q(!blank, letterhead)} data-help="amc-ext-print-toggle">{blank ? "With remarks" : "Blank sheet to tick"}</LinkButton>
            <LinkButton variant="ghost" href={q(blank, !letterhead)}>{letterhead ? "Customer format (no letterhead)" : "Add our letterhead"}</LinkButton>
          </>
        }
        notice={
          data.sites.length === 0
            ? <Callout tone="info" title="No extinguishers on this contract">Import the customer&apos;s list on the contract&apos;s Extinguishers tab first.</Callout>
            : !blank && data.checked === 0
              ? <Callout tone="warning" title="No checks recorded on this visit yet">The remarks column is empty. Record the extinguisher checks first, or print the blank sheet to tick by hand.</Callout>
              : null
        }
      />
      <PrintFooterLogo />
    </>
  );
}
