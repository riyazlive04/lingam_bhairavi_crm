/**
 * One-way Tally sync engine (v6, Tally → CRM): the read-only guard, the run lock, full / changes scope, who owns a
 * document type, and how a broken step or a lost connection is handled. Maintainer: Sirah Digital.
 * Run: npx vitest run tests/tally-pull-engine.test.ts
 *
 * These tests do not count the documents the pull modules bring in (other tests cover each module); they check the
 * orchestrator's promises, which hold whatever the modules return.
 */
import { describe, expect, it, vi } from "vitest";
import type { PullCtx } from "@/lib/tally/pull/types";

// pullParties (the first step) can be told to throw an ordinary bug, to prove the other steps still run
const boom = vi.hoisted(() => ({ parties: false }));
vi.mock("@/lib/tally/pull/masters", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/tally/pull/masters")>();
  return {
    ...real,
    pullParties: async (ctx: PullCtx) => {
      if (boom.parties) throw new Error("boom: a bug in the parties step");
      return real.pullParties(ctx);
    },
  };
});

const LONG = 10 * 60_000;
const idOf = (xml: string) => /<ID>([^<]*)<\/ID>/.exec(xml)?.[1] ?? "";

async function setup() {
  const { freshSeededDb } = await import("./integration/helpers");
  const sync = await import("@/lib/tally/sync");
  const state = await import("@/lib/tally/pull/state");
  const config = await import("@/lib/tally/config");
  const { simulateTally } = await import("@/lib/tally/simulator");
  const { requestKind } = await import("@/lib/tally/xml");
  const schema = await import("@/db/schema");
  const t = await freshSeededDb();
  const sent: { kind: string; id: string }[] = [];
  const spy = (xml: string) => { sent.push({ kind: requestKind(xml).kind, id: idOf(xml) }); return simulateTally(t.db, xml); };
  const runCount = async () => (await t.db.select({ id: schema.tallySyncRuns.id }).from(schema.tallySyncRuns)).length;
  return { t, sync, state, config, schema, sent, spy, runCount };
}

describe("read-only guard", () => {
  it("assertReadOnly refuses an import envelope and lets export requests through", async () => {
    const { assertReadOnly, TallyConnectionError } = await import("@/lib/tally/sync");
    const xml = await import("@/lib/tally/xml");
    expect(() => assertReadOnly(xml.importEnvelope("Vouchers", "LBE", "<VOUCHER/>"))).toThrow(TallyConnectionError);
    expect(() => assertReadOnly(xml.importEnvelope("All Masters", "LBE", "<LEDGER/>"))).toThrow(/only reads from Tally and never writes into it/);
    expect(() => assertReadOnly("<ENVELOPE><HEADER><TALLYREQUEST>Execute</TALLYREQUEST></HEADER></ENVELOPE>")).toThrow(TallyConnectionError);
    expect(() => assertReadOnly("not xml at all")).toThrow(TallyConnectionError);
    for (const ok of [
      xml.companyListRequest(),
      xml.receiptsExportRequest("LBE", "2026-04-01", "2026-12-16"),
      xml.ledgerBalancesExportRequest("LBE"),
      xml.collectionEnvelope("LBE Pull Test", { SVCURRENTCOMPANY: "LBE" }, "<TYPE>Ledger</TYPE>"),
    ]) expect(() => assertReadOnly(ok)).not.toThrow();
  });

  it("the demo and live transports refuse an import before anything leaves the CRM", async () => {
    const { transportFor } = await import("@/lib/tally/sync");
    const { DEFAULT_TALLY_CONFIG } = await import("@/lib/tally/config");
    const { importEnvelope } = await import("@/lib/tally/xml");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const write = importEnvelope("Vouchers", "LBE", "<VOUCHER/>");
      const demo = transportFor({} as never, { ...DEFAULT_TALLY_CONFIG, enabled: true, mode: "demo" });
      const live = transportFor({} as never, { ...DEFAULT_TALLY_CONFIG, enabled: true, mode: "live", url: "https://tally.example.com", company: "X" });
      await expect(Promise.resolve().then(() => demo(write))).rejects.toThrow(/only reads from Tally/);
      await expect(Promise.resolve().then(() => live(write))).rejects.toThrow(/only reads from Tally/);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("a full manual run on the seeded database sends only export requests", async () => {
    const { t, sync, sent, spy } = await setup();
    try {
      const r = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, scope: "full", budgetMs: LONG });
      expect(r.runId).toBeGreaterThan(0);
      expect(r.counts.scope).toBe("full");
      expect(sent.length).toBeGreaterThan(0);
      expect(sent.filter((s) => s.kind !== "export")).toEqual([]);
      // receipts and the debtor balances are always part of a run with the default settings
      expect(sent.map((s) => s.id)).toEqual(expect.arrayContaining(["LBE Receipts", "LBE Ledger Balances"]));
      expect(r.errors.some((e) => /Blocked/.test(e.message))).toBe(false);
      expect(r.counts.pushed).toEqual({});
    } finally {
      await t.close();
    }
  });

  it("a step that is switched off sends no request", async () => {
    const { t, sync, config, sent, spy } = await setup();
    try {
      const cfg = await config.loadTallyConfig(t.db);
      await config.saveTallyConfig(t.db, { ...cfg, pull: { ...cfg.pull, receipts: false } });
      const r = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG });
      expect(r.runId).toBeGreaterThan(0);
      expect(sent.map((s) => s.id)).not.toContain("LBE Receipts");
      expect(r.counts.pulled.receipts).toBe(0);
    } finally {
      await t.close();
    }
  });
});

describe("run lock", () => {
  it("an overlapping run is skipped without a run row, and the lock is released after a run", async () => {
    const { t, sync, state, sent, spy, runCount } = await setup();
    try {
      expect(await state.acquireLock(t.db, "someone-else")).toBe(true);
      expect(await state.acquireLock(t.db, "a-third-run")).toBe(false);
      const before = await runCount();
      const skipped = await sync.runTallySync(t.db, { trigger: "manual", transport: spy });
      expect(skipped).toMatchObject({ runId: 0, status: "ok" });
      expect(skipped.summary).toMatch(/still running, so this one was skipped/);
      expect(await runCount()).toBe(before);
      expect(sent).toEqual([]);
      // the 30-minute schedule and the daily cron are stopped the same way
      expect((await sync.runTallySync(t.db, { trigger: "schedule", transport: spy })).runId).toBe(0);
      expect((await sync.runTallySync(t.db, { trigger: "cron", transport: spy })).runId).toBe(0);
      expect(await runCount()).toBe(before);

      // a preview writes nothing, so it does not need the lock
      const p = await sync.runTallySync(t.db, { trigger: "preview", transport: spy });
      expect(p.runId).toBeGreaterThan(0);

      await state.releaseLock(t.db, "someone-else");
      const ran = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG });
      expect(ran.runId).toBeGreaterThan(0);
      // the run let go of its lock
      expect(await state.acquireLock(t.db, "after")).toBe(true);
      await state.releaseLock(t.db, "after");

      // two runs started together: exactly one runs, the other is skipped
      const both = await Promise.all([
        sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG }),
        sync.runTallySync(t.db, { trigger: "schedule", transport: spy, budgetMs: LONG }),
      ]);
      expect(both.filter((r) => r.runId === 0).length).toBe(1);
      expect(both.filter((r) => r.runId > 0).length).toBe(1);
    } finally {
      await t.close();
    }
  });

  it("a lock left behind by a crashed run is taken over once it is stale", async () => {
    const { t, sync, state, schema, spy } = await setup();
    try {
      await t.db.insert(schema.settings).values({ key: state.LOCK_KEY, value: { at: Date.now() - state.LOCK_STALE_MS - 1000, owner: "crashed" } });
      const r = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG });
      expect(r.runId).toBeGreaterThan(0);
    } finally {
      await t.close();
    }
  });
});

describe("scope: full check or changes since the last run", () => {
  it("is full on the first run and for the daily cron, changes otherwise; Read everything again starts over", async () => {
    const { t, sync, state, spy } = await setup();
    try {
      expect((await state.loadPullState(t.db)).lastFullAt).toBeNull();
      // a preview reads the same way but does not move the watermarks
      const pv = await sync.runTallySync(t.db, { trigger: "preview", transport: spy });
      expect(pv.counts.scope).toBe("full");
      expect((await state.loadPullState(t.db)).lastFullAt).toBeNull();

      const first = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG });
      expect(first.counts.scope).toBe("full");
      expect((await state.loadPullState(t.db)).lastFullAt).toBeTruthy();

      const second = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG });
      expect(second.counts.scope).toBe("changes");
      const scheduled = await sync.runTallySync(t.db, { trigger: "schedule", transport: spy, budgetMs: LONG });
      expect(scheduled.counts.scope).toBe("changes");
      const daily = await sync.runTallySync(t.db, { trigger: "cron", transport: spy, budgetMs: LONG });
      expect(daily.counts.scope).toBe("full");

      await state.resetPullState(t.db);
      expect(await state.loadPullState(t.db)).toEqual({ alterIds: {}, lastFullAt: null });
      const again = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG });
      expect(again.counts.scope).toBe("full");
    } finally {
      await t.close();
    }
  });
});

describe("who owns a document type", () => {
  it("tallyOwns is false in demo mode and true in live mode while sync is on and the type is pulled", async () => {
    const { t, config } = await setup();
    const { tallyOwns, tallyOwnsMessage } = await import("@/lib/tally/mode");
    try {
      const demo = await config.loadTallyConfig(t.db);
      expect(demo).toMatchObject({ enabled: true, mode: "demo" });
      for (const k of config.PULL_KEYS) expect(await tallyOwns(t.db, k)).toBe(false);
      expect(await tallyOwnsMessage(t.db, "salesInvoices")).toBeNull();

      const live = { ...demo, enabled: true, mode: "live" as const, url: "https://tally.example.com", company: "X" };
      await config.saveTallyConfig(t.db, live);
      for (const k of config.PULL_KEYS) expect(await tallyOwns(t.db, k)).toBe(true);
      expect(await tallyOwnsMessage(t.db, "salesInvoices")).toMatch(/come from Tally/);

      await config.saveTallyConfig(t.db, { ...live, pull: { ...live.pull, salesInvoices: false } });
      expect(await tallyOwns(t.db, "salesInvoices")).toBe(false);
      expect(await tallyOwns(t.db, "receipts")).toBe(true);

      await config.saveTallyConfig(t.db, { ...live, enabled: false });
      expect(await tallyOwns(t.db, "receipts")).toBe(false);
    } finally {
      await t.close();
    }
  });
});

describe("errors", () => {
  it("a step that throws an ordinary error is recorded and the other steps still run", async () => {
    const { t, sync, schema, spy } = await setup();
    const { eq } = await import("drizzle-orm");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    boom.parties = true;
    try {
      const r = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG });
      expect(r.runId).toBeGreaterThan(0);
      expect(r.status).toBe("partial");
      const e = r.errors.find((x) => x.label === "Customers and vendors");
      expect(e).toMatchObject({ entityType: "connection", level: "error" });
      expect(e?.message).toMatch(/unexpected error\. The other steps went on/);
      expect(e?.message).not.toMatch(/boom/);
      // later steps ran: receipts were read and applied, and the balances were read at the end
      expect(r.counts.pulled.receipts).toBeGreaterThan(0);
      expect(r.counts.pulled.applied).toBe(2);
      expect(r.counts.balances?.rows.length ?? 0).toBeGreaterThan(0);
      const [row] = await t.db.select().from(schema.tallySyncRuns).where(eq(schema.tallySyncRuns.id, r.runId));
      expect(row.status).toBe("partial");
      expect(row.finishedAt).toBeTruthy();
    } finally {
      boom.parties = false;
      quiet.mockRestore();
      await t.close();
    }
  });

  it("a lost connection stops the run with status error and releases the lock", async () => {
    const { t, sync, state, schema, spy } = await setup();
    const { eq } = await import("drizzle-orm");
    try {
      let calls = 0;
      const down = async () => { calls++; throw new sync.TallyConnectionError("Could not reach Tally"); };
      const r = await sync.runTallySync(t.db, { trigger: "manual", transport: down, budgetMs: LONG });
      expect(r.runId).toBeGreaterThan(0);
      expect(r.status).toBe("error");
      expect(r.summary).toMatch(/Could not reach Tally/);
      expect(r.errors).toContainEqual(expect.objectContaining({ entityType: "connection", level: "error", message: "Could not reach Tally" }));
      // the run stopped at the first request that failed
      expect(calls).toBe(1);
      expect(r.counts.balances ?? null).toBeNull();
      expect((await state.loadPullState(t.db)).lastFullAt).toBeNull();
      const [row] = await t.db.select().from(schema.tallySyncRuns).where(eq(schema.tallySyncRuns.id, r.runId));
      expect(row.status).toBe("error");

      // the next run is not blocked by a lock left behind
      const next = await sync.runTallySync(t.db, { trigger: "manual", transport: spy, budgetMs: LONG });
      expect(next.runId).toBeGreaterThan(0);
      expect(next.status).not.toBe("error");
    } finally {
      await t.close();
    }
  });
});
