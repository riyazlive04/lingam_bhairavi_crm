/**
 * v6 Tally to CRM import against the demo Tally: masters, opening balances, sales, purchases, payments and receipts
 * come in once; a second run copies nothing again; nothing is ever written to Tally in "Tally to CRM sync";
 * a preview writes nothing; unticked kinds stay out; 2-way sync never sends imported records back.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import * as schema from "@/db/schema";
import { addDays, todayIST } from "@/lib/format";
import { autoRunDue } from "@/lib/tally/agent";
import { loadTallyConfig, saveTallyConfig, type TallyConfig } from "@/lib/tally/config";
import { IMPORT_STATE_KEY, gstSlab, loadImportState, loadWindowDays, saveWindowDays, voucherWindows } from "@/lib/tally/import";
import { simulateTally } from "@/lib/tally/simulator";
import { lc, runTallySync, TallyConnectionError } from "@/lib/tally/sync";
import { fromTallyDate, leadingNumber, requestKind } from "@/lib/tally/xml";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let cfg: TallyConfig;
const sent: string[] = [];
const spy = (xml: string) => { sent.push(xml); return simulateTally(t.db, xml); };
const count = async (table: typeof schema.customers | typeof schema.salesInvoices | typeof schema.purchaseInvoices | typeof schema.payments | typeof schema.items) =>
  (await t.db.select({ id: table.id }).from(table)).length;

beforeAll(async () => {
  t = await freshSeededDb();
  cfg = { ...(await loadTallyConfig(t.db)), enabled: true, mode: "demo", direction: "pull" };
  await saveTallyConfig(t.db, cfg);
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("helpers", () => {
  it("splits history into half months, reads Tally quantities and finds the GST slab", () => {
    expect(voucherWindows("2026-04-01", "2026-05-20")).toEqual([
      { from: "2026-04-01", to: "2026-04-15" }, { from: "2026-04-16", to: "2026-04-30" },
      { from: "2026-05-01", to: "2026-05-15" }, { from: "2026-05-16", to: "2026-05-20" },
    ]);
    expect(voucherWindows("2027-02-10", "2027-03-31").map((w) => w.to)).toEqual(["2027-02-15", "2027-02-28", "2027-03-15", "2027-03-31"]);
    expect(leadingNumber(" 2 Nos")).toEqual({ n: 2, unit: "Nos" });
    expect(leadingNumber("1,200.50/Mtr")).toEqual({ n: 1200.5, unit: "Mtr" });
    expect(gstSlab(1800, 10000)).toBe(18);
    expect(gstSlab(0, 10000)).toBe(0);
    expect(gstSlab(1199, 10000)).toBe(12);
  });
});

describe("Tally to CRM import", () => {
  it("a preview counts what would come in and writes nothing", async () => {
    const before = [await count(schema.customers), await count(schema.salesInvoices), await count(schema.items)];
    const p = await runTallySync(t.db, { trigger: "preview", transport: spy });
    expect(p.counts.imported?.customers).toBe(1);
    expect(p.counts.imported?.sales).toBe(1);
    expect((p.counts.plan ?? []).some((r) => r.action === "import")).toBe(true);
    expect([await count(schema.customers), await count(schema.salesInvoices), await count(schema.items)]).toEqual(before);
    expect(await loadImportState(t.db)).toBeNull();
  }, 300_000);

  it("brings in masters, opening balances and vouchers once, and never writes to Tally", async () => {
    sent.length = 0;
    const r = await runTallySync(t.db, { trigger: "manual", transport: spy });
    expect(r.errors.filter((e) => e.level === "error")).toEqual([]);
    expect(sent.some((x) => requestKind(x).kind === "import")).toBe(false);
    expect(r.counts.imported).toMatchObject({ customers: 1, vendors: 1, items: 1, sales: 1, purchases: 1, payments: 1, openingBalances: 1 });
    expect(r.summary).toMatch(/Brought in from Tally/);

    const [cust] = await t.db.select().from(schema.customers).where(eq(schema.customers.name, "Sri Murugan Traders"));
    expect(cust).toMatchObject({ phone: "9840012345", state: "Tamil Nadu", paymentTermsDays: 45 });
    const [inv] = await t.db.select().from(schema.salesInvoices).where(eq(schema.salesInvoices.number, "TS-101"));
    expect(inv).toMatchObject({ customerId: cust.id, subtotal: 10000, taxAmount: 1800, total: 11800, docType: "tax_invoice", status: "issued" });
    const lines = await t.db.select().from(schema.salesInvoiceLines).where(eq(schema.salesInvoiceLines.invoiceId, inv.id));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ qty: 2, rate: 5000, amount: 10000, gstRate: 18 });
    const [item] = await t.db.select().from(schema.items).where(eq(schema.items.id, lines[0].itemId!));
    expect(item).toMatchObject({ name: "Hose Reel Drum 30 m", hsn: "84249000", gstRate: 18, groupName: "Hose Reels" });

    const [ob] = await t.db.select().from(schema.salesInvoices).where(eq(schema.salesInvoices.number, `TALLY-OB-C${cust.id}`));
    expect(ob).toMatchObject({ total: 5000, taxAmount: 0 });

    const [ven] = await t.db.select().from(schema.vendors).where(eq(schema.vendors.name, "Kaveri Pipes and Fittings"));
    const [bill] = await t.db.select().from(schema.purchaseInvoices).where(and(eq(schema.purchaseInvoices.vendorId, ven.id), eq(schema.purchaseInvoices.invoiceNo, "KP/778")));
    expect(bill).toMatchObject({ total: 11800, taxAmount: 1800, paidAmount: 6000, status: "posted" });

    // the sample receipts settle CRM invoices, as before
    expect(r.counts.pulled.applied).toBe(2);
    const st = await loadImportState(t.db);
    expect(st?.completedAt).toBeTruthy();
  }, 300_000);

  it("a second run copies nothing again", async () => {
    const before = [await count(schema.customers), await count(schema.salesInvoices), await count(schema.purchaseInvoices), await count(schema.payments), await count(schema.items)];
    const r = await runTallySync(t.db, { trigger: "manual", transport: spy });
    const imp = r.counts.imported ?? {};
    for (const k of ["customers", "vendors", "items", "sales", "purchases", "payments", "openingBalances", "advances"]) expect(imp[k] ?? 0).toBe(0);
    expect(r.counts.pulled.applied).toBe(0);
    expect([await count(schema.customers), await count(schema.salesInvoices), await count(schema.purchaseInvoices), await count(schema.payments), await count(schema.items)]).toEqual(before);
  }, 300_000);

  it("2-way sync never sends records that came from Tally back to Tally", async () => {
    await saveTallyConfig(t.db, { ...cfg, direction: "both" });
    sent.length = 0;
    await runTallySync(t.db, { trigger: "manual", transport: spy });
    const imports = sent.filter((x) => requestKind(x).kind === "import");
    expect(imports.length).toBeGreaterThan(0);
    for (const x of imports) {
      expect(x).not.toContain("Sri Murugan Traders");
      expect(x).not.toContain("TS-101");
      expect(x).not.toContain("KP/778");
    }
    await saveTallyConfig(t.db, cfg);
  }, 300_000);

  it("unticked kinds stay out", async () => {
    const t2 = await freshSeededDb();
    try {
      const c2 = { ...(await loadTallyConfig(t2.db)), enabled: true, mode: "demo" as const, direction: "pull" as const };
      c2.pull = { ...c2.pull, sales: false, customers: false, openingBalances: false };
      await saveTallyConfig(t2.db, c2);
      const r = await runTallySync(t2.db, { trigger: "manual", transport: (x) => simulateTally(t2.db, x) });
      expect(r.counts.imported?.sales ?? 0).toBe(0);
      expect(r.counts.imported?.customers ?? 0).toBe(0);
      expect(await t2.db.select().from(schema.salesInvoices).where(like(schema.salesInvoices.number, "TS-%"))).toHaveLength(0);
      expect(await t2.db.select().from(schema.customers).where(eq(schema.customers.name, "Sri Murugan Traders"))).toHaveLength(0);
      expect(r.counts.imported?.purchases).toBe(1);
    } finally {
      await t2.close();
    }
  }, 300_000);
});

// Through the LBE Tally Connector an answer must come back within 25 s and under about 2 MB (Vercel's limits). A busy
// company's half month of entries did not, and every run stopped with "The Tally PC did not answer in time".
describe("voucher windows adapt to what Tally can pass on", () => {
  let t3: TestDb;
  let today: string;
  let booksFrom: string;
  const log: { from: string; to: string; ok: boolean }[] = [];
  /** the demo Tally, but it cannot pass on more than maxDays of entries in one answer */
  const limited = (maxDays: number) => async (xml: string) => {
    if (xml.includes("<ID>LBE Import Vouchers</ID>")) {
      const from = fromTallyDate(/<SVFROMDATE>(\d{8})<\/SVFROMDATE>/.exec(xml)?.[1])!;
      const to = fromTallyDate(/<SVTODATE>(\d{8})<\/SVTODATE>/.exec(xml)?.[1])!;
      const ok = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 <= maxDays;
      log.push({ from, to, ok });
      if (!ok) throw new TallyConnectionError("The Tally PC did not answer in time");
    }
    return simulateTally(t3.db, xml);
  };

  beforeAll(async () => {
    t3 = await freshSeededDb();
    const c3 = { ...(await loadTallyConfig(t3.db)), enabled: true, mode: "demo" as const, direction: "pull" as const };
    await saveTallyConfig(t3.db, c3);
    today = todayIST();
    booksFrom = addDays(today, -20);
    // books that start 20 days ago keep the walk short
    await t3.db.insert(schema.settings).values({ key: IMPORT_STATE_KEY, value: { company: lc(c3.company), booksFrom, vouchersThrough: null, completedAt: null } });
  }, 120_000);
  afterAll(async () => { await t3?.close(); });

  it("halves the window when Tally does not answer in time, then carries on from the same day without skipping one", async () => {
    const send = limited(3);
    const first = await runTallySync(t3.db, { trigger: "manual", transport: send });
    expect(first.status).not.toBe("error");
    expect(first.counts).toMatchObject({ importRetry: true, importWindowDays: 3, stoppedEarly: true });
    expect(first.summary).toMatch(/next run asks for 3 days at a time/);
    expect(first.errors.some((e) => e.level === "warning" && /did not pass on 7 days of entries in time/.test(e.message))).toBe(true);
    expect(first.counts.balances ?? null).toBeNull(); // skipped, so the run ends inside Vercel's 60 s
    expect(await loadWindowDays(t3.db)).toBe(3);
    expect(log).toEqual([{ from: booksFrom, to: addDays(booksFrom, 6), ok: false }]);

    for (let i = 0; i < 15 && !(await loadImportState(t3.db))?.completedAt; i++) {
      const r = await runTallySync(t3.db, { trigger: "manual", transport: send });
      expect(r.errors.filter((e) => e.level === "error")).toEqual([]);
    }
    const st = await loadImportState(t3.db);
    expect(st?.completedAt).toBeTruthy();
    expect(st?.vouchersThrough).toBe(today);
    // every day from the start of the books to today was read, in order, with no gap
    const read = log.filter((w) => w.ok);
    expect(read[0].from).toBe(booksFrom);
    for (let i = 1; i < read.length; i++) expect(read[i].from).toBe(addDays(read[i - 1].to, 1));
    expect(read.at(-1)!.to).toBe(today);
  }, 300_000);

  it("grows the window again while Tally's answers stay small", async () => {
    log.length = 0;
    await saveWindowDays(t3.db, 2);
    await runTallySync(t3.db, { trigger: "manual", transport: limited(15) });
    const spans = log.map((w) => Math.round((Date.parse(w.to) - Date.parse(w.from)) / 86_400_000) + 1);
    expect(spans[0]).toBe(2);
    expect(spans[1]).toBe(4);
    expect(await loadWindowDays(t3.db)).toBeGreaterThan(2);
  }, 300_000);

  it("says so plainly when Tally cannot pass on even one day", async () => {
    await saveWindowDays(t3.db, 1);
    const r = await runTallySync(t3.db, { trigger: "manual", transport: limited(0) });
    expect(r.status).not.toBe("ok");
    expect(r.errors.some((e) => e.level === "error" && /even one day at a time/.test(e.message))).toBe(true);
    expect(r.summary).toMatch(/even one day at a time/);
    expect(await loadWindowDays(t3.db)).toBe(1);
  }, 300_000);

  it("the next automatic run starts straight away while the import moves forward, and waits for the schedule otherwise", async () => {
    const noon = Date.parse("2026-12-10T06:30:00Z"); // 12:00 IST, office hours
    const agentCfg: TallyConfig = { ...(await loadTallyConfig(t3.db)), enabled: true, mode: "agent", autoSyncMinutes: 60 };
    const lastRun = (counts: object) => t3.db.insert(schema.tallySyncRuns)
      .values({ trigger: "auto", status: "ok", counts, errors: [], summary: "test", startedAt: new Date(noon), finishedAt: new Date(noon + 20_000) });
    await lastRun({ pushed: {}, stoppedEarly: true, importRetry: true });
    expect(await autoRunDue(t3.db, agentCfg, noon + 60_000)).toBe(true);
    await lastRun({ pushed: {}, stoppedEarly: true, importAdvanced: true });
    expect(await autoRunDue(t3.db, agentCfg, noon + 60_000)).toBe(true);
    await lastRun({ pushed: {}, stoppedEarly: true });
    expect(await autoRunDue(t3.db, agentCfg, noon + 60_000)).toBe(false);
    await lastRun({ pushed: {}, importAdvanced: true }); // reached today: wait for the schedule
    expect(await autoRunDue(t3.db, agentCfg, noon + 60_000)).toBe(false);
  }, 60_000);
});
