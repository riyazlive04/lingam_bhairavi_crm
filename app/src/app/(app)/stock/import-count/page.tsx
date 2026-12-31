import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { todayIST } from "@/lib/format";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { StockCountImport } from "./stock-count-import";

export const metadata = { title: "Import stock count" };

/** Physical stock count (client, 31 Dec 2026): the store's count sheet sets stock on the count date. */
export default async function ImportStockCountPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("stock");
  if (!canWrite(user, "stock")) redirect("/forbidden");
  const sp = await searchParams;
  return (
    <FormPage
      title="Import stock count"
      subtitle="Upload the physical stock count (S.No, Item Description, Make, Stock Qty, UOM). You see every item, its stock in the CRM and the difference before anything is saved."
      back={{ href: "/stock", label: "Stock" }}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      width="wide"
    >
      <StockCountImport today={todayIST()} canCreate={canWrite(user, "items")} />
    </FormPage>
  );
}
