import { notFound } from "next/navigation";
import { count, eq } from "drizzle-orm";
import { FileSpreadsheet } from "lucide-react";
import { getDb } from "@/db";
import { amcContracts, customers, extinguisherAssets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { EmptyState, LinkButton } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { ExtinguisherImport } from "../../../_components/extinguisher-import";
import { amcAccess } from "../../../_lib/access";

export const metadata = { title: "Import extinguisher list" };

export default async function ExtinguisherImportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("amc", "contracts");
  const cid = Number((await params).id);
  if (!Number.isInteger(cid) || cid <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ number: amcContracts.number, customerName: customers.name })
    .from(amcContracts).innerJoin(customers, eq(customers.id, amcContracts.customerId)).where(eq(amcContracts.id, cid)).limit(1);
  if (!row) notFound();
  const back = { href: `/amc/${cid}?tab=extinguishers`, label: row.number };
  const subtitle = `${row.customerName}. Upload the customer's list of fire extinguishers for every site. It is taken as it is, with no checks on the data.`;
  if (!amcAccess(user).register) {
    return (
      <FormPage title="Import extinguisher list" subtitle={subtitle} back={back}>
        <EmptyState title="The owner, sales or the coordinator imports the list" icon={FileSpreadsheet} action={<LinkButton href={back.href} variant="secondary">Back to the contract</LinkButton>}>
          You can see the list and record checks on a visit.
        </EmptyState>
      </FormPage>
    );
  }
  const [{ n }] = await db.select({ n: count() }).from(extinguisherAssets).where(eq(extinguisherAssets.contractId, cid));
  return (
    <FormPage title="Import extinguisher list" subtitle={subtitle} back={back} width="wide">
      <ExtinguisherImport contractId={cid} savedCount={Number(n)} />
    </FormPage>
  );
}
