/**
 * LBE Tally Connector 1.2: status report with each check-in, the sync direction in the poll answer, remote commands
 * (queued, handed out, answered), the offline alert (raised in office hours, not repeated, resolved when back) and
 * the repair key. Older connectors (GET, no body, version 1.1) keep working and get no commands.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { alerts, tallySyncRuns } from "@/db/schema";
import { runTallyWatch, TALLY_WATCH_KEY } from "@/lib/agents/tally-connector";
import {
  createAgentKey, handlePoll, keyMatches, loadAgentState, loadConnectorCommands, patchAgentState, queueConnectorCommand, repairKey, type PollResult,
} from "@/lib/tally/agent";
import { loadTallyConfig, saveTallyConfig, type TallyConfig } from "@/lib/tally/config";
import { CONNECTOR_VERSION } from "@/lib/tally/connector";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let cfg: TallyConfig;
let key: string;
// 11:30 AM India time
const DAY = Date.parse("2026-12-17T06:00:00Z");

const poll = (o: { version?: string | null; payload?: unknown; now?: number; c?: TallyConfig } = {}) => handlePoll(t.db, {
  authorization: `Bearer ${key}`, host: "TALLY-PC", version: o.version === undefined ? "1.2" : o.version, payload: o.payload,
  loadConfig: async () => o.c ?? { ...cfg, autoSyncMinutes: 0 }, startRun: () => {}, now: () => o.now ?? DAY, longPollMs: 0,
});
type Body = Extract<PollResult["body"], { action: "idle" }>;
const idle = (r: PollResult) => r.body as Body;

beforeAll(async () => {
  t = await freshSeededDb();
  cfg = { ...(await loadTallyConfig(t.db)), enabled: true, mode: "agent", company: "Linga Bhairavi Enterprise", autoSyncMinutes: 0, direction: "pull" };
  await saveTallyConfig(t.db, cfg);
  key = await createAgentKey(t.db);
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("check-in", () => {
  it("stores the status report, and an older connector without one does not break anything", async () => {
    const r = await poll({ payload: { status: { version: "1.2", tallyReachable: false, tallyRunning: false, tallyPort: 9000, company: null, pc: "TALLY-PC", windowsUser: "accounts", uptimeMinutes: 3, lastError: "Tally did not answer" } } });
    expect(r.status).toBe(200);
    let st = await loadAgentState(t.db);
    expect(st.status).toMatchObject({ tallyReachable: false, tallyPort: 9000, windowsUser: "accounts", lastError: "Tally did not answer" });
    expect(st.statusAt).toBeTruthy();
    expect(st.version).toBe("1.2");

    const old = await poll({ version: "1.1", payload: null });
    expect(old.status).toBe(200);
    expect(idle(old).action).toBe("idle");
    st = await loadAgentState(t.db);
    expect(st.status?.windowsUser).toBe("accounts");
    expect(st.version).toBe("1.1");
    const junk = await poll({ payload: "not json" });
    expect(junk.status).toBe(200);
  });

  it("carries the sync direction from Settings and the newest version", async () => {
    expect(idle(await poll())).toMatchObject({ readOnly: true, latestVersion: CONNECTOR_VERSION });
    expect(idle(await poll({ c: { ...cfg, direction: "both" } }))).toMatchObject({ readOnly: false });
  });
});

describe("remote commands", () => {
  // commands are stamped with the real clock, so these check-ins use it too
  const pollNow = (o: Parameters<typeof poll>[0] = {}) => poll({ ...o, now: Date.now() });
  it("are held back from a connector before 1.2", async () => {
    await queueConnectorCommand(t.db, "check", 1);
    const r = await pollNow({ version: "1.1" });
    expect(idle(r).commands).toBeUndefined();
    expect((await loadConnectorCommands(t.db))[0].status).toBe("queued");
  });

  it("go out once with the next check-in and come back answered", async () => {
    await queueConnectorCommand(t.db, "start_tally", 1);
    const r = await pollNow();
    const cmds = idle(r).commands ?? [];
    expect(cmds.map((c) => c.type)).toEqual(["check", "start_tally"]);
    expect(idle(r).wait).toBe(0);
    expect(idle(await pollNow()).commands).toBeUndefined();
    let list = await loadConnectorCommands(t.db);
    expect(list.every((c) => c.status === "sent")).toBe(true);

    await pollNow({ payload: { acks: [
      { id: cmds[0].id, ok: true, result: "Connector 1.2 on TALLY-PC, read-only. Tally answers on port 9000." },
      { id: cmds[1].id, ok: false, result: "Tally was not found on this PC." },
    ] } });
    list = await loadConnectorCommands(t.db);
    expect(list.find((c) => c.id === cmds[0].id)).toMatchObject({ status: "done", result: expect.stringMatching(/port 9000/) });
    expect(list.find((c) => c.id === cmds[1].id)).toMatchObject({ status: "failed", result: "Tally was not found on this PC." });
  });
});

describe("offline alert", () => {
  const open = () => t.db.select().from(alerts).where(and(eq(alerts.agent, TALLY_WATCH_KEY), inArray(alerts.status, ["open", "snoozed"])));

  it("is raised for admin and accounts in office hours, not repeated, and resolved when the PC is back", async () => {
    // last seen an hour ago
    await patchAgentState(t.db, { lastSeenAt: new Date(DAY - 3600_000).toISOString(), nextPollBy: DAY - 3600_000 + 10_000 });
    const first = await runTallyWatch(t.db, DAY);
    expect(first.raised).toBe(2);
    expect((await open()).map((a) => a.assignedRole).sort()).toEqual(["accounts", "admin"]);
    expect((await loadAgentState(t.db)).offlineAlerted).toBe(true);
    expect((await runTallyWatch(t.db, DAY + 5 * 60_000)).raised).toBe(0);
    expect(await open()).toHaveLength(2);

    // still offline at night: stays open, nothing new
    const night = Date.parse("2026-12-17T16:00:00Z");
    await patchAgentState(t.db, { lastSeenAt: new Date(night - 3 * 3600_000).toISOString(), nextPollBy: night - 3 * 3600_000 });
    expect(await runTallyWatch(t.db, night)).toMatchObject({ raised: 0, resolved: 0 });
    expect(await open()).toHaveLength(2);

    // back: the check-in says so, and the watch clears both
    const back = await poll({ now: DAY + 3600_000 });
    expect(back.cameBack).toBe(true);
    expect((await loadAgentState(t.db)).offlineAlerted).toBe(false);
    expect((await runTallyWatch(t.db, DAY + 3600_000 + 1000)).resolved).toBe(2);
    expect(await open()).toHaveLength(0);
  });
});

describe("repair file key", () => {
  it("keeps the key in use, and makes a new one only for a key made before 1.2", async () => {
    const same = await repairKey(t.db);
    expect(same).toEqual({ key, renewed: false });
    await patchAgentState(t.db, { keySealed: "" });
    const fresh = await repairKey(t.db);
    expect(fresh.renewed).toBe(true);
    const st = await loadAgentState(t.db);
    expect(keyMatches(st, `Bearer ${fresh.key}`)).toBe(true);
    expect(keyMatches(st, `Bearer ${key}`)).toBe(false);
    key = fresh.key;
  });
});

describe("Tally not answering alert (31 Dec 2026)", () => {
  const open = () => t.db.select().from(alerts).where(and(eq(alerts.agent, TALLY_WATCH_KEY), inArray(alerts.status, ["open", "snoozed"])));
  const refused = [{ label: "Connection", level: "error", entityType: "connection", entityId: null, message: "Could not take the backup from Tally, so nothing was sent. Tally did not answer on this PC (port 9001). Check that Tally is open with the company loaded." }];
  const addRun = (minsAgo: number, now: number, status: string, errors: unknown[] = []) =>
    t.db.insert(tallySyncRuns).values({ trigger: "auto", status, startedAt: new Date(now - minsAgo * 60_000), finishedAt: new Date(now - minsAgo * 60_000 + 2000), counts: {}, errors, summary: status });

  it("PC online but Tally refusing for an hour: raised for admin and accounts with what to do, resolved by a good sync", async () => {
    const now = DAY + 2 * 86_400_000; // two days later, 11:30 AM
    await t.db.delete(alerts).where(eq(alerts.agent, TALLY_WATCH_KEY));
    await t.db.delete(tallySyncRuns); // the seed's own runs are dated today
    await patchAgentState(t.db, { lastSeenAt: new Date(now - 30_000).toISOString(), nextPollBy: now + 10_000, host: "TALLY-PC" });
    await addRun(200, now, "ok");
    await addRun(30, now, "error", refused);
    expect((await runTallyWatch(t.db, now)).raised).toBe(0); // failing for 30 minutes only
    await addRun(120, now, "error", refused);
    const r = await runTallyWatch(t.db, now);
    expect(r.raised).toBe(2);
    const a = await open();
    expect(a.map((x) => x.assignedRole).sort()).toEqual(["accounts", "admin"]);
    expect(a[0].title).toBe("Tally is not answering on the Tally PC");
    expect(a[0].message).toMatch(/TALLY-PC/);
    expect(a[0].message).toMatch(/port 9001/);
    expect(a[0].message).toMatch(/TallyPrime acts as/);
    expect((await runTallyWatch(t.db, now + 5 * 60_000)).raised).toBe(0); // not repeated

    // a sync works again: cleared
    await addRun(-6, now, "ok");
    expect((await runTallyWatch(t.db, now + 7 * 60_000)).resolved).toBe(2);
    expect(await open()).toHaveLength(0);
  });
});

