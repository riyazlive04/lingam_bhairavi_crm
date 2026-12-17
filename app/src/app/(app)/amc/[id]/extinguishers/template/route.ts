import ExcelJS from "exceljs";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { amcContracts, extinguisherAssets } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { FE_COLUMNS, groupBySite, sheetDate, splitExtType } from "@/lib/amc-extinguishers";
import { amcAccess } from "../../../_lib/access";

export const dynamic = "force-dynamic";

/** Template columns: the customer's report columns plus Site (Make is read on import but not in the template). */
const COLS = FE_COLUMNS.filter((c) => c.key !== "make");

/**
 * GET /amc/[id]/extinguishers/template[?data=1]: Excel in the import's columns. Blank with example rows, or (data=1)
 * the saved list so it can be corrected and imported back. Owner, sales and the coordinator.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  if (!amcAccess(user).register) return new Response("Forbidden", { status: 403 });
  const cid = Number((await params).id);
  if (!Number.isInteger(cid) || cid <= 0) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [c] = await db.select({ id: amcContracts.id, number: amcContracts.number }).from(amcContracts).where(eq(amcContracts.id, cid)).limit(1);
  if (!c) return new Response("Not found", { status: 404 });
  const withData = new URL(req.url).searchParams.get("data") === "1";

  const wb = new ExcelJS.Workbook();
  wb.creator = "LBE CRM";
  const ws = wb.addWorksheet("Extinguishers");
  ws.columns = COLS.map((col) => ({ header: col.label, key: col.key, width: col.width }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).alignment = { vertical: "middle", wrapText: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  // dates as text so Excel keeps dd-mm-yyyy as typed
  for (const k of ["refillDate", "nextRefillDue", "hptDue", "cylinderNo"] as const) ws.getColumn(k).numFmt = "@";

  if (withData) {
    const rows = await db.select().from(extinguisherAssets)
      .where(and(eq(extinguisherAssets.contractId, cid), eq(extinguisherAssets.status, "active")))
      .orderBy(asc(extinguisherAssets.sortOrder), asc(extinguisherAssets.id));
    for (const g of groupBySite(rows)) {
      g.items.forEach((a, i) => {
        const t = splitExtType(a.extType, a.capacity);
        ws.addRow({
          site: g.site, slNo: i + 1, cylinderNo: a.serialNo ?? "", location: a.location ?? "", feType: t.type, capacity: t.capacity,
          refillDate: sheetDate(a.lastRefillDate), nextRefillDue: sheetDate(a.nextDueDate), hptDue: sheetDate(a.hptDueDate), remarks: a.notes ?? "",
        });
      });
    }
  } else {
    ws.addRow(Object.fromEntries(COLS.map((col) => [col.key, col.example])));
    ws.addRow({ site: "Hanger 1", slNo: 2, cylinderNo: "H1/02", location: "Store", feType: "CO2", capacity: "4.5 KG", refillDate: "12-06-2026", nextRefillDue: "11-06-2027", hptDue: "11-06-2029" });
    ws.addRow({ site: "Spares", slNo: 1, cylinderNo: "", location: "Spares", feType: "ABC", capacity: "6 KG" });
  }

  const help = wb.addWorksheet("How to fill");
  help.columns = [{ header: "Column", width: 26 }, { header: "Notes", width: 90 }];
  help.getRow(1).font = { bold: true };
  help.addRow(["Site", "Hanger 1, Training, Warehouse, Spares and so on. Each site prints on its own page. Leave blank if the sheet has a LOCATION line above the headings, or the sheet name is the site."]);
  help.addRow(["Dates", "Type them as 12-06-2026, 12.06.2026 or 12/6/2026 (day first), or use Excel dates."]);
  help.addRow(["Same file again", "A unit with the same site and FE Cylinder Sl. No is updated, not added twice. Blank cells never clear what is saved."]);
  help.addRow(["Your own format", "Your existing monthly report sheets work too: one sheet per site with the customer name, report title and LOCATION line above the headings."]);

  const buf = await wb.xlsx.writeBuffer();
  const name = `${c.number.replace(/[^A-Za-z0-9-]+/g, "-")}-extinguishers-${withData ? "list" : "template"}-${todayIST()}.xlsx`;
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
