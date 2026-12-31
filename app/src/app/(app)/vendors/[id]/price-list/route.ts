import ExcelJS from "exceljs";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { items, vendorItems, vendors } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { canRead } from "@/lib/rbac";
import { todayIST } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * GET /vendors/[id]/price-list: Excel in the price list upload's columns, filled with the items this vendor supplies
 * now and their saved rates, so it can be updated and uploaded back. With no items, two example rows.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  if (!canRead(user, "vendors")) return new Response("Forbidden", { status: 403 });
  const vendorId = Number((await params).id);
  if (!Number.isInteger(vendorId) || vendorId <= 0) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [v] = await db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(eq(vendors.id, vendorId)).limit(1);
  if (!v) return new Response("Not found", { status: 404 });
  const rows = await db.select({ code: items.code, name: items.name, uom: items.uom, rate: vendorItems.lastRate, lead: vendorItems.leadTimeDays })
    .from(vendorItems).innerJoin(items, eq(items.id, vendorItems.itemId))
    .where(eq(vendorItems.vendorId, vendorId)).orderBy(asc(items.system), asc(items.groupName), asc(items.code));

  const wb = new ExcelJS.Workbook();
  wb.creator = "LBE CRM";
  const ws = wb.addWorksheet("Price list");
  ws.columns = [
    { header: "Item code", key: "code", width: 18 },
    { header: "Description", key: "name", width: 50 },
    { header: "UOM", key: "uom", width: 8 },
    { header: "Rate", key: "rate", width: 12 },
    { header: "Lead time days", key: "lead", width: 14 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.getColumn("code").numFmt = "@";
  ws.getColumn("rate").numFmt = "#,##0.00";
  if (rows.length) for (const r of rows) ws.addRow({ code: r.code, name: r.name, uom: r.uom, rate: r.rate ?? null, lead: r.lead ?? null });
  else {
    ws.addRow({ code: "", name: "GI pipe 25 NB heavy", uom: "Mtr", rate: 245, lead: 7 });
    ws.addRow({ code: "", name: "MS pipe 50 NB", uom: "Mtr", rate: 410, lead: "" });
  }

  const help = wb.addWorksheet("How to fill");
  help.columns = [{ header: "Column", width: 22 }, { header: "Notes", width: 90 }];
  help.getRow(1).font = { bold: true };
  help.addRow(["Item code", "The item code (part no.) in our item master. Matched ignoring capitals."]);
  help.addRow(["Description", "Used when there is no code: it must match one item's name exactly (spaces and capitals do not matter)."]);
  help.addRow(["Rate", "The vendor's rate per unit, before GST. Rows without a rate are skipped."]);
  help.addRow(["Lead time days", "Optional. Days the vendor needs to deliver. Blank keeps the saved value."]);
  help.addRow(["Upload", "Vendor page, Upload price list. You see the matched and not matched rows before anything is saved."]);

  const buf = await wb.xlsx.writeBuffer();
  const safe = v.name.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || `vendor-${v.id}`;
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safe}-price-list-${todayIST()}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
