import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { FireExtinguisher, Printer } from "lucide-react";
import { getDb } from "@/db";
import { amcContracts, amcExtinguisherChecks, amcVisits, customers, extinguisherAssets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { effectiveAmcStatus } from "@/lib/amc";
import { groupBySite, sheetDate, splitExtType } from "@/lib/amc-extinguishers";
import { EmptyState, Flash, LinkButton } from "@/components/ui";
import { Callout, FormPage } from "@/components/patterns";
import { ExtinguisherChecklist } from "../../../../_components/extinguisher-checklist";
import { amcAccess } from "../../../../_lib/access";

export const metadata = { title: "Extinguisher checks" };

export default async function ExtinguisherChecksPage({ params, searchParams }: { params: Promise<{ id: string; visitId: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("amc", "contracts");
  const { id, visitId } = await params;
  const sp = await searchParams;
  const cid = Number(id), vid = Number(visitId);
  if (!Number.isInteger(cid) || cid <= 0 || !Number.isInteger(vid) || vid <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ v: amcVisits, c: amcContracts, customerName: customers.name })
    .from(amcVisits).innerJoin(amcContracts, eq(amcContracts.id, amcVisits.contractId)).innerJoin(customers, eq(customers.id, amcContracts.customerId))
    .where(and(eq(amcVisits.id, vid), eq(amcVisits.contractId, cid))).limit(1);
  if (!row) notFound();
  const { v, c } = row;
  const today = todayIST();
  const acc = amcAccess(user);
  const base = `/amc/${cid}/visits/${vid}`;
  const [assets, checks] = await Promise.all([
    db.select().from(extinguisherAssets).where(and(eq(extinguisherAssets.contractId, cid), eq(extinguisherAssets.status, "active")))
      .orderBy(asc(extinguisherAssets.sortOrder), asc(extinguisherAssets.id)),
    db.select({ assetId: amcExtinguisherChecks.assetId, result: amcExtinguisherChecks.result, remarks: amcExtinguisherChecks.remarks })
      .from(amcExtinguisherChecks).where(eq(amcExtinguisherChecks.visitId, vid)),
  ]);
  const contractOpen = effectiveAmcStatus(c.status, c.endDate, today) !== "cancelled";
  const assignedToOther = !acc.manage && v.engineerId != null && v.engineerId !== user.id;
  const canRecord = acc.write && contractOpen && v.status !== "cancelled" && !assignedToOther;
  const groups = groupBySite(assets).map((g) => ({
    site: g.site,
    units: g.items.map((a) => {
      const t = splitExtType(a.extType, a.capacity);
      return { id: a.id, no: a.serialNo ?? "", location: a.location ?? "", type: t.type, capacity: t.capacity, refillDue: sheetDate(a.nextDueDate), overdue: a.nextDueDate < today };
    }),
  }));

  return (
    <FormPage title="Extinguisher checks" eyebrow={c.number} subtitle={`${row.customerName}. Tick each extinguisher on site. Mark all OK finishes a site fast; pick an issue for any unit that is missing, due for refill or damaged.`}
      back={{ href: base, label: "Back to visit" }} width="default"
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {assignedToOther && <Callout tone="info" title="Assigned to another engineer">Only the assigned engineer can record checks on this visit. Ask the office to move it to you.</Callout>}
          {!contractOpen && <Callout tone="warning" title="Contract cancelled">Checks on a cancelled contract cannot be recorded.</Callout>}
          {assets.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <LinkButton size="sm" variant="secondary" href={`${base}/extinguishers/print`}><Printer className="icon-sm" aria-hidden /> Monthly report</LinkButton>
              <LinkButton size="sm" variant="secondary" href={`${base}/extinguishers/print?blank=1`}><Printer className="icon-sm" aria-hidden /> Blank sheet to tick</LinkButton>
            </div>
          )}
        </>
      }>
      {assets.length === 0 ? (
        <EmptyState title="No extinguishers on this contract" icon={FireExtinguisher}
          action={acc.register ? <LinkButton href={`/amc/${cid}/extinguishers/import`}>Import extinguisher list</LinkButton> : <LinkButton variant="secondary" href={base}>Back to visit</LinkButton>}>
          {acc.register ? "Import the customer's list first, then the checks open here." : "The office imports the customer's list first."}
        </EmptyState>
      ) : canRecord ? (
        <ExtinguisherChecklist contractId={cid} visitId={vid} groups={groups} existing={checks} today={today}
          serviceDate={v.doneDate ?? today} visitDone={v.status === "done"} cancelHref={base} />
      ) : (
        <Callout tone="info" title="View only">Open the monthly report to see the checks recorded on this visit.</Callout>
      )}
    </FormPage>
  );
}
