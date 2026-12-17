import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { getDb } from "@/db";
import { eq } from "drizzle-orm";
import { proformaInvoices } from "@/db/schema";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canSeeSellingValues } from "@/lib/rbac";
import { ProformaPrint } from "../../../../billing/proformas/_components/proforma-print";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ pid: string }> }): Promise<Metadata> {
  const id = Number((await params).pid) || 0;
  return printTitle("Proforma invoice", async () => (await (await getDb()).select({ n: proformaInvoices.number }).from(proformaInvoices).where(eq(proformaInvoices.id, id)))[0]?.n);
}

/** Read-only proforma for people who see the order and its values but not billing (sales, operations). */
export default async function OrderProformaPage({ params }: { params: Promise<{ id: string; pid: string }> }) {
  const user = await requireUser("orders");
  if (!canSeeSellingValues(user.role)) redirect("/forbidden");
  const { id, pid } = await params;
  return <ProformaPrint proformaId={Number(pid)} orderId={Number(id)} backHref={`/orders/${id}?tab=proformas`} backLabel="Back to the order" />;
}
