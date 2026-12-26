/**
 * v10 master BOQ end to end against PGlite: import the client-shaped master Excel (preview, apply, replace = archive not
 * delete), the engineer picks master items (no prices reach him), prices are fetched for Sales on hand-off and on
 * technical BOQ approval without overwriting Sales' rates, and the Excel export has one sheet per category + SUMMARY.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { and, eq, isNotNull } from "drizzle-orm";
import { customers, items, quotationLines, quotations, salesOrderLines, salesOrders, users } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role, number>> = {};
const as = (role: Role) => { session = { id: ids[role]!, role, name: role, email: `${role}@lbe.demo` }; };

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({
  getSession: async () => session,
  requireUser: async () => session,
  requireWrite: async (m: string) => {
    const { canWrite } = await import("@/lib/rbac");
    if (!canWrite(session.role, m as never)) throw new Error("You do not have permission for this action");
    return session;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const importActions = await import("@/app/(app)/items/master-import/actions");
const pick = await import("@/app/(app)/quotations/master-pick-actions");
const docs = await import("@/app/(app)/quotations/document-actions");
const server = await import("@/lib/master-boq-server");
const sheetsRoute = await import("@/app/(app)/tech-boq/[id]/sheets/route");
const templateRoute = await import("@/app/(app)/items/master-template/route");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

/** A master workbook shaped like the client's: SUMMARY + PUMP + HYDRANT, two-row header on HYDRANT. */
async function masterXlsx(opts: { pumps: [string, number, number][]; withHydrant?: boolean }): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const sum = wb.addWorksheet("SUMMARY");
  sum.addRow(["S.NO", "DESCRIPTION", "SUPPLY AMOUNT", "ERECTION AMOUNT"]);
  sum.addRow(["A", "PUMP HOUSE", 0, 0]);
  const pump = wb.addWorksheet("PUMP");
  pump.addRow(["S.NO", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "SUPPLIER PRICE", "CUSTOMER PRICE", "ERECTION RATE"]);
  opts.pumps.forEach(([d, sup, cust], i) => pump.addRow([i + 1, d, "Kirloskar", "Nos", sup, cust, 12000]));
  if (opts.withHydrant !== false) {
    const h = wb.addWorksheet("HYDRANT");
    h.addRow(["S.NO", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "TOTAL QTY", "SUPPLY", null, "ERECTION", null, "SUPPLIER PRICE"]);
    h.addRow([null, null, null, null, null, "RATE", "AMOUNT", "RATE", "AMOUNT", null]);
    h.mergeCells("F1:G1");
    h.mergeCells("H1:I1");
    h.addRow([1, "Landing valve 63 mm single headed", "Newage", "Nos", 0, 5200, 0, 600, 0, 3900]);
    h.addRow([2, "Hose reel drum 30 m", "Newage", "Nos", 0, 7800, 0, 900, 0, 6100]);
  }
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return new File([new Uint8Array(buf)], "MASTER BOQ.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

const form = (o: Record<string, string | number | boolean | File | (string | number)[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) {
    if (Array.isArray(v)) v.forEach((x) => f.append(k, String(x)));
    else if (v instanceof File) f.set(k, v);
    else if (v !== false) f.set(k, v === true ? "on" : String(v));
  }
  return f;
};

async function previewAndApply(file: File, replace: boolean) {
  const st = await importActions.previewMasterImport({ status: "idle" }, form({ file, replace }));
  if (st.status !== "ready") throw new Error(`preview failed: ${JSON.stringify(st)}`);
  const msg = await redirectOf(importActions.applyMasterImportAction(form({ rows: JSON.stringify(st.rows.map(({ action: _a, ...r }) => { void _a; return r; })), replace })));
  return { st, msg };
}

async function readXlsx(res: Response) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as unknown as ArrayBuffer);
  return wb;
}
const allText = (wb: ExcelJS.Workbook) => {
  const out: (string | number)[] = [];
  wb.eachSheet((ws) => ws.eachRow((r) => r.eachCell((c) => { if (c.value != null) out.push(c.value as string | number); })));
  return out;
};

let qid = 0;
beforeAll(async () => {
  t = await freshSeededDb();
  for (const r of await t.db.select({ id: users.id, role: users.role }).from(users)) ids[r.role as Role] ??= r.id;
  const [cust] = await t.db.insert(customers).values({ name: "Master BOQ Test Client", type: "customer" }).returning({ id: customers.id });
  const [q] = await t.db.insert(quotations).values({
    number: "LBE/Q/TEST/MB01", customerId: cust.id, status: "draft", quoteDate: "2026-12-26", markupPct: 40, discountPct: 0, gstPct: 18,
  }).returning({ id: quotations.id });
  qid = q.id;
});
afterAll(async () => { await t?.close(); });

describe("master BOQ import", () => {
  it("is for item master editors only", async () => {
    as("sales");
    const st = await importActions.previewMasterImport({ status: "idle" }, form({ file: await masterXlsx({ pumps: [["Pump A", 1, 2]] }) }));
    expect(st).toMatchObject({ status: "error", message: expect.stringMatching(/permission/i) });
    as("engineer");
    expect((await templateRoute.GET()).status).toBe(403);
  });

  it("previews, then applies: one item per pump size with supplier and customer price", async () => {
    as("admin");
    const { st, msg } = await previewAndApply(await masterXlsx({ pumps: [["Main hydrant pump 2280 LPM at 70 MWC", 180000, 240000], ["Main hydrant pump 1680 LPM at 70 MWC", 150000, 205000]] }), true);
    if (st.status !== "ready") throw new Error();
    expect(st.counts).toMatchObject({ create: 4, update: 0 });
    expect(st.sheets.find((s) => s.name === "SUMMARY")?.category).toBeNull();
    expect(msg).toMatch(/Master BOQ imported: 4 new/);
    const master = await t.db.select().from(items).where(isNotNull(items.boqCategory));
    const p2280 = master.find((i) => i.name.includes("2280"))!;
    expect(p2280).toMatchObject({ boqCategory: "pump", supplierPrice: 180000, customerPrice: 240000, erectionRate: 12000, make: "Kirloskar", active: true });
    expect(p2280.code).toMatch(/^MB-PUMP-\d{3}$/);
    const lv = master.find((i) => i.name.startsWith("Landing valve"))!;
    // two-row header: SUPPLY RATE is the customer price, the SUPPLIER PRICE column the supplier price
    expect(lv).toMatchObject({ boqCategory: "hydrant", customerPrice: 5200, supplierPrice: 3900, erectionRate: 600 });
  });

  it("the template download carries the current master with both prices", async () => {
    as("admin");
    const res = await templateRoute.GET();
    expect(res.status).toBe(200);
    const wb = await readXlsx(res);
    expect(wb.worksheets.map((w) => w.name)).toEqual(expect.arrayContaining(["SUMMARY", "PUMP", "HYDRANT", "SPRINKLER"]));
    const pump = wb.getWorksheet("PUMP")!;
    expect(pump.getRow(1).values).toEqual(expect.arrayContaining(["SUPPLIER PRICE", "CUSTOMER PRICE"]));
    expect(allText(wb)).toEqual(expect.arrayContaining([240000, 180000]));
  });

  it("replace archives old master items (even ones used on an order) and never deletes", async () => {
    as("admin");
    const [p1680] = await t.db.select().from(items).where(and(eq(items.boqCategory, "pump"), eq(items.customerPrice, 205000)));
    // the 1680 LPM pump is on a customer order: it must stay intact
    const [cust] = await t.db.select({ id: customers.id }).from(customers).limit(1);
    const [so] = await t.db.insert(salesOrders).values({ number: "LBE/SO/TEST/MB1", customerId: cust.id, orderDate: "2026-12-26" } as typeof salesOrders.$inferInsert).returning({ id: salesOrders.id });
    await t.db.insert(salesOrderLines).values({ orderId: so.id, sortOrder: 1, itemId: p1680.id, description: p1680.name, qty: 1, uom: "Nos", rate: 205000 } as typeof salesOrderLines.$inferInsert);
    const before = (await t.db.select({ id: items.id }).from(items)).length;

    // new master: the 2280 pump with a new price, a 450 LPM pump, no 1680; only the PUMP sheet
    const { st, msg } = await previewAndApply(await masterXlsx({ pumps: [["Main hydrant pump 2280 LPM at 70 MWC", 185000, 250000], ["Main hydrant pump 450 LPM at 70 MWC", 60000, 85000]], withHydrant: false }), true);
    if (st.status !== "ready") throw new Error();
    expect(st.counts).toMatchObject({ create: 1, update: 1, priceChanges: 1, archive: 1 });
    expect(msg).toMatch(/1 old items archived/);
    const after = await t.db.select().from(items);
    expect(after.length).toBe(before + 1); // nothing deleted
    expect(after.find((i) => i.id === p1680.id)).toMatchObject({ active: false, customerPrice: 205000 });
    expect(after.find((i) => i.name.includes("2280") && i.boqCategory === "pump")).toMatchObject({ customerPrice: 250000, supplierPrice: 185000, active: true });
    // the hydrant sheet was not in the file: its items stay active
    expect(after.filter((i) => i.boqCategory === "hydrant").every((i) => i.active)).toBe(true);
    const [line] = await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, so.id));
    expect(line.itemId).toBe(p1680.id);
  });
});

describe("engineer picks from the master; Sales gets the prices", () => {
  it("the pick list carries no price field", async () => {
    const list = await server.masterPickList(t.db);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((i) => i.category === "pump" || i.category === "hydrant")).toBe(true);
    for (const i of list) expect(Object.keys(i).sort()).toEqual(["category", "description", "group", "id", "make", "name", "uom"]);
    expect(list.some((i) => i.name.includes("1680"))).toBe(false); // archived items are not offered
  });

  it("engineer adds master items: description, make and unit from the item, rates filled for Sales only", async () => {
    const list = await server.masterPickList(t.db);
    const p2280 = list.find((i) => i.name.includes("2280"))!;
    const lv = list.find((i) => i.name.startsWith("Landing valve"))!;
    as("engineer");
    const st = await pick.addMasterItemsToBoq(null, form({ id: qid, item: [p2280.id, lv.id], [`qty_${p2280.id}`]: 2, [`qty_${lv.id}`]: "" }));
    expect(st.err).toBeUndefined();
    expect(st.ok).toMatch(/2 master items added/);
    expect(JSON.stringify(st)).not.toMatch(/250000|185000|5200|3900/);
    const lines = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, qid));
    const lp = lines.find((l) => l.itemId === p2280.id)!;
    expect(lp).toMatchObject({ qty: 2, uom: "Nos", boqRef: "A.1", section: "A - Pump house", supplyRate: 250000, costRate: 185000, costSource: "list", erectionRate: 12000 });
    expect(lines.find((l) => l.itemId === lv.id)).toMatchObject({ qty: 1, boqRef: "B.1", supplyRate: 5200, costRate: 3900, erectionRate: 600 });
    const [q] = await t.db.select().from(quotations).where(eq(quotations.id, qid));
    expect(q.subtotalSupply).toBe(2 * 250000 + 5200);
  });

  it("the technical BOQ page data for the engineer stays price-free", async () => {
    const { loadOfferDocument } = await import("@/app/(app)/quotations/_lib/offer-document");
    const doc = await loadOfferDocument(t.db, qid);
    // the page maps lines to this shape before rendering (tech-boq/[id]/page.tsx)
    const pageLines = doc!.lines.map((l) => ({ id: l.id, boqRef: l.boqRef, description: l.description, qty: l.qty, uom: l.uom, remarks: l.remarks, specToConfirm: l.specToConfirm }));
    expect(JSON.stringify(pageLines)).not.toMatch(/250000|185000/);
  });

  it("an item added later is priced on technical BOQ approval; Sales' own rates are never overwritten", async () => {
    as("admin");
    const [p450] = await t.db.select().from(items).where(and(eq(items.boqCategory, "pump"), eq(items.customerPrice, 85000)));
    const lines = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, qid));
    const lv = lines.find((l) => l.boqRef === "B.1")!;
    // Sales re-prices the landing valve; then a 450 LPM line is added without rates and flagged as spec to confirm
    await t.db.update(quotationLines).set({ supplyRate: 5500 }).where(eq(quotationLines.id, lv.id));
    await t.db.insert(quotationLines).values({ quotationId: qid, sortOrder: 9, itemId: p450.id, description: p450.description ?? p450.name, qty: 1, uom: "Nos", specToConfirm: true });
    await t.db.update(quotations).set({ techBoqStatus: "pending" }).where(eq(quotations.id, qid));
    as("engineer");
    expect(await redirectOf(docs.decideTechBoq(form({ quotationId: qid, decision: "approve" })))).toContain("Technical BOQ approved");
    const after = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, qid));
    expect(after.find((l) => l.itemId === p450.id)).toMatchObject({ supplyRate: 85000, costRate: 60000 });
    expect(after.find((l) => l.id === lv.id)!.supplyRate).toBe(5500);
  });

  it("links a Master BOQ category line (no item) by its exact description and prices it", async () => {
    const [hr] = await t.db.select().from(items).where(eq(items.name, "Hose reel drum 30 m"));
    const [l] = await t.db.insert(quotationLines).values({ quotationId: qid, sortOrder: 10, itemId: null, description: "HOSE REEL DRUM 30 M", qty: 3, uom: "Nos" }).returning();
    const r = await server.fillMasterPrices(t.db, qid, ids.admin);
    expect(r.linked).toBe(1);
    const [after] = await t.db.select().from(quotationLines).where(eq(quotationLines.id, l.id));
    expect(after).toMatchObject({ itemId: hr.id, supplyRate: 7800, costRate: 6100, erectionRate: 900 });
  });
});

describe("Excel export with one sheet per category", () => {
  const get = () => sheetsRoute.GET(new Request(`http://x/tech-boq/${qid}/sheets`), { params: Promise.resolve({ id: String(qid) }) });

  it("Sales gets SUMMARY with supply / erection amounts and GRAND TOTAL, and a sheet per category with rates", async () => {
    as("sales");
    const res = await get();
    expect(res.status).toBe(200);
    const wb = await readXlsx(res);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["SUMMARY", "PUMP", "HYDRANT"]);
    const sum = wb.getWorksheet("SUMMARY")!;
    const vals = allText(wb);
    expect(vals).toEqual(expect.arrayContaining(["GRAND TOTAL", "PUMP HOUSE", "HYDRANT SYSTEM", "SUPPLY AMOUNT", "ERECTION AMOUNT"]));
    const pumpRow = sum.getRow(5).values as (string | number)[];
    expect(pumpRow.slice(1, 4)).toEqual(["A", "PUMP HOUSE", 2 * 250000 + 85000]);
    const pump = wb.getWorksheet("PUMP")!;
    expect(pump.getRow(4).values).toEqual(expect.arrayContaining(["S.NO", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "TOTAL QTY", "SUPPLY", "ERECTION"]));
    expect(pump.getRow(5).values).toEqual(expect.arrayContaining(["RATE", "AMOUNT"]));
    expect(vals).toEqual(expect.arrayContaining([250000, 500000, "Kirloskar"]));
    // cost (supplier price) is never in the customer-facing BOQ file
    expect(vals).not.toContain(185000);
  });

  it("the site engineer gets the same sheets without a single rate or amount", async () => {
    as("engineer");
    const res = await get();
    expect(res.status).toBe(200);
    const wb = await readXlsx(res);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["SUMMARY", "PUMP", "HYDRANT"]);
    const vals = allText(wb);
    for (const v of [250000, 185000, 85000, 60000, 5500, 5200, 7800, 12000, 600, 900, "RATE", "AMOUNT", "GRAND TOTAL"]) expect(vals).not.toContain(v);
    expect(vals).toEqual(expect.arrayContaining(["MATERIAL DESCRIPTION", "TOTAL QTY", "Kirloskar"]));
  });

  it("?prices=0 gives Sales the technical copy", async () => {
    as("sales");
    const res = await sheetsRoute.GET(new Request(`http://x/tech-boq/${qid}/sheets?prices=0`), { params: Promise.resolve({ id: String(qid) }) });
    expect(allText(await readXlsx(res))).not.toContain(250000);
  });
});
