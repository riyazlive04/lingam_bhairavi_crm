import { redirect } from "next/navigation";
import { count, isNotNull, and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { items } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { MasterImport } from "./master-import";

export const metadata = { title: "Import master BOQ" };

/** v10: the client's master BOQ (one sheet per category, supplier and customer price per item) into the item master. */
export default async function MasterImportPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("items");
  if (!canWrite(user, "items")) redirect("/forbidden");
  const sp = await searchParams;
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(items).where(and(eq(items.active, true), isNotNull(items.boqCategory)));
  return (
    <FormPage
      title="Import master BOQ"
      subtitle="Upload the master BOQ Excel: one sheet per category (PUMP, HYDRANT, SPRINKLER, ...) with MATERIAL DESCRIPTION, MAKE, UNIT, SUPPLIER PRICE and CUSTOMER PRICE. You see every change before it is saved."
      back={{ href: "/items", label: "Item and price master" }}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      width="wide"
    >
      <MasterImport currentCount={Number(n)} />
    </FormPage>
  );
}
