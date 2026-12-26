/**
 * v10 master BOQ pieces for the Technical BOQ page (server components, so the page needs only one line each):
 * - MasterPickSection: loads the price-free master list itself and renders the picker;
 * - BoqSheetsLinks: download links for the Excel with one sheet per category plus SUMMARY (/tech-boq/:id/sheets).
 */
import { FileSpreadsheet } from "lucide-react";
import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { canRead, canSeeSellingValues } from "@/lib/rbac";
import { masterPickList } from "@/lib/master-boq-server";
import { buttonClass } from "@/components/ui";
import { MasterItemPicker, type PickerItem } from "./master-item-picker";

export async function MasterPickSection({ quotationId }: { quotationId: number }) {
  const list = await masterPickList(await getDb());
  // only these fields cross to the browser: no rate of any kind
  const items: PickerItem[] = list.map((i) => ({ id: i.id, name: i.name, make: i.make, uom: i.uom, category: i.category, group: i.group }));
  return <MasterItemPicker quotationId={quotationId} items={items} />;
}

export async function BoqSheetsLinks({ quotationId }: { quotationId: number }) {
  const user = await getSession();
  if (!user) return null;
  const priced = user.role !== "engineer" && canRead(user, "quotations") && canSeeSellingValues(user.role);
  const href = `/tech-boq/${quotationId}/sheets`;
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <a href={href} className={buttonClass("secondary", "sm")}>
        <FileSpreadsheet className="icon-sm" aria-hidden /> {priced ? "BOQ Excel with rates (sheet per category)" : "BOQ Excel (sheet per category)"}
      </a>
      {priced && (
        <a href={`${href}?prices=0`} className={buttonClass("secondary", "sm")}>
          <FileSpreadsheet className="icon-sm" aria-hidden /> Technical copy, no rates
        </a>
      )}
    </div>
  );
}
