/**
 * v10 master BOQ, database side (see master-boq.ts for the rules). Server only.
 * - readMasterWorkbook: the uploaded master Excel -> rows (preview);
 * - applyMasterImport: update / create items and archive (active = false, never delete) the old master items; the file's
 *   part numbers become the item codes (each change audited, conflicts left unchanged);
 * - masterPickList: the price-free list the site engineer picks from;
 * - addMasterLines: picked items -> technical BOQ lines;
 * - fillMasterPrices: when the BOQ goes to Sales (engineer hand-off, picker, technical BOQ approval) lines with a master
 *   item get supply = customer price, cost = supplier price, erection = item erection rate, only where no rate is set;
 * - boqWorkbook / masterTemplateWorkbook: the per-category Excel files.
 * Maintainer: Sirah Digital.
 */
import "server-only";
import ExcelJS from "exceljs";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import type { DB } from "@/db";
import { items, quotationLines, quotations } from "@/db/schema";
import { audit } from "@/lib/audit";
import { round2, todayIST } from "@/lib/format";
import { BOQ_MAX_FILE_BYTES, BOQ_MAX_SHEETS, BOQ_MAX_UNZIPPED_BYTES, workbookBytesProblem, worksheetToGrid, type WorksheetLike } from "@/lib/boq-import";
import { approvalAfterChange, computeQuoteTotals, getPricingSettings, parseApprovalStatus } from "@/lib/pricing";
import { isQuoteLocked, quoteApprovalReasons } from "@/lib/price-controls";
import { zipInflatesWithin } from "@/app/(app)/boq-import/_lib/workbook";
import { MASTER_BOQ_TEMPLATES } from "@/db/seed-data/master-boq";
import {
  MASTER_CATEGORIES, categoryForSection, groupIntoSheets, isMasterCategory, masterCategory, masterCodeAllocator, masterKey, masterRatesFor,
  masterSection, parseMasterSheets, planMasterImport, type CategorySheet, type MasterCategoryKey, type MasterParseResult, type MasterPlan,
  type MasterRow, type SheetGrid, type SheetLine,
} from "@/lib/master-boq";

/** A problem with the uploaded file; the message is safe to show. */
export class MasterFileError extends Error {}

// ---------------------------------------------------------------- reading the upload
export async function readMasterWorkbook(name: string, bytes: Uint8Array): Promise<MasterParseResult> {
  if (!/\.xlsx$/i.test(name)) throw new MasterFileError("Upload the master as an Excel .xlsx file (File > Save As > Excel Workbook).");
  if (!bytes.length) throw new MasterFileError("The file is empty.");
  if (bytes.length > BOQ_MAX_FILE_BYTES) throw new MasterFileError("The file is larger than 8 MB. Remove pictures or extra sheets and try again.");
  const problem = workbookBytesProblem(bytes);
  if (problem) throw new MasterFileError(problem);
  if (!zipInflatesWithin(bytes, BOQ_MAX_UNZIPPED_BYTES)) throw new MasterFileError("This workbook is too large once opened. Delete unused sheets and pictures and try again.");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as unknown as ArrayBuffer);
  } catch {
    throw new MasterFileError("We could not open this workbook. It may be damaged or password protected. Save it again as .xlsx and upload it.");
  }
  const sheets: SheetGrid[] = [];
  wb.eachSheet((ws) => {
    const w = ws as unknown as WorksheetLike;
    if (sheets.length >= BOQ_MAX_SHEETS || w.state === "hidden" || w.state === "veryHidden") return;
    sheets.push({ name: ws.name.slice(0, 60), grid: worksheetToGrid(w) });
  });
  if (!sheets.length) throw new MasterFileError("This workbook has no visible sheets.");
  return parseMasterSheets(sheets);
}

// ---------------------------------------------------------------- import
async function existingForPlan(db: DB) {
  return db.select({
    id: items.id, code: items.code, name: items.name, description: items.description, make: items.make, boqCategory: items.boqCategory, active: items.active,
    supplierPrice: items.supplierPrice, customerPrice: items.customerPrice, erectionRate: items.erectionRate,
  }).from(items);
}

export async function planMasterImportFor(db: DB, rows: readonly MasterRow[], replace: boolean): Promise<MasterPlan> {
  return planMasterImport(await existingForPlan(db), rows, replace);
}

/** Applies the import in one transaction. Items are never deleted: old master items are only switched off. */
export async function applyMasterImport(db: DB, userId: number, rows: readonly MasterRow[], replace: boolean) {
  const existing = await existingForPlan(db);
  const plan = planMasterImport(existing, rows, replace);
  // every code the plan uses is reserved, so an MB- code is never one of the file's part numbers
  const nextCode = masterCodeAllocator([
    ...existing.map((e) => e.code), ...plan.updates.flatMap((u) => (u.newCode ? [u.newCode] : [])), ...plan.creates.flatMap((r) => (r.code ? [r.code] : [])),
  ]);
  const codeChanges = plan.updates.filter((u) => u.newCode);
  await db.transaction(async (tx) => {
    for (const u of plan.updates) {
      const r = u.row;
      await tx.update(items).set({
        ...(u.newCode ? { code: u.newCode } : {}),
        name: r.name, description: r.description, make: r.make, uom: r.uom, groupName: r.groupName, boqCategory: r.category, boqSort: r.sort, active: true,
        ...(r.supplierPrice != null ? { supplierPrice: r.supplierPrice } : {}),
        ...(r.customerPrice != null ? { customerPrice: r.customerPrice } : {}),
        ...(r.erectionRate != null ? { erectionRate: r.erectionRate } : {}),
      }).where(eq(items.id, u.id));
    }
    for (const r of plan.creates) {
      const cat = masterCategory(r.category)!;
      await tx.insert(items).values({
        // the plan keeps a part number only when no other item has it
        code: r.code ?? nextCode(r.category),
        name: r.name, description: r.description, make: r.make, uom: r.uom, system: cat.system, groupName: r.groupName,
        boqCategory: r.category, boqSort: r.sort, supplierPrice: r.supplierPrice, customerPrice: r.customerPrice,
        // rule 1 falls back to the list price when there is no purchase yet
        listPrice: r.supplierPrice, erectionRate: r.erectionRate ?? 0,
      });
    }
    if (plan.archives.length) await tx.update(items).set({ active: false }).where(inArray(items.id, plan.archives.map((a) => a.id)));
  });
  const result = {
    created: plan.creates.length, updated: plan.updates.length, archived: plan.archives.length, priceChanges: plan.updates.filter((u) => u.priceChanged).length,
    partNos: codeChanges.length, partNoConflicts: plan.codeConflicts.length,
  };
  await audit(db, userId, "update", "item", null, { masterBoqImport: { ...result, replace, categories: [...new Set(rows.map((r) => r.category))] } });
  for (const u of codeChanges) await audit(db, userId, "update", "item", u.id, { masterBoqPartNo: { sheet: u.row.sheet, row: u.row.rowNo } }, { code: [u.code, u.newCode] });
  return { ...result, codeConflicts: plan.codeConflicts };
}

// ---------------------------------------------------------------- the engineer's picker (no prices, ever)
export type MasterPickItem = { id: number; name: string; description: string; make: string | null; uom: string; category: MasterCategoryKey; group: string };

export async function masterPickList(db: DB): Promise<MasterPickItem[]> {
  const rows = await db.select({
    id: items.id, name: items.name, description: items.description, make: items.make, uom: items.uom, category: items.boqCategory, group: items.groupName,
  }).from(items).where(and(eq(items.active, true), isNotNull(items.boqCategory))).orderBy(asc(items.boqCategory), asc(items.boqSort), asc(items.id));
  return rows.filter((r) => isMasterCategory(r.category)).map((r) => ({ ...r, description: r.description || r.name, category: r.category as MasterCategoryKey }));
}

/** Adds picked master items to the BOQ (after the existing lines), numbered A.1, A.2 ... per category. Rates stay 0 here. */
export async function addMasterLines(db: DB, quotationId: number, picks: readonly { itemId: number; qty: number }[]) {
  const ids = [...new Set(picks.map((p) => p.itemId))];
  if (!ids.length) return 0;
  const found = await db.select().from(items).where(and(inArray(items.id, ids), eq(items.active, true), isNotNull(items.boqCategory)));
  const byId = new Map(found.map((i) => [i.id, i]));
  const lines = await db.select({ sortOrder: quotationLines.sortOrder, boqRef: quotationLines.boqRef }).from(quotationLines).where(eq(quotationLines.quotationId, quotationId));
  let sort = lines.reduce((m, l) => Math.max(m, l.sortOrder), 0);
  const lastRef = new Map<string, number>();
  for (const l of lines) {
    const m = /^([A-Z])\.(\d+)$/.exec(l.boqRef ?? "");
    if (m) lastRef.set(m[1], Math.max(lastRef.get(m[1]) ?? 0, Number(m[2])));
  }
  const rows: (typeof quotationLines.$inferInsert)[] = [];
  for (const p of picks) {
    const it = byId.get(p.itemId);
    if (!it) throw new Error("That item is no longer in the master list. Reload the page and pick again");
    const cat = masterCategory(it.boqCategory)!;
    const n = (lastRef.get(cat.letter) ?? 0) + 1;
    lastRef.set(cat.letter, n);
    rows.push({
      quotationId, sortOrder: ++sort, boqRef: `${cat.letter}.${n}`, section: masterSection(cat), itemId: it.id,
      description: it.description || it.name, qty: round2(p.qty), uom: it.uom, costRate: 0, supplyRate: 0, erectionRate: 0, hsn: it.hsn,
    });
  }
  if (rows.length) await db.insert(quotationLines).values(rows);
  return rows.length;
}

// ---------------------------------------------------------------- price fetch
/**
 * Fills master prices into the quotation's lines that have none yet (see masterRatesFor), links lines without an item
 * whose description is exactly one master item's description, and works out the totals again. Issued (locked)
 * quotations are left alone. Returns how many lines got a rate.
 */
export async function fillMasterPrices(db: DB, quotationId: number, userId?: number | null): Promise<{ filled: number; linked: number }> {
  const [q] = await db.select().from(quotations).where(eq(quotations.id, quotationId));
  if (!q || isQuoteLocked(q)) return { filled: 0, linked: 0 };
  const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, quotationId));
  if (!lines.length) return { filled: 0, linked: 0 };

  // lines brought in from a Master BOQ category template carry no item: link them when the description matches one master item
  const master = await db.select({ id: items.id, name: items.name, description: items.description, make: items.make })
    .from(items).where(and(eq(items.active, true), isNotNull(items.boqCategory)));
  const byDesc = new Map<string, number[]>();
  for (const m of master) {
    const k = masterKey(m.description || m.name, null);
    byDesc.set(k, [...(byDesc.get(k) ?? []), m.id]);
  }
  const links = new Map<number, number>();
  for (const l of lines) {
    if (l.itemId != null) continue;
    const hit = byDesc.get(masterKey(l.description, null));
    if (hit?.length === 1) links.set(l.id, hit[0]);
  }
  const working = lines.map((l) => (links.has(l.id) ? { ...l, itemId: links.get(l.id)! } : l));
  const itemIds = [...new Set(working.map((l) => l.itemId).filter((v): v is number => v != null))];
  if (!itemIds.length) return { filled: 0, linked: 0 };
  const priced = await db.select({ id: items.id, supplierPrice: items.supplierPrice, customerPrice: items.customerPrice, erectionRate: items.erectionRate })
    .from(items).where(inArray(items.id, itemIds));
  const patches = masterRatesFor(working, new Map(priced.map((p) => [p.id, p])));
  if (!patches.length && !links.size) return { filled: 0, linked: 0 };

  const today = todayIST();
  const after = working.map((l) => {
    const p = patches.find((x) => x.id === l.id);
    return p ? { ...l, ...p, ...(p.costRate != null ? { costDate: today, costVendorId: null } : {}) } : l;
  });
  const t = computeQuoteTotals(after, q.discountPct, q.gstPct);
  const pricing = await getPricingSettings(db);
  const needs = quoteApprovalReasons(after, pricing, q).length > 0;
  const prev = parseApprovalStatus(q.approvalStatus);
  const next = approvalAfterChange(prev, needs);
  const approvalPatch = next === prev ? {} : next === "pending"
    ? { approvalStatus: next, approvalRequestedAt: new Date(), approvalRequestedBy: userId ?? null, approvedBy: null, approvedAt: null, approvalNote: "Master prices filled in, needs approval" }
    : { approvalStatus: next, approvedBy: null, approvedAt: null };
  await db.transaction(async (tx) => {
    for (const l of after) {
      const p = patches.find((x) => x.id === l.id);
      const link = links.get(l.id);
      if (!p && link == null) continue;
      await tx.update(quotationLines).set({
        ...(link != null ? { itemId: link } : {}),
        ...(p?.supplyRate != null ? { supplyRate: p.supplyRate } : {}),
        ...(p?.costRate != null ? { costRate: p.costRate, costSource: "list", costDate: today, costVendorId: null } : {}),
        ...(p?.erectionRate != null ? { erectionRate: p.erectionRate } : {}),
      }).where(eq(quotationLines.id, l.id));
    }
    await tx.update(quotations).set({ subtotalSupply: t.supply, subtotalErection: t.erection, costTotal: t.cost, taxAmount: t.tax, grandTotal: t.grand, ...approvalPatch })
      .where(eq(quotations.id, quotationId));
  });
  if (userId) await audit(db, userId, "update", "quotation", quotationId, { masterPricesFilled: patches.length, masterItemsLinked: links.size });
  return { filled: patches.length, linked: links.size };
}

// ---------------------------------------------------------------- per-category sheets (export)
let tplSections: Map<string, MasterCategoryKey> | null = null;
/** Sections of the seeded Master BOQ templates ("A - Pumps And Accessories") -> category, for lines without an item. */
export function templateSectionMap(): Map<string, MasterCategoryKey> {
  if (tplSections) return tplSections;
  const m = new Map<string, MasterCategoryKey>();
  for (const t of MASTER_BOQ_TEMPLATES) {
    const cat = MASTER_CATEGORIES.find((c) => c.templateKey === t.key);
    if (!cat) continue;
    for (const l of t.lines) if (l.section && !m.has(l.section.trim().toLowerCase())) m.set(l.section.trim().toLowerCase(), cat.key);
  }
  tplSections = m;
  return m;
}

export async function boqSheetsFor(db: DB, quotationId: number): Promise<CategorySheet[]> {
  const rows = await db.select({ l: quotationLines, make: items.make, category: items.boqCategory }).from(quotationLines)
    .leftJoin(items, eq(items.id, quotationLines.itemId)).where(eq(quotationLines.quotationId, quotationId))
    .orderBy(asc(quotationLines.sortOrder), asc(quotationLines.id));
  const map = templateSectionMap();
  const lines: SheetLine[] = rows.map(({ l, make, category }) => ({
    description: l.description, make: make ?? null, uom: l.uom, qty: Number(l.qty), supplyRate: Number(l.supplyRate), erectionRate: Number(l.erectionRate),
    category: isMasterCategory(category) ? category : categoryForSection(l.section, map),
  }));
  return groupIntoSheets(lines);
}

const RED = "FFAD1A16";
const thin = { style: "thin" as const, color: { argb: "FF999999" } };
const box = { top: thin, left: thin, bottom: thin, right: thin };
const money = "#,##,##0.00";

/**
 * The BOQ as the client's master layout: SUMMARY (sub-heads with supply and erection amounts and GRAND TOTAL) and one
 * sheet per category (S.NO, MATERIAL DESCRIPTION, MAKE, UNIT, TOTAL QTY, SUPPLY rate/amount, ERECTION rate/amount).
 * With `prices` false (site engineer, technical copy) no rate or amount is written anywhere in the file.
 */
export async function boqWorkbook(sheets: readonly CategorySheet[], opts: { prices: boolean; title: string; subtitle?: string | null }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "LBE CRM";
  wb.created = new Date();
  const heading = (ws: ExcelJS.Worksheet, text: string, width: number) => {
    ws.mergeCells(1, 1, 1, width);
    const c = ws.getCell(1, 1);
    c.value = text;
    c.font = { bold: true, size: 13 };
    c.alignment = { horizontal: "center" };
    if (opts.subtitle) {
      ws.mergeCells(2, 1, 2, width);
      ws.getCell(2, 1).value = opts.subtitle;
      ws.getCell(2, 1).alignment = { horizontal: "center" };
    }
  };
  const styleHead = (row: ExcelJS.Row, from: number, to: number) => {
    for (let c = from; c <= to; c++) {
      const cell = row.getCell(c);
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: RED } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = box;
    }
  };

  // SUMMARY
  const sum = wb.addWorksheet("SUMMARY");
  const sw = opts.prices ? 5 : 3;
  heading(sum, `${opts.title}: SUMMARY`, sw);
  const sh = sum.getRow(4);
  sh.values = opts.prices ? ["S.NO", "DESCRIPTION", "SUPPLY AMOUNT", "ERECTION AMOUNT", "TOTAL AMOUNT"] : ["S.NO", "DESCRIPTION", "NO. OF ITEMS"];
  styleHead(sh, 1, sw);
  let r = 5;
  for (const s of sheets) {
    const row = sum.getRow(r++);
    row.values = opts.prices ? [s.letter, s.label.toUpperCase(), s.supplyTotal, s.erectionTotal, round2(s.supplyTotal + s.erectionTotal)] : [s.letter, s.label.toUpperCase(), s.lines.length];
    for (let c = 1; c <= sw; c++) row.getCell(c).border = box;
  }
  if (opts.prices) {
    const supply = round2(sheets.reduce((a, s) => a + s.supplyTotal, 0));
    const erection = round2(sheets.reduce((a, s) => a + s.erectionTotal, 0));
    const g = sum.getRow(r);
    g.values = ["", "GRAND TOTAL", supply, erection, round2(supply + erection)];
    g.font = { bold: true };
    for (let c = 1; c <= sw; c++) g.getCell(c).border = box;
    for (const c of [3, 4, 5]) sum.getColumn(c).numFmt = money;
  }
  sum.getColumn(1).width = 7;
  sum.getColumn(2).width = 40;
  for (let c = 3; c <= sw; c++) sum.getColumn(c).width = 18;

  // one sheet per category
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.sheet.slice(0, 31));
    const w = opts.prices ? 9 : 5;
    heading(ws, `${s.letter} - ${s.label.toUpperCase()}`, w);
    const h1 = ws.getRow(4);
    const h2 = ws.getRow(5);
    h1.values = opts.prices
      ? ["S.NO", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "TOTAL QTY", "SUPPLY", "", "ERECTION", ""]
      : ["S.NO", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "TOTAL QTY"];
    if (opts.prices) {
      h2.values = ["", "", "", "", "", "RATE", "AMOUNT", "RATE", "AMOUNT"];
      for (let c = 1; c <= 5; c++) ws.mergeCells(4, c, 5, c);
      ws.mergeCells(4, 6, 4, 7);
      ws.mergeCells(4, 8, 4, 9);
      styleHead(h2, 1, w);
    }
    styleHead(h1, 1, w);
    let rr = opts.prices ? 6 : 5;
    for (const l of s.lines) {
      const row = ws.getRow(rr++);
      row.values = opts.prices
        ? [l.sno, l.description, l.make ?? "", l.uom, l.qty, l.supplyRate, l.supplyAmount, l.erectionRate, l.erectionAmount]
        : [l.sno, l.description, l.make ?? "", l.uom, l.qty];
      row.alignment = { vertical: "top", wrapText: true };
      for (let c = 1; c <= w; c++) row.getCell(c).border = box;
    }
    if (opts.prices) {
      const t = ws.getRow(rr);
      t.values = ["", "TOTAL", "", "", "", "", s.supplyTotal, "", s.erectionTotal];
      t.font = { bold: true };
      for (let c = 1; c <= w; c++) t.getCell(c).border = box;
      for (const c of [6, 7, 8, 9]) ws.getColumn(c).numFmt = money;
    }
    ws.getColumn(1).width = 7;
    ws.getColumn(2).width = 70;
    ws.getColumn(3).width = 16;
    ws.getColumn(4).width = 8;
    ws.getColumn(5).width = 11;
    for (let c = 6; c <= w; c++) ws.getColumn(c).width = 14;
    ws.views = [{ state: "frozen", ySplit: opts.prices ? 5 : 4 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * The master template: SUMMARY plus one sheet per category with S.NO, PART NO. (the item code; the client types their
 * own part numbers here), MATERIAL DESCRIPTION, MAKE, UNIT, SUPPLIER PRICE, CUSTOMER PRICE, ERECTION RATE. Prefilled with the current master items (with their prices; only item
 * master editors download it), or, before the first import, with the descriptions of the seeded Master BOQ.
 */
export async function masterTemplateWorkbook(db: DB): Promise<Buffer> {
  const current = await db.select().from(items).where(and(eq(items.active, true), isNotNull(items.boqCategory))).orderBy(asc(items.boqSort), asc(items.id));
  const wb = new ExcelJS.Workbook();
  wb.creator = "LBE CRM";
  const sum = wb.addWorksheet("SUMMARY");
  sum.addRow(["S.NO", "DESCRIPTION", "SHEET"]);
  for (const c of MASTER_CATEGORIES) sum.addRow([c.letter, c.label.toUpperCase(), c.sheet]);
  sum.addRow([]);
  sum.addRow(["", "One sheet per category. Keep the header row. PART NO. = your part number for the item (it becomes the item code used in stock and on prints). SUPPLIER PRICE = our buying price; CUSTOMER PRICE = the supply rate quoted to the customer. Each pump size (LPM) is its own row."]);
  sum.getRow(1).font = { bold: true };
  sum.getColumn(2).width = 60;
  const head = ["S.NO", "PART NO.", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "SUPPLIER PRICE", "CUSTOMER PRICE", "ERECTION RATE"];
  for (const c of MASTER_CATEGORIES) {
    const ws = wb.addWorksheet(c.sheet);
    const h = ws.addRow(head);
    h.font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: RED } };
    const mine = current.filter((i) => i.boqCategory === c.key);
    if (mine.length) {
      mine.forEach((i, n) => ws.addRow([n + 1, i.code, i.description || i.name, i.make ?? "", i.uom, i.supplierPrice ?? null, i.customerPrice ?? null, i.erectionRate || null]));
    } else {
      const tpl = MASTER_BOQ_TEMPLATES.find((t) => t.key === c.templateKey);
      (tpl?.lines ?? []).forEach((l, n) => ws.addRow([n + 1, "", l.description, "", l.uom, null, null, null]));
    }
    ws.getColumn(1).width = 6;
    ws.getColumn(2).width = 14;
    ws.getColumn(3).width = 80;
    ws.getColumn(3).alignment = { wrapText: true, vertical: "top" };
    for (const col of [4, 5, 6, 7, 8]) ws.getColumn(col).width = 15;
    for (const col of [6, 7, 8]) ws.getColumn(col).numFmt = money;
    ws.views = [{ state: "frozen", ySplit: 1 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
