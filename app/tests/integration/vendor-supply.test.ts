/**
 * v10 vendor supply (meeting 31 Dec 2026): categories a vendor supplies, the price list Excel upload, and the purchase
 * advisor listing every vendor that supplies an item. Fictional data only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { and, eq } from "drizzle-orm";
import { auditLog, items, users, vendorCategories, vendorItems, vendors } from "@/db/schema";
import { todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import type { PriceListPreviewState } from "@/app/(app)/vendors/_lib/price-list-types";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "crm.example.in" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/", useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams(),
}));

const { addVendorCategory, removeVendorCategory, previewPriceList, applyPriceListAction } = await import("@/app/(app)/vendors/supply-actions");
const { GET: priceListTemplate } = await import("@/app/(app)/vendors/[id]/price-list/route");
const { vendorAdvice } = await import("@/lib/advisor");
const { parsePriceListGrid, categoryVendorsForItems } = await import("@/lib/purchasing");
const { default: VendorPage } = await import("@/app/(app)/vendors/[id]/page");

/** Resolves async server components so renderToStaticMarkup can print them (same as print-pages.test). */
async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveTree));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === "function") {
    let out: unknown;
    try { out = (el.type as (p: unknown) => unknown)(el.props); } catch { return el; }
    if (out instanceof Promise) return resolveTree(await out as ReactNode);
    if (isValidElement(out) || Array.isArray(out) || out == null || typeof out !== "object") return resolveTree(out as ReactNode);
  }
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(el.props)) props[k] = isValidElement(v) || Array.isArray(v) ? await resolveTree(v as ReactNode) : v;
  return createElement(el.type, { ...props, key: el.key });
}
async function renderVendor(id: number, tab?: string): Promise<string> {
  const el = await VendorPage({ params: Promise.resolve({ id: String(id) }), searchParams: Promise.resolve(tab ? { tab } : {}) });
  return renderToStaticMarkup(await resolveTree(el) as ReactElement);
}

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

let pipeVendor: number, valveVendor: number;
const item: Record<string, number> = {};

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select().from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: admin.name, email: admin.email };
  [{ id: pipeVendor }] = await t.db.insert(vendors).values({ name: "QA Pipe Traders" }).returning({ id: vendors.id });
  [{ id: valveVendor }] = await t.db.insert(vendors).values({ name: "QA Valve House" }).returning({ id: vendors.id });
  const rows = [
    { code: "QA-GI-25", name: "QA GI pipe 25 NB", groupName: "QA Pipe GI", uom: "Mtr" },
    { code: "QA-GI-40", name: "QA GI pipe 40 NB", groupName: "QA Pipe GI", uom: "Mtr" },
    { code: "QA-MS-50", name: "QA MS pipe 50 NB (Heavy)", groupName: "QA Pipe MS", uom: "Mtr" },
    { code: "QA-TW-1", name: "QA Twin valve", groupName: "QA Valve", uom: "Nos" },
    { code: "QA-TW-2", name: "QA Twin valve", groupName: "QA Valve", uom: "Nos" },
  ];
  for (const r of rows) {
    const [x] = await t.db.insert(items).values({ ...r, system: "hydrant_sprinkler" }).returning({ id: items.id });
    item[r.code] = x.id;
  }
});
afterAll(async () => { await t?.close(); });

describe("vendor categories", () => {
  it("a category makes the vendor a suggestion for an item with no history, after vendors with rates", async () => {
    const before = await vendorAdvice(t.db, [item["QA-GI-25"]], { showCost: true });
    expect(before.get(item["QA-GI-25"])!.options).toEqual([]);

    const ok = await redirectOf(addVendorCategory(pipeVendor, form({ category: "group|QA Pipe GI", note: "GI and MS" })));
    expect(ok).toContain("?ok=");
    expect(ok).toContain("2 items");
    const [row] = await t.db.select().from(vendorCategories).where(eq(vendorCategories.vendorId, pipeVendor));
    expect(row).toMatchObject({ kind: "group", value: "QA Pipe GI", note: "GI and MS" });
    const audits = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "vendor_category"), eq(auditLog.entityId, pipeVendor)));
    expect(audits.map((a) => a.action)).toContain("create");

    // same category in other capitals, or one with no items, is refused
    expect(await redirectOf(addVendorCategory(pipeVendor, form({ category: "group|qa pipe gi" })))).toContain("already has that category");
    expect(await redirectOf(addVendorCategory(pipeVendor, form({ category: "group|QA Nothing here" })))).toContain("No items are in this category");
    expect(await redirectOf(addVendorCategory(pipeVendor, form({ category: "colour|Red" })))).toContain("Choose a category");

    const adv = (await vendorAdvice(t.db, [item["QA-GI-25"]], { showCost: false })).get(item["QA-GI-25"])!;
    expect(adv.noHistory).toBe(true);
    expect(adv.options).toHaveLength(1);
    expect(adv.options[0]).toMatchObject({ vendorId: pipeVendor, source: "category", categories: ["QA Pipe GI"], refRate: null, rank: 1 });
    expect(adv.options[0].reason).toContain("Supplies QA Pipe GI (category)");

    // a vendor with a rate for the item comes first; the category-only vendor follows
    await t.db.insert(vendorItems).values({ vendorId: valveVendor, itemId: item["QA-GI-25"], lastRate: 260, lastDate: todayIST() });
    const ranked = (await vendorAdvice(t.db, [item["QA-GI-25"]], { showCost: true })).get(item["QA-GI-25"])!.options;
    expect(ranked.map((o) => [o.vendorId, o.source, o.rank])).toEqual([[valveVendor, "price_list", 1], [pipeVendor, "category", 2]]);
    expect(ranked[0].refRate).toBe(260);
  });

  it("matches BOQ categories and systems too (ignoring case)", async () => {
    await t.db.update(items).set({ boqCategory: "hydrant" }).where(eq(items.id, item["QA-TW-1"]));
    expect(await redirectOf(addVendorCategory(valveVendor, form({ category: "boq|hydrant" })))).toContain("?ok=");
    const byItem = await categoryVendorsForItems(t.db, [item["QA-TW-1"], item["QA-TW-2"]]);
    expect(byItem.get(item["QA-TW-1"])?.find((v) => v.vendorId === valveVendor)?.labels).toEqual(["Hydrant system"]);
    expect(byItem.get(item["QA-TW-2"])?.find((v) => v.vendorId === valveVendor)).toBeUndefined();
    await t.db.insert(vendorCategories).values({ vendorId: valveVendor, kind: "system", value: "HYDRANT_SPRINKLER" });
    const again = await categoryVendorsForItems(t.db, [item["QA-TW-2"]]);
    expect(again.get(item["QA-TW-2"])?.find((v) => v.vendorId === valveVendor)?.labels).toEqual(["Hydrant & Sprinkler"]);
    // a group name typed with extra spaces still matches
    await t.db.update(items).set({ groupName: " QA  Valve " }).where(eq(items.id, item["QA-TW-2"]));
    await t.db.insert(vendorCategories).values({ vendorId: pipeVendor, kind: "group", value: "qa valve" });
    const spaced = await categoryVendorsForItems(t.db, [item["QA-TW-1"], item["QA-TW-2"]]);
    expect(spaced.get(item["QA-TW-2"])?.find((v) => v.vendorId === pipeVendor)?.labels).toEqual(["qa valve"]);
    expect(spaced.get(item["QA-TW-1"])?.find((v) => v.vendorId === pipeVendor)?.labels).toEqual(["qa valve"]);
    await t.db.delete(vendorCategories).where(and(eq(vendorCategories.vendorId, pipeVendor), eq(vendorCategories.value, "qa valve")));
  });

  it("removing the category removes the suggestion", async () => {
    const [row] = await t.db.select().from(vendorCategories).where(eq(vendorCategories.vendorId, pipeVendor));
    expect(await redirectOf(removeVendorCategory(pipeVendor, row.id))).toContain("removed");
    const opts = (await vendorAdvice(t.db, [item["QA-GI-25"]], { showCost: true })).get(item["QA-GI-25"])!.options;
    expect(opts.map((o) => o.vendorId)).not.toContain(pipeVendor);
    const audits = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "vendor_category"), eq(auditLog.entityId, pipeVendor)));
    expect(audits.map((a) => a.action)).toContain("delete");
  });
});

describe("price list upload", () => {
  async function xlsx(rows: (string | number | null)[][]): Promise<File> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Rates");
    ws.addRow(["QA Pipe Traders price list"]);
    ws.addRow(["Part No.", "Description", "UOM", "Rate (₹)", "Lead time days"]);
    for (const r of rows) ws.addRow(r);
    const buf = await wb.xlsx.writeBuffer();
    return new File([new Uint8Array(buf as ArrayBuffer)], "qa-rates.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  it("matches by code and by description, reports unmatched rows, then saves the rates", async () => {
    const file = await xlsx([
      ["qa-gi-40", "anything", "Mtr", 300, 5],
      [null, "QA  MS pipe 50 NB heavy", "Mtr", "1,250.50", null],
      [null, "QA Twin valve", "Nos", 90, null],
      ["NOPE-1", "Not in our master", "Nos", 5, null],
      ["QA-GI-25", "no rate here", "Mtr", null, null],
    ]);
    const fd = new FormData();
    fd.set("file", file);
    const state = await previewPriceList(pipeVendor, { status: "idle" }, fd) as Extract<PriceListPreviewState, { status: "ready" }>;
    expect(state.status).toBe("ready");
    expect(state.matched.map((m) => [m.code, m.by, m.rate, m.leadTimeDays])).toEqual([
      ["QA-GI-40", "code", 300, 5],
      ["QA-MS-50", "description", 1250.5, null],
    ]);
    expect(state.unmatched.map((u) => u.rowNo)).toEqual([5, 6]);
    expect(state.unmatched[0].reason).toContain("2 items");
    expect(state.problems).toHaveLength(1);
    expect(state.problems[0]).toContain("Row 7");

    // nothing saved by the preview
    expect(await t.db.select().from(vendorItems).where(eq(vendorItems.vendorId, pipeVendor))).toEqual([]);

    const rows = JSON.stringify(state.matched.map((m) => ({ itemId: m.itemId, rate: m.rate, leadTimeDays: m.leadTimeDays })));
    const ok = await redirectOf(applyPriceListAction(pipeVendor, form({ rows, fileName: state.fileName, useForQuotes: "on" })));
    expect(ok).toContain("Price list saved: 2 rates, 2 now used for new quotations");
    const saved = await t.db.select().from(vendorItems).where(eq(vendorItems.vendorId, pipeVendor));
    const byItem = new Map(saved.map((s) => [s.itemId, s]));
    expect(byItem.get(item["QA-GI-40"])).toMatchObject({ lastRate: 300, lastDate: todayIST(), leadTimeDays: 5 });
    expect(byItem.get(item["QA-MS-50"])).toMatchObject({ lastRate: 1250.5, lastDate: todayIST(), leadTimeDays: null });
    const [gi40] = await t.db.select().from(items).where(eq(items.id, item["QA-GI-40"]));
    expect(gi40).toMatchObject({ lastPurchaseRate: 300, lastPurchaseVendorId: pipeVendor });

    // upload again: rate updated, a blank lead time keeps the saved one
    const again = JSON.stringify([{ itemId: item["QA-GI-40"], rate: 310, leadTimeDays: null }]);
    expect(await redirectOf(applyPriceListAction(pipeVendor, form({ rows: again })))).toContain("Price list saved: 1 rate");
    const [vi] = await t.db.select().from(vendorItems).where(and(eq(vendorItems.vendorId, pipeVendor), eq(vendorItems.itemId, item["QA-GI-40"])));
    expect(vi).toMatchObject({ lastRate: 310, leadTimeDays: 5 });

    // the advisor shows the uploaded rate
    const opt = (await vendorAdvice(t.db, [item["QA-GI-40"]], { showCost: true })).get(item["QA-GI-40"])!.options.find((o) => o.vendorId === pipeVendor)!;
    expect(opt).toMatchObject({ source: "price_list", refRate: 310 });
  });

  it("refuses a damaged preview and an empty list", async () => {
    expect(await redirectOf(applyPriceListAction(pipeVendor, form({ rows: "{oops" })))).toContain("The preview was damaged");
    expect(await redirectOf(applyPriceListAction(pipeVendor, form({ rows: "[]" })))).toContain("Nothing to save");
  });

  it("explains a file without a heading row", async () => {
    expect(parsePriceListGrid([["hello", "world"], [1, 2]]).problems[0]).toContain("heading row");
    const fd = new FormData();
    fd.set("file", new File(["just,some,words\n1,2,3\n"], "list.csv", { type: "text/csv" }));
    const s = await previewPriceList(pipeVendor, { status: "idle" }, fd);
    expect(s).toMatchObject({ status: "error" });
    const bad = new FormData();
    bad.set("file", new File(["x"], "list.pdf", { type: "application/pdf" }));
    expect(await previewPriceList(pipeVendor, { status: "idle" }, bad)).toMatchObject({ status: "error", message: expect.stringContaining("Excel") });
  });

  it("the template lists the vendor's items in the upload columns, and reads back", async () => {
    const res = await priceListTemplate(new Request("http://x/vendors/1/price-list"), { params: Promise.resolve({ id: String(pipeVendor) }) });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    const ws = wb.getWorksheet("Price list")!;
    expect(ws.getRow(1).values).toEqual([undefined, "Item code", "Description", "UOM", "Rate", "Lead time days"]);
    const codes: string[] = [];
    ws.eachRow((r, n) => { if (n > 1) codes.push(String(r.getCell(1).value)); });
    expect(codes.sort()).toEqual(["QA-GI-40", "QA-MS-50"]);
  });
});

describe("vendor page", () => {
  it("shows the categories with item counts, the add form, and the upload tab", async () => {
    await t.db.insert(vendorCategories).values({ vendorId: pipeVendor, kind: "group", value: "QA Pipe MS", note: "MS only" });
    const html = await renderVendor(pipeVendor);
    expect(html).toContain("Categories this vendor supplies");
    expect(html).toContain("QA Pipe MS");
    expect(html).toContain("Item group · 1 item");
    expect(html).toContain("MS only");
    expect(html).toContain('data-help="vendor-category-pick"');
    expect(html).toContain("Upload price list");
    const up = await renderVendor(pipeVendor, "upload");
    expect(up).toContain("Upload price list (Excel)");
    expect(up).toContain(`/vendors/${pipeVendor}/price-list`);
  });
});
