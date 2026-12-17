import { requireUser } from "@/lib/auth";
import { ProformaPrint } from "../../_components/proforma-print";

export const metadata = { title: "Proforma invoice" };

export default async function ProformaPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("billing", "proformas");
  const { id } = await params;
  return <ProformaPrint proformaId={Number(id)} backHref={`/billing/proformas/${id}`} />;
}
