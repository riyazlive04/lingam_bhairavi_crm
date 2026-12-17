import ExcelJS from "exceljs";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { boqTemplateLines, boqTemplates, customers, items, vendors } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { canWriteArea } from "@/lib/rbac";
import { todayIST } from "@/lib/format";
import { MASTER_SPECS, isMasterKind, type MasterKind } from "@/lib/master-import";

export const dynamic = "force-dynamic";

/**
 * GET /settings/imports/template?kind=items[&data=1]: an Excel file in the import's own columns: blank with one
 * example row, or (data=1) every saved record so it can be edited and imported back. The data sheet comes first,
 * because the import reads the first sheet; a second sheet explains the columns. Admin only.
 */
export async function GET(req: Request) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  if (!canWriteArea(user, "settings", "imports")) return new Response("Forbidden", { status: 403 });
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  if (!isMasterKind(kind)) return new Response("Unknown import", { status: 400 });
  const withData = url.searchParams.get("data") === "1";
  const spec = MASTER_SPECS[kind];

  const wb = new ExcelJS.Workbook();
  wb.creator = "LBE CRM";
  const ws = wb.addWorksheet(spec.title.slice(0, 31));
  ws.columns = spec.cols.map((c) => ({ header: c.label, key: c.key, width: Math.max(12, Math.min(40, c.label.length + 6)) }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  const rows = withData ? await currentRows(kind) : [Object.fromEntries(spec.cols.map((c) => [c.key, c.example]))];
  for (const r of rows) ws.addRow(r);

  const help = wb.addWorksheet("How to fill");
  help.columns = [{ header: "Column", width: 24 }, { header: "Notes", width: 90 }];
  help.getRow(1).font = { bold: true };
  help.addRow(["Matching", spec.matchHint]);
  help.addRow(["Safety", "Blank cells never clear what is saved. Nothing is deleted. Check the preview before pressing Import."]);
  for (const c of spec.cols) help.addRow([c.label, [c.required ? "Required." : c.requiredNew ? "Needed for a new record." : "", c.hint].filter(Boolean).join(" ")]);

  const buf = await wb.xlsx.writeBuffer();
  const name = `lbe-${kind}-${withData ? "current" : "template"}-${todayIST()}.xlsx`;
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}

async function currentRows(kind: MasterKind): Promise<Record<string, unknown>[]> {
  const db = await getDb();
  if (kind === "customers") {
    const rows = await db.select().from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name));
    return rows.map((r) => ({ ...r }));
  }
  if (kind === "vendors") {
    const rows = await db.select().from(vendors).where(eq(vendors.active, true)).orderBy(asc(vendors.name));
    return rows.map((r) => ({ ...r, systems: (r.systems ?? []).join(", ") }));
  }
  if (kind === "items") {
    const rows = await db.select().from(items).where(eq(items.active, true)).orderBy(asc(items.system), asc(items.groupName), asc(items.name));
    return rows.map((r) => ({ ...r, volatilePrice: r.volatilePrice ? "Yes" : "No" }));
  }
  const rows = await db.select({
    template: boqTemplates.name, system: boqTemplates.system, section: boqTemplateLines.section, boqRef: boqTemplateLines.boqRef,
    description: boqTemplateLines.description, itemCode: items.code, uom: boqTemplateLines.uom, defaultQty: boqTemplateLines.defaultQty,
  }).from(boqTemplateLines)
    .innerJoin(boqTemplates, eq(boqTemplates.id, boqTemplateLines.templateId))
    .leftJoin(items, eq(items.id, boqTemplateLines.itemId))
    .where(eq(boqTemplates.active, true))
    .orderBy(asc(boqTemplates.name), asc(boqTemplateLines.sortOrder));
  return rows;
}
