import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { amcContracts, extinguisherAssets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { ExtinguisherForm } from "../../../_components/extinguisher-form";
import { amcAccess } from "../../../_lib/access";

export const metadata = { title: "Add extinguisher" };

export default async function NewExtinguisherPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; site?: string }> }) {
  const user = await requireUser("amc", "contracts");
  const cid = Number((await params).id);
  if (!Number.isInteger(cid) || cid <= 0) notFound();
  if (!amcAccess(user).register) redirect(`/amc/${cid}?tab=extinguishers`);
  const sp = await searchParams;
  const db = await getDb();
  const [c] = await db.select({ number: amcContracts.number }).from(amcContracts).where(eq(amcContracts.id, cid)).limit(1);
  if (!c) notFound();
  const sites = await db.selectDistinct({ site: extinguisherAssets.site }).from(extinguisherAssets).where(eq(extinguisherAssets.contractId, cid));
  return (
    <FormPage title="Add extinguisher" back={{ href: `/amc/${cid}?tab=extinguishers`, label: c.number }} notices={<Flash err={sp.err} />} width="narrow">
      <ExtinguisherForm contractId={cid} values={{ site: sp.site?.slice(0, 120) ?? "" }} sites={sites.map((s) => s.site ?? "").filter(Boolean)} cancelHref={`/amc/${cid}?tab=extinguishers`} />
    </FormPage>
  );
}
