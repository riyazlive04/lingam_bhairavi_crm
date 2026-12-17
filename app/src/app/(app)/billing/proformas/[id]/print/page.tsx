import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { getDb } from "@/db";
import { eq } from "drizzle-orm";
import { proformaInvoices } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { ProformaPrint } from "../../_components/proforma-print";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Proforma invoice", async () => (await (await getDb()).select({ n: proformaInvoices.number }).from(proformaInvoices).where(eq(proformaInvoices.id, id)))[0]?.n);
}

export default async function ProformaPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("billing", "proformas");
  const { id } = await params;
  return <ProformaPrint proformaId={Number(id)} backHref={`/billing/proformas/${id}`} />;
}
