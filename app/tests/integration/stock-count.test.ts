/**
 * Physical stock count import against a real database: the workbook is read (title row, header), rows are matched,
 * applying posts adjustments / opening stock dated the count date, applying again posts nothing, new items are created
 * when chosen, a tampered choice is refused, and people without stock write access are refused.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { and, eq, like } from "drizzle-orm";
import { auditLog, items, stockMovements, users } from "@/db/schema";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
const jar = new Map<string, string>();
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: () => {} }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

let adminId: number;
const ids: Record<string, number> = {};

beforeAll(async () => {
  t = await freshSeededDb();
  adminId = (await t.db.select({ id: users.id }).from(users).where(eq(users.email, "admin@lbe.demo")))[0].id;
  const add = async (key: string, v: Partial<typeof items.$inferInsert>) => {
    const [r] = await t.db.insert(items).values({ code: `ZZ-${key}`, name: `Zq ${key}`, system: "spares", groupName: "Test", ...v }).returning({ id: items.id });
    ids[key] = r.id;
  };
  await add("moved", { name: "Zq counted widget 6KG", make: "Acme", listPrice: 100 });
  await add("fresh", { name: "Zq never moved gauge" });
  await add("twinA", { name: "Zq twin hose", make: "Brand A" });
  await add("twinB", { name: "Zq twin hose", make: "Brand B" });
  await add("coded", { name: "Zq part by code" });
  // the widget: 10 in on 1 Jan, 3 issued on 1 Jun
  await t.db.insert(stockMovements).values([
    { itemId: ids.moved, qty: 10, type: "opening", rate: 100, date: "2026-01-01" },
    { itemId: ids.moved, qty: -3, type: "adjust", rate: 100, date: "2026-06-01" },
  ]);
});
afterAll(async () => { await t?.close(); });

async function workbook(rows: (string | number | null)[][]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("STOCK REPORT ");
  ws.addRow(["STOCK DETAILS TEST", null, null, null, null]);
  ws.mergeCells("A1:E1");
  ws.addRow(["S.No.", "Item Description", "Make", " Stock Qty", " UOM"]);
  for (const r of rows) ws.addRow(r);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

const FILE_ROWS: (string | number | null)[][] = [
  [1, "ZQ COUNTED WIDGET 6 KG", "ACME", 8, "NOS"],
  [2, "Zq never moved gauge", null, 5, "NOS"],
  [3, "Zq twin hose", null, 4, "MTRS"],
  [4, "Zq brand new thing", "Newco", 7, "PCS"],
  [5, "Zq brand new thing", "Newco", 2, "PCS"],
  [6, "Zq skipped new thing", null, 1, "NOS"],
];

const movesOf = (itemId: number) => t.db.select().from(stockMovements).where(eq(stockMovements.itemId, itemId));
const countMoves = () => scalar(t.client, "select count(*) from stock_movements where ref_type = 'stock_count'");

describe("stock count import (library)", () => {
  it("reads the workbook and previews matches and differences on the count date", async () => {
    const { readStockCountWorkbook, previewStockCount } = await import("@/lib/stock-count-server");
    const parsed = await readStockCountWorkbook("count.xlsx", await workbook(FILE_ROWS));
    expect(parsed.rows).toHaveLength(6);
    expect(parsed.rows[0]).toMatchObject({ rowNo: 3, description: "ZQ COUNTED WIDGET 6 KG", make: "ACME", qty: 8, uom: "Nos" });
    const p = await previewStockCount(t.db, parsed.rows, "2026-03-01");
    const by = (n: number) => p.rows.find((r) => r.rowNo === n)!;
    // on 1 Mar the widget had 10 (the June issue is later): 8 counted -> -2
    expect(by(3)).toMatchObject({ status: "matched", diff: -2, movement: "adjust" });
    expect(by(3).item).toMatchObject({ id: ids.moved, onHand: 10, current: 7 });
    expect(by(4)).toMatchObject({ status: "matched", diff: 5, movement: "opening" });
    expect(by(5)).toMatchObject({ status: "ambiguous" });
    expect(by(5).candidates.map((c) => c.id).sort()).toEqual([ids.twinA, ids.twinB].sort());
    expect(by(6)).toMatchObject({ status: "new", diff: 9, sameAs: [7] });
    expect(by(7)).toMatchObject({ status: "new", diff: null, sameAs: [6] });
    expect(p.counts).toMatchObject({ matched: 2, new: 3, ambiguous: 1, laterMoves: 1 });
    await expect(readStockCountWorkbook("count.xls", new Uint8Array([1, 2, 3]))).rejects.toThrow(/\.xlsx/);
    await expect(readStockCountWorkbook("count.xlsx", new Uint8Array([1, 2, 3, 4, 5]))).rejects.toThrow(/not a valid \.xlsx/);
  });

  it("applies adjustments, opening stock and new items in one go, and a second apply posts nothing", async () => {
    const { readStockCountWorkbook, applyStockCount } = await import("@/lib/stock-count-server");
    const parsed = await readStockCountWorkbook("count.xlsx", await workbook(FILE_ROWS));
    const choice = (rowNo: number) => (rowNo === 5 ? ids.twinB : rowNo === 8 ? "skip" : rowNo === 6 || rowNo === 7 ? "create" : "auto");
    const rows = parsed.rows.map((r) => ({ ...r, choice: choice(r.rowNo) as "auto" | "create" | "skip" | number }));
    const before = await scalar(t.client, "select count(*) from stock_movements");
    const r = await applyStockCount(t.db, adminId, { date: "2026-03-01", fileName: "count.xlsx", rows, canCreate: true });
    expect(r).toMatchObject({ created: 1, adjusted: 1, opening: 3, unchanged: 0, skipped: 1 });
    expect(await scalar(t.client, "select count(*) from stock_movements")).toBe(before + 4);

    const widget = await movesOf(ids.moved);
    const adj = widget.find((m) => m.refType === "stock_count")!;
    expect(adj).toMatchObject({ qty: -2, type: "adjust", date: "2026-03-01", rate: 100, createdBy: adminId });
    expect(adj.notes).toMatch(/^Physical stock count/);
    // the past movements are untouched; stock today = count on 1 Mar less the June issue
    expect(widget.filter((m) => m.refType !== "stock_count").map((m) => m.qty)).toEqual([10, -3]);
    expect(widget.reduce((s, m) => s + m.qty, 0)).toBe(5);

    expect((await movesOf(ids.fresh)).map((m) => [m.type, m.qty])).toEqual([["opening", 5]]);
    expect((await movesOf(ids.twinB)).map((m) => [m.type, m.qty])).toEqual([["opening", 4]]);
    expect(await movesOf(ids.twinA)).toEqual([]);

    const made = await t.db.select().from(items).where(eq(items.name, "Zq brand new thing"));
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ make: "Newco", uom: "Pcs", groupName: "Stock count", listPrice: null, lastPurchaseRate: null, supplierPrice: null });
    expect(made[0].code).toMatch(/^ITM-\d{5}$/);
    expect((await movesOf(made[0].id)).map((m) => [m.type, m.qty])).toEqual([["opening", 9]]);
    expect(await t.db.select().from(items).where(eq(items.name, "Zq skipped new thing"))).toEqual([]);
    const [log] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "stock_count"), eq(auditLog.userId, adminId)));
    expect(log.action).toBe("import");

    // the same file again: every difference is now 0
    const moves = await countMoves();
    const again = await applyStockCount(t.db, adminId, { date: "2026-03-01", fileName: "count.xlsx", rows, canCreate: true });
    expect(again).toMatchObject({ created: 0, adjusted: 0, opening: 0, unchanged: 4 });
    expect(await countMoves()).toBe(moves);
    expect(await t.db.select().from(items).where(eq(items.name, "Zq brand new thing"))).toHaveLength(1);
  });

  it("refuses a chosen item that was not a candidate, skips new rows without item access, and rejects a future date", async () => {
    const { applyStockCount } = await import("@/lib/stock-count-server");
    const base = { sheet: "S", code: null, make: null, uom: "Nos" };
    const r = await applyStockCount(t.db, adminId, {
      date: "2026-03-02", fileName: "x.xlsx", canCreate: false,
      rows: [
        { ...base, rowNo: 3, description: "Zq twin hose", qty: 50, choice: ids.moved },
        { ...base, rowNo: 4, description: "Zq another new thing", qty: 3, choice: "create" },
        { ...base, rowNo: 5, description: "Zq stray", code: "ZZ-coded", qty: 6, choice: "auto" },
      ],
    });
    expect(r).toMatchObject({ skipped: 2, created: 0, opening: 1 });
    expect((await movesOf(ids.moved)).some((m) => m.qty === 50 || m.date === "2026-03-02")).toBe(false);
    expect((await movesOf(ids.coded)).map((m) => m.qty)).toEqual([6]);
    expect(await t.db.select().from(items).where(like(items.name, "Zq another%"))).toEqual([]);
    await expect(applyStockCount(t.db, adminId, { date: "2999-01-01", fileName: "", canCreate: true, rows: [{ ...base, rowNo: 3, description: "x", qty: 1, choice: "auto" }] }))
      .rejects.toThrow(/future/);
  });
});

describe("stock count import (server actions and access)", () => {
  async function signIn(email: string) {
    const { signSession, SESSION_COOKIE } = await import("@/lib/session");
    const { parseOverrides } = await import("@/lib/rbac");
    const [u] = await t.db.select().from(users).where(eq(users.email, email));
    jar.set(SESSION_COOKIE, await signSession({ id: u.id, name: u.name, email: u.email, role: u.role as "admin", access: parseOverrides(u.access) }, u.sessionVersion));
  }
  const fileForm = async (rows: (string | number | null)[][], date: string) => {
    const fd = new FormData();
    fd.set("file", new File([Buffer.from(await workbook(rows))], "count.xlsx"));
    fd.set("date", date);
    return fd;
  };
  const redirectOf = async (p: Promise<unknown>) => {
    try { await p; } catch (e) { return String((e as Error).message); }
    return "no redirect";
  };

  it("previews and applies through the actions for the owner, validating the posted rows", async () => {
    await signIn("admin@lbe.demo");
    const { previewStockCountAction, applyStockCountAction } = await import("@/app/(app)/stock/import-count/actions");
    const state = await previewStockCountAction({ status: "idle" }, await fileForm([[1, "Zq never moved gauge", null, 11, "NOS"]], "2026-04-01"));
    expect(state.status).toBe("ready");
    if (state.status !== "ready") return;
    expect(state.canCreate).toBe(true);
    expect(state.rows[0]).toMatchObject({ status: "matched", diff: 6, movement: "adjust" });
    const fd = new FormData();
    fd.set("date", state.date);
    fd.set("fileName", state.fileName);
    fd.set("rows", JSON.stringify(state.rows.map((r) => ({ sheet: r.sheet, rowNo: r.rowNo, code: r.code, description: r.description, make: r.make, qty: r.qty, uom: r.uom, choice: "auto" }))));
    expect(await redirectOf(applyStockCountAction(fd))).toMatch(/^REDIRECT \/stock\?ok=.*1%20adjusted/);
    expect((await movesOf(ids.fresh)).reduce((s, m) => s + m.qty, 0)).toBe(11);

    const bad = new FormData();
    bad.set("date", "2026-04-01");
    bad.set("rows", JSON.stringify([{ sheet: "S", rowNo: 3, code: null, description: "Zq never moved gauge", make: null, qty: -5, uom: "Nos", choice: "auto" }]));
    expect(await redirectOf(applyStockCountAction(bad))).toMatch(/^REDIRECT \/stock\/import-count\?err=/);
    bad.set("rows", "{not json");
    expect(decodeURIComponent(await redirectOf(applyStockCountAction(bad)))).toMatch(/preview was damaged/);
  });

  it("refuses people without stock write access, and store staff cannot add items", async () => {
    const { previewStockCountAction, applyStockCountAction } = await import("@/app/(app)/stock/import-count/actions");
    const moves = await scalar(t.client, "select count(*) from stock_movements");
    for (const email of ["sales@lbe.demo", "purchase@lbe.demo", "accounts@lbe.demo"]) {
      await signIn(email);
      const state = await previewStockCountAction({ status: "idle" }, await fileForm([[1, "Zq never moved gauge", null, 99, "NOS"]], "2026-04-02"));
      expect(state).toMatchObject({ status: "error", message: expect.stringMatching(/permission/) });
      const fd = new FormData();
      fd.set("date", "2026-04-02");
      fd.set("rows", JSON.stringify([{ sheet: "S", rowNo: 3, code: null, description: "Zq never moved gauge", make: null, qty: 99, uom: "Nos", choice: "auto" }]));
      expect(decodeURIComponent(await redirectOf(applyStockCountAction(fd)))).toMatch(/err=.*permission/);
    }
    expect(await scalar(t.client, "select count(*) from stock_movements")).toBe(moves);

    await signIn("store@lbe.demo");
    const state = await previewStockCountAction({ status: "idle" }, await fileForm([[1, "Zq store new thing", null, 2, "NOS"]], "2026-04-02"));
    expect(state).toMatchObject({ status: "ready", canCreate: false });
    const fd = new FormData();
    fd.set("date", "2026-04-02");
    fd.set("rows", JSON.stringify([{ sheet: "S", rowNo: 3, code: null, description: "Zq store new thing", make: null, qty: 2, uom: "Nos", choice: "create" }]));
    expect(decodeURIComponent(await redirectOf(applyStockCountAction(fd)))).toMatch(/1 rows skipped/);
    expect(await t.db.select().from(items).where(eq(items.name, "Zq store new thing"))).toEqual([]);
  });
});
