import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canSeeSellingValues } from "@/lib/rbac";
import { ProformaPrint } from "../../../../billing/proformas/_components/proforma-print";

export const metadata = { title: "Proforma invoice" };

/** Read-only proforma for people who see the order and its values but not billing (sales, operations). */
export default async function OrderProformaPage({ params }: { params: Promise<{ id: string; pid: string }> }) {
  const user = await requireUser("orders");
  if (!canSeeSellingValues(user.role)) redirect("/forbidden");
  const { id, pid } = await params;
  return <ProformaPrint proformaId={Number(pid)} orderId={Number(id)} backHref={`/orders/${id}?tab=proformas`} backLabel="Back to the order" />;
}
