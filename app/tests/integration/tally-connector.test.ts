/**
 * v6 LBE Tally Connector: a full sync relayed through the connector protocol (poll / reply) gives the same result
 * as a direct sync; the key is checked; one run at a time; offline and failed messages stop the run cleanly;
 * automatic runs follow the interval and office hours.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { tallyAgentJobs, tallySyncRuns } from "@/db/schema";
import {
  agentOnline, autoRunDue, claimRunLock, completeJob, createAgentKey, handlePoll, handleReply, keyMatches, loadAgentState,
  patchAgentState, relayTransport, releaseRunLock, removeAgentKey, requestAgentRun,
} from "@/lib/tally/agent";
import { loadTallyConfig, saveTallyConfig, type TallyConfig } from "@/lib/tally/config";
import { simulateTally } from "@/lib/tally/simulator";
import { runTallySync, type SyncResult, type SyncTrigger } from "@/lib/tally/sync";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let cfg: TallyConfig;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  t = await freshSeededDb();
  // 2-way so the relay test also covers sending; the read-only test below switches to Tally to CRM sync
  cfg = { ...(await loadTallyConfig(t.db)), enabled: true, mode: "agent", company: "Linga Bhairavi Enterprise", autoSyncMinutes: 60, direction: "both" };
  await saveTallyConfig(t.db, cfg);
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("connector key", () => {
  it("accepts only the current key, and nothing after it is removed", async () => {
    const key = await createAgentKey(t.db);
    expect(key).toMatch(/^lbetc_[\w-]{40,}$/);
    let st = await loadAgentState(t.db);
    expect(st.tokenHash).not.toContain(key);
    expect(keyMatches(st, `Bearer ${key}`)).toBe(true);
    expect(keyMatches(st, `Bearer ${key}x`)).toBe(false);
    expect(keyMatches(st, null)).toBe(false);
    const poll = await handlePoll(t.db, { authorization: "Bearer lbetc_wrong_key_wrong_key_wrong", loadConfig: async () => cfg, startRun: () => {} });
    expect(poll.status).toBe(401);
    await removeAgentKey(t.db);
    st = await loadAgentState(t.db);
    expect(keyMatches(st, `Bearer ${key}`)).toBe(false);
  });
});

describe("relay", () => {
  it("fails fast when the Tally PC is offline", async () => {
    await createAgentKey(t.db);
    const started = Date.now();
    await expect(relayTransport(t.db)("<ENVELOPE/>")).rejects.toThrow(/offline/i);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("stores an answer only for a message that was handed out, and turns a Tally HTTP error into a failure", async () => {
    expect(await completeJob(t.db, { id: 999_999, ok: true, status: 200, body: "<x/>" })).toBe(false);
    const [job] = await t.db.insert(tallyAgentJobs).values({ request: "<a/>", status: "taken" }).returning();
    expect(await completeJob(t.db, { id: job.id, ok: true, status: 500, body: "oops" })).toBe(true);
    const [row] = await t.db.select().from(tallyAgentJobs).where(eq(tallyAgentJobs.id, job.id));
    expect(row).toMatchObject({ status: "error", response: null });
    expect(row.error).toMatch(/HTTP 500/);
    // a second answer to the same message is ignored
    expect(await completeJob(t.db, { id: job.id, ok: true, status: 200, body: "<b/>" })).toBe(false);
  });

  it("runs one sync at a time", async () => {
    await releaseRunLock(t.db);
    expect(await claimRunLock(t.db)).toBe(true);
    expect(await claimRunLock(t.db)).toBe(false);
    await releaseRunLock(t.db);
    expect(await claimRunLock(t.db)).toBe(true);
    await releaseRunLock(t.db);
  });
});

describe("a requested sync relayed through the connector", () => {
  it("is started at the next check-in and matches a direct sync (records sent, 2 Tally receipts applied)", async () => {
    const key = await createAgentKey(t.db);
    // no automatic run in this test (the clock may be in office hours)
    const manualCfg = { ...cfg, autoSyncMinutes: 0 as const };
    const runs: Promise<SyncResult>[] = [];
    const startRun = (trigger: SyncTrigger, userId: number | null) => {
      runs.push(runTallySync(t.db, { trigger, userId, budgetMs: 280_000 }).finally(() => releaseRunLock(t.db)));
    };
    let stop = false;
    let relayed = 0;
    // the PC: check in, pass each message to Tally (the built-in practice Tally here), post the answer back
    const connector = (async () => {
      while (!stop) {
        const r = await handlePoll(t.db, { authorization: `Bearer ${key}`, host: "TALLY-PC", version: "1.0", loadConfig: async () => manualCfg, startRun, longPollMs: 300 });
        expect(r.status).toBe(200);
        const b = r.body as { action: string; id?: number; xml?: string };
        // like the real connector: each reply may carry the next message
        let job: { action?: string; id?: number; xml?: string } | null = b;
        while (job?.action === "job") {
          relayed++;
          const rr = await handleReply(t.db, { authorization: `Bearer ${key}`, payload: { id: job.id, ok: true, status: 200, body: await simulateTally(t.db, job.xml!) } });
          expect(rr.status).toBe(200);
          job = rr.body as typeof job;
        }
        if (b.action !== "job") await sleep(20);
      }
    })();

    // first check-in marks the PC online; nothing is due inside the interval right after a run, so ask for one
    await sleep(100);
    await patchAgentState(t.db, { runLockAt: 0 });
    await requestAgentRun(t.db, "manual", null);
    for (let i = 0; i < 200 && runs.length === 0; i++) await sleep(25);
    expect(runs.length).toBe(1);
    const result = await runs[0];
    stop = true;
    await connector;
    await Promise.all(runs);

    expect(result.status).not.toBe("error");
    expect(Object.values(result.counts.pushed).reduce((s, n) => s + n, 0)).toBeGreaterThan(0);
    expect(result.counts.pulled.applied).toBe(2);
    expect(relayed).toBeGreaterThan(10);
    const [run] = await t.db.select().from(tallySyncRuns).where(eq(tallySyncRuns.id, result.runId));
    expect(run.trigger).toBe("manual");
    const st = await loadAgentState(t.db);
    expect(st).toMatchObject({ host: "TALLY-PC", version: "1.0", requestedAt: null });
    expect(agentOnline(st)).toBe(true);
    const open = await t.db.select().from(tallyAgentJobs).where(eq(tallyAgentJobs.status, "pending"));
    expect(open).toHaveLength(0);
  }, 300_000);
});

describe("automatic runs", () => {
  it("follow the interval during office hours and never run at night", async () => {
    const at = (iso: string) => new Date(iso).getTime();
    // 11:30 IST
    await t.db.insert(tallySyncRuns).values({ trigger: "auto", status: "ok", counts: { pushed: {} }, errors: [], startedAt: new Date("2026-12-16T06:00:00Z"), finishedAt: new Date("2026-12-16T06:00:20Z") });
    expect(await autoRunDue(t.db, cfg, at("2026-12-16T06:30:00Z"))).toBe(false);
    expect(await autoRunDue(t.db, cfg, at("2026-12-16T07:01:00Z"))).toBe(true);
    expect(await autoRunDue(t.db, { ...cfg, autoSyncMinutes: 0 }, at("2026-12-16T09:00:00Z"))).toBe(false);
    // 23:30 IST
    expect(await autoRunDue(t.db, cfg, at("2026-12-16T18:00:00Z"))).toBe(false);
    expect(await autoRunDue(t.db, { ...cfg, enabled: false }, at("2026-12-16T07:01:00Z"))).toBe(false);
  });

  it("continue straight away while a big first sync is still sending", async () => {
    await t.db.insert(tallySyncRuns).values({ trigger: "auto", status: "ok", counts: { pushed: { sales: 40 }, stoppedEarly: true }, errors: [], startedAt: new Date("2026-12-16T06:10:00Z"), finishedAt: new Date("2026-12-16T06:10:30Z") });
    expect(await autoRunDue(t.db, cfg, new Date("2026-12-16T06:11:00Z").getTime())).toBe(true);
  });
});

describe("Tally to CRM only (read-only)", () => {
  it("never sends a write to Tally, even with every push ticked, and still reads receipts and balances", async () => {
    const { isImportRequest } = await import("@/lib/tally/sync");
    const ro = { ...cfg, mode: "demo" as const, direction: "pull" as const };
    await saveTallyConfig(t.db, ro);
    const sent: string[] = [];
    const r = await runTallySync(t.db, { trigger: "manual", transport: async (xml) => { sent.push(xml); return simulateTally(t.db, xml); } });
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.some(isImportRequest)).toBe(false);
    expect(Object.values(r.counts.pushed).reduce((s, n) => s + n, 0)).toBe(0);
    expect(r.counts.balances?.rows.length ?? 0).toBeGreaterThan(0);
    await saveTallyConfig(t.db, cfg);
  }, 60_000);
});
