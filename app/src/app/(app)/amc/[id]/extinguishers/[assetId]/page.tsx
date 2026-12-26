import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { amcContracts, extinguisherAssets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { splitExtType } from "@/lib/amc-extinguishers";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { ExtinguisherForm } from "../../../_components/extinguisher-form";
import { amcAccess } from "../../../_lib/access";

export const metadata = { title: "Edit extinguisher" };

export default async function EditExtinguisherPage({ params, searchParams }: { params: Promise<{ id: string; assetId: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("amc", "contracts");
  const { id, assetId } = await params;
  const cid = Number(id), aid = Number(assetId);
  if (!Number.isInteger(cid) || cid <= 0 || !Number.isInteger(aid) || aid <= 0) notFound();
  if (!amcAccess(user).register) redirect(`/amc/${cid}?tab=extinguishers`);
  const sp = await searchParams;
  const db = await getDb();
  const [row] = await db.select({ a: extinguisherAssets, number: amcContracts.number }).from(extinguisherAssets)
    .innerJoin(amcContracts, eq(amcContracts.id, extinguisherAssets.contractId))
    .where(and(eq(extinguisherAssets.id, aid), eq(extinguisherAssets.contractId, cid))).limit(1);
  if (!row) notFound();
  const { a } = row;
  const t = splitExtType(a.extType, a.capacity);
  const sites = await db.selectDistinct({ site: extinguisherAssets.site }).from(extinguisherAssets).where(eq(extinguisherAssets.contractId, cid));
  const back = `/amc/${cid}?tab=extinguishers`;
  return (
    <FormPage title={a.serialNo ? `Extinguisher ${a.serialNo}` : "Edit extinguisher"} subtitle={[a.site, a.location].filter(Boolean).join(", ")}
      back={{ href: back, label: row.number }} notices={<Flash err={sp.err} />} width="narrow">
      <ExtinguisherForm contractId={cid} sites={sites.map((s) => s.site ?? "").filter(Boolean)} cancelHref={back}
        values={{ id: a.id, site: a.site, serialNo: a.serialNo, location: a.location, feType: t.type, capacity: t.capacity, make: a.make,
          lastRefillDate: a.lastRefillDate, nextDueDate: a.nextDueDate, hptDueDate: a.hptDueDate, notes: a.notes, status: a.status }} />
    </FormPage>
  );
}
