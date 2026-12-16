/**
 * Tally one-way pull, closing stock and the 30-minute schedule endpoint. Maintainer: Sirah Digital.
 * Run: npx vitest run tests/tally-pull-stock.test.ts
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";

// getDb and runTallySync keep their real behaviour unless a route test overrides them
vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return { ...actual, getDb: vi.fn(actual.getDb) };
});
vi.mock("@/lib/tally/sync", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tally/sync")>();
  return { ...actual, runTallySync: vi.fn(actual.runTallySync) };
});

const SECRET = "test-tally-sync-secret-0123456789";
process.env.TALLY_SYNC_SECRET = SECRET;

import type { DB } from "@/db";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { todayIST } from "@/lib/format";
import { stockOnHand } from "@/lib/stock";
import { loadTallyConfig, saveTallyConfig } from "@/lib/tally/config";
import { runTallySync } from "@/lib/tally/sync";
import { STOCK_NOTE, parseSignedQty, pullStock } from "@/lib/tally/pull/stock";
import type { PullCtx, Transport } from "@/lib/tally/pull/types";
import { requestKind, tallyDate, xmlEscape } from "@/lib/tally/xml";
import { GET, POST } from "@/app/api/integrations/tally/pull/route";
import { freshSeededDb, type TestDb } from "./integration/helpers";

type Row = { name: string; uom: string; qty: string; value?: string; rate?: string };

const stockXml = (rows: Row[]) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC></DESC><DATA><COLLECTION>${rows.map((r) =>
  `<STOCKITEM NAME="${xmlEscape(r.name)}" RESERVEDNAME=""><BASEUNITS>${xmlEscape(r.uom)}</BASEUNITS><CLOSINGBALANCE>${r.qty}</CLOSINGBALANCE>`
  + `<CLOSINGVALUE>${r.value ?? ""}</CLOSINGVALUE><CLOSINGRATE>${r.rate ?? ""}</CLOSINGRATE></STOCKITEM>`).join("")}</COLLECTION></DATA></BODY></ENVELOPE>`;

async function makeCtx(db: DB, send: Transport, o: { dryRun?: boolean; deadline?: number } = {}): Promise<PullCtx> {
  return {
    db, cfg: await loadTallyConfig(db), send, companyState: "Tamil Nadu", dryRun: !!o.dryRun, scope: "changes",
    deadline: o.deadline ?? Date.now() + 60_000, today: todayIST(),
    counts: { pushed: {}, skipped: 0, failed: 0, pulled: { receipts: 0, applied: 0, amount: 0, alreadyIn: 0, unmatched: 0 }, pulledDocs: {}, warnings: 0, balances: null },
    errors: [], plan: [],
    // a high watermark: the stock pull must ignore it and still read every item
    state: { alterIds: { stock: 999_999, items: 999_999 } },
    cache: new Map(),
  };
}

describe("parseSignedQty", () => {
  it("keeps the sign and the unit", () => {
    expect(parseSignedQty(" 120 Nos")).toEqual({ qty: 120, uom: "Nos" });
    expect(parseSignedQty("-5 Nos")).toEqual({ qty: -5, uom: "Nos" });
    expect(parseSignedQty("(-)5 Nos")).toEqual({ qty: -5, uom: "Nos" });
    expect(parseSignedQty("1,250.500 Mtr")).toEqual({ qty: 1250.5, uom: "Mtr" });
    expect(parseSignedQty("10 Box = 100 Nos")).toEqual({ qty: 10, uom: "Box" });
    expect(parseSignedQty("")).toEqual({ qty: 0, uom: "" });
  });
});

describe("stock pull against a fake Tally", () => {
  let t: TestDb;
  const NEW_ITEM = "Tally Only Hose Reel Drum";
  const items: { id: number; name: string; uom: string; onHand: number }[] = [];
  const sent: string[] = [];
  let send: Transport;

  const tallyMoves = () => t.db.select().from(schema.stockMovements)
    .where(and(eq(schema.stockMovements.refType, "tally"), eq(schema.stockMovements.type, "adjust")));

  beforeAll(async () => {
    t = await freshSeededDb();
    const codes = ["FA-SDA-RAV", "FA-HDA-RAV", "FA-MDA-RAV"];
    const rows = await t.db.select({ id: schema.items.id, name: schema.items.name, uom: schema.items.uom, code: schema.items.code }).from(schema.items);
    const picked = codes.map((c) => rows.find((r) => r.code === c)!);
    const oh = await stockOnHand(t.db, picked.map((p) => p.id));
    for (const p of picked) items.push({ id: p.id, name: p.name, uom: p.uom, onHand: oh.get(p.id) ?? 0 });
    const [a, b, c] = items;
    // A: 5 more in Tally at ₹450; B: the same; C: negative in Tally; plus an item the CRM does not have yet
    const reply = stockXml([
      { name: a.name, uom: a.uom, qty: ` ${a.onHand + 5} ${a.uom}`, value: (-(a.onHand + 5) * 450).toFixed(2), rate: `450.00/${a.uom}` },
      { name: b.name, uom: b.uom, qty: ` ${b.onHand} ${b.uom}`, value: (-b.onHand * 300).toFixed(2), rate: `300.00/${b.uom}` },
      { name: c.name, uom: c.uom, qty: `-2 ${c.uom}` },
      { name: NEW_ITEM, uom: "Mtr", qty: " 7 Mtr", value: "-700.00", rate: "100.00/Mtr" },
    ]);
    send = async (xml) => { sent.push(xml); return reply; };
  });
  afterAll(async () => { await t?.close(); });

  it("asks Tally for every stock item's closing balance as of today (read only)", async () => {
    sent.length = 0;
    await pullStock(await makeCtx(t.db, send, { dryRun: true }));
    expect(sent).toHaveLength(1);
    const xml = sent[0];
    expect(requestKind(xml).kind).toBe("export");
    expect(xml).toContain("<ID>LBE Pull Stock</ID>");
    expect(xml).toContain("<TYPE>StockItem</TYPE>");
    expect(xml).toMatch(/<FETCH>NAME, BASEUNITS, CLOSINGBALANCE, CLOSINGVALUE, CLOSINGRATE<\/FETCH>/);
    expect(xml).toContain(`<SVTODATE>${tallyDate(todayIST())}</SVTODATE>`);
    expect(xml).not.toMatch(/ALTERID/i);
  });

  it("preview lists the adjustments and writes nothing", async () => {
    const before = { links: (await t.db.select().from(schema.tallyLinks)).length, items: (await t.db.select().from(schema.items)).length };
    const ctx = await makeCtx(t.db, send, { dryRun: true });
    await pullStock(ctx);
    expect(ctx.counts.pulledDocs?.stock).toMatchObject({ read: 4, updated: 3, unchanged: 1, failed: 0 });
    const adjusts = ctx.plan.filter((p) => p.entityType === "item" && p.action === "pull_update");
    expect(adjusts.map((p) => p.label).sort()).toEqual([items[0].name, items[2].name, NEW_ITEM].sort());
    expect(adjusts.find((p) => p.label === NEW_ITEM)?.entityId).toBeNull();
    expect(ctx.plan.some((p) => p.label === NEW_ITEM && p.action === "pull_create")).toBe(true);
    expect(await tallyMoves()).toHaveLength(0);
    expect((await t.db.select().from(schema.tallyLinks)).length).toBe(before.links);
    expect((await t.db.select().from(schema.items)).length).toBe(before.items);
  });

  it("stops cleanly without writing when the time is up", async () => {
    const ctx = await makeCtx(t.db, send, { deadline: Date.now() - 1 });
    await pullStock(ctx);
    expect(ctx.counts.stoppedEarly).toBe(true);
    expect(await tallyMoves()).toHaveLength(0);
  });

  it("adjusts the items that differ by the right qty and adds a new Tally item", async () => {
    const ctx = await makeCtx(t.db, send);
    await pullStock(ctx);
    expect(ctx.counts.pulledDocs?.stock).toMatchObject({ read: 4, updated: 3, unchanged: 1, failed: 0 });
    expect(ctx.counts.pulledDocs?.items?.created).toBe(1);
    const [a, b, c] = items;
    const moves = await tallyMoves();
    expect(moves).toHaveLength(3);
    const ma = moves.find((m) => m.itemId === a.id)!;
    expect(ma).toMatchObject({ qty: 5, rate: 450, type: "adjust", refType: "tally", date: todayIST(), notes: STOCK_NOTE });
    expect(moves.find((m) => m.itemId === b.id)).toBeUndefined();
    const mc = moves.find((m) => m.itemId === c.id)!;
    expect(mc.qty).toBeCloseTo(-2 - c.onHand, 6);
    expect(mc.rate).toBe(0);
    // negative stock is copied, with a warning
    expect(ctx.errors.some((e) => e.level === "warning" && e.label === c.name && /negative/i.test(e.message))).toBe(true);

    const [created] = await t.db.select().from(schema.items).where(sql`lower(${schema.items.name}) = ${NEW_ITEM.toLowerCase()}`);
    expect(created).toMatchObject({ uom: "Mtr", groupName: "From Tally" });
    expect(moves.find((m) => m.itemId === created.id)).toMatchObject({ qty: 7, rate: 100 });
    const [link] = await t.db.select().from(schema.tallyLinks)
      .where(and(eq(schema.tallyLinks.entityType, "item"), eq(schema.tallyLinks.entityId, created.id)));
    expect(link?.tallyName).toBe(NEW_ITEM);

    // the CRM stock on hand now equals Tally's closing stock
    const oh = await stockOnHand(t.db, [a.id, b.id, c.id, created.id]);
    expect(oh.get(a.id)).toBeCloseTo(a.onHand + 5, 6);
    expect(oh.get(b.id) ?? 0).toBeCloseTo(b.onHand, 6);
    expect(oh.get(c.id)).toBeCloseTo(-2, 6);
    expect(oh.get(created.id)).toBeCloseTo(7, 6);
    const audits = await t.db.select().from(schema.auditLog)
      .where(and(eq(schema.auditLog.entityType, "stock_movement"), eq(schema.auditLog.entityId, ma.id)));
    expect(audits).toHaveLength(1);
  });

  it("changes nothing when the same closing stock is pulled again", async () => {
    const ctx = await makeCtx(t.db, send);
    await pullStock(ctx);
    expect(ctx.counts.pulledDocs?.stock).toMatchObject({ read: 4, updated: 0, unchanged: 4, failed: 0 });
    expect(ctx.counts.pulledDocs?.items?.created ?? 0).toBe(0);
    expect(await tallyMoves()).toHaveLength(3);
  });
});

describe("stock pull against the demo Tally (simulator)", () => {
  it("adjusts exactly one item on the first run and nothing on the second", async () => {
    const t = await freshSeededDb();
    try {
      const { SIM_STOCK_DELTA, SIM_STOCK_SAMPLE } = await import("@/lib/tally/pull/sim-stock");
      const cfg = await loadTallyConfig(t.db);
      expect(cfg).toMatchObject({ enabled: true, mode: "demo" });
      // only the stock step, so this test does not depend on the other pull modules
      const pull = Object.fromEntries(Object.keys(cfg.pull).map((k) => [k, k === "stock"])) as typeof cfg.pull;
      await saveTallyConfig(t.db, { ...cfg, pull });

      const first = await runTallySync(t.db, { trigger: "manual" });
      expect(first.counts.pulledDocs?.stock).toMatchObject({ read: SIM_STOCK_SAMPLE, updated: 1, unchanged: SIM_STOCK_SAMPLE - 1, failed: 0 });
      const moves = await t.db.select().from(schema.stockMovements).where(eq(schema.stockMovements.refType, "tally"));
      expect(moves).toHaveLength(1);
      expect(moves[0].qty).toBeCloseTo(SIM_STOCK_DELTA, 6);
      expect(first.summary).toMatch(/stock levels: 1 changed/);

      const second = await runTallySync(t.db, { trigger: "manual" });
      expect(second.counts.pulledDocs?.stock).toMatchObject({ read: SIM_STOCK_SAMPLE, updated: 0, unchanged: SIM_STOCK_SAMPLE });
      expect(await t.db.select().from(schema.stockMovements).where(eq(schema.stockMovements.refType, "tally"))).toHaveLength(1);
    } finally {
      await t.close();
    }
  });
});

describe("30-minute schedule endpoint /api/integrations/tally/pull", () => {
  let t: TestDb;
  const URL_ = "http://localhost/api/integrations/tally/pull";
  const call = (method: "GET" | "POST", auth?: string, query = "") =>
    (method === "GET" ? GET : POST)(new NextRequest(URL_ + query, { method, headers: auth ? { authorization: auth } : {} }));
  const at = (iso: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso)); };
  const ok = { runId: 42, status: "ok" as const, summary: "From Tally: stock levels: 1 changed", counts: { pushed: {}, skipped: 0, failed: 0, pulled: { receipts: 0, applied: 0, amount: 0, alreadyIn: 0, unmatched: 0 }, warnings: 0 }, errors: [] };

  beforeAll(async () => {
    t = await freshSeededDb();
    vi.mocked(getDb).mockResolvedValue(t.db);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(runTallySync).mockClear();
    process.env.TALLY_SYNC_SECRET = SECRET;
  });
  afterAll(async () => { await t?.close(); });

  it("answers 401 without the secret, with a wrong one, and while no secret is set", async () => {
    at("2026-12-16T06:30:00Z");
    expect((await call("POST")).status).toBe(401);
    expect((await call("POST", "Bearer wrong")).status).toBe(401);
    expect((await call("GET", `Bearer ${SECRET}x`)).status).toBe(401);
    expect((await call("POST", SECRET)).status).toBe(401);
    delete process.env.TALLY_SYNC_SECRET;
    expect((await call("POST", "Bearer ")).status).toBe(401);
    expect((await call("POST", "Bearer undefined")).status).toBe(401);
    expect(runTallySync).not.toHaveBeenCalled();
  });

  it("skips outside office hours (09:00 to 20:00 IST)", async () => {
    for (const iso of ["2026-12-16T02:30:00Z" /* 08:00 IST */, "2026-12-16T15:00:00Z" /* 20:30 IST */, "2026-12-16T20:00:00Z" /* 01:30 IST */]) {
      at(iso);
      const res = await call("POST", `Bearer ${SECRET}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ skipped: "outside office hours" });
    }
    expect(runTallySync).not.toHaveBeenCalled();
  });

  it("runs a sync inside office hours, by GET or POST", async () => {
    for (const method of ["POST", "GET"] as const) {
      at("2026-12-16T06:30:00Z"); // 12:00 IST
      vi.mocked(runTallySync).mockResolvedValueOnce(ok);
      const res = await call(method, `Bearer ${SECRET}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, status: "ok", summary: ok.summary, runId: 42 });
    }
    expect(runTallySync).toHaveBeenCalledTimes(2);
    expect(runTallySync).toHaveBeenCalledWith(t.db, { trigger: "schedule", budgetMs: 45_000 });
  });

  it("runs outside office hours with ?force=1", async () => {
    at("2026-12-16T17:00:00Z"); // 22:30 IST
    vi.mocked(runTallySync).mockResolvedValueOnce(ok);
    const res = await call("POST", `Bearer ${SECRET}`, "?force=1");
    expect(await res.json()).toMatchObject({ ok: true, runId: 42 });
    expect(runTallySync).toHaveBeenCalledTimes(1);
  });

  it("never returns error details", async () => {
    at("2026-12-16T06:30:00Z");
    vi.mocked(runTallySync).mockRejectedValueOnce(new Error("connection string postgres://user:hunter2@db"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call("POST", `Bearer ${SECRET}`);
    err.mockRestore();
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toMatch(/hunter2|postgres/);
    expect(JSON.parse(text)).toEqual({ ok: false, error: "Tally sync failed" });
  });

  it("does not run while Tally sync is turned off", async () => {
    at("2026-12-16T06:30:00Z");
    await saveTallyConfig(t.db, { ...(await loadTallyConfig(t.db)), enabled: false });
    const res = await call("POST", `Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect((await res.json()).skipped).toMatch(/turned off/);
    expect(runTallySync).not.toHaveBeenCalled();
  });
});
