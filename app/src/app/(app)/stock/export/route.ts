import ExcelJS from "exceljs";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { canSeeVendorRates } from "@/lib/rbac";
import { SYSTEMS } from "@/lib/constants";
import { round2, todayIST } from "@/lib/format";
import { parseStockFilters, stockLevelLabel, stockReport, type StockSearch } from "@/lib/stock-report";
import { INR, styleHeader, xlsxResponse } from "../../billing/export/xlsx";

export const dynamic = "force-dynamic";

/**
 * GET /stock/export?…: the Stock on hand list as .xlsx (stock report, client 31 Dec 2026), with the same filters and
 * rows as the page. Cost and value only for roles that see them on the page (canSeeVendorRates).
 */
export async function GET(req: Request) {
  const user = await requireUser("stock");
  const sp = Object.fromEntries(new URL(req.url).searchParams) as StockSearch;
  const f = parseStockFilters(sp);
  const seeCost = canSeeVendorRates(user.role);
  const db = await getDb();
  const { shown } = await stockReport(db, f);
  const today = todayIST();

  const wb = new ExcelJS.Workbook();
  wb.creator = "Linga Bhairavi Enterprise CRM";
  wb.created = new Date();
  const ws = wb.addWorksheet("Stock on hand");
  ws.columns = [
    { header: "Code", key: "code", width: 16 },
    { header: "Item", key: "name", width: 42 },
    { header: "System", key: "system", width: 22 },
    { header: "Group", key: "group", width: 26 },
    { header: "Size", key: "size", width: 12 },
    { header: "Make", key: "make", width: 16 },
    { header: "UOM", key: "uom", width: 8 },
    { header: "On hand", key: "onHand", width: 11 },
    { header: "Reserved", key: "reserved", width: 11 },
    { header: "Available", key: "available", width: 11 },
    { header: "Reorder at", key: "reorder", width: 11 },
    { header: "Stock level", key: "level", width: 13 },
    ...(seeCost ? [
      { header: "Latest cost", key: "cost", width: 14, style: { numFmt: INR } },
      { header: "Value", key: "value", width: 16, style: { numFmt: INR } },
    ] : []),
  ];
  for (const r of shown) {
    ws.addRow({
      code: r.it.code, name: r.it.name, system: SYSTEMS[r.it.system as keyof typeof SYSTEMS] ?? r.it.system, group: r.it.groupName,
      size: r.it.size ?? "", make: r.it.make ?? "", uom: r.it.uom, onHand: r.onHand, reserved: r.reserved, available: r.available,
      reorder: r.it.reorderLevel || "", level: stockLevelLabel(r), cost: r.cost, value: r.value,
    });
  }
  const total = ws.addRow({ code: `Total (${shown.length} items)`, ...(seeCost ? { value: round2(shown.reduce((s, r) => s + r.value, 0)) } : {}) });
  total.font = { bold: true };
  styleHeader(ws);
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

  await audit(db, user.id, "export", "stock", null, { rows: shown.length, q: f.q ?? null, system: f.system || null, low: f.low, all: f.all });
  const suffix = f.low ? "-low" : f.all ? "-all-items" : "";
  return xlsxResponse(wb, `stock${suffix}-${today}.xlsx`);
}
