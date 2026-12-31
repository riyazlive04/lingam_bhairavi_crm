/**
 * LBE Tally Connector 1.2 rules: versions, the status report, the command queue, the offline rule and the connector file.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMMAND_TIMEOUT_MS, COMMANDS_KEPT, CONNECTOR_VERSION, applyAcks, commandView, compareVersions, enqueue, fillConnectorScript, inWatchHours,
  newCommand, offlineDecision, portInError, tallyDownDecision, parseAcks, parseConnectorStatus, takeQueued, takesCommands, type ConnectorCommand,
} from "@/lib/tally/connector";

const SCRIPT = readFileSync(path.join(__dirname, "../../public/tally-connector.ps1"), "utf8");
// 11:30 AM and 10:30 PM India time on 17 Dec 2026
const DAY = Date.parse("2026-12-17T06:00:00Z");
const NIGHT = Date.parse("2026-12-17T17:00:00Z");

describe("versions", () => {
  it("compares dotted versions as numbers", () => {
    expect(compareVersions("1.10", "1.2")).toBe(1);
    expect(compareVersions("1.2", "1.2.0")).toBe(0);
    expect(compareVersions("1.1", "1.2")).toBe(-1);
    expect(compareVersions(null, "1.0")).toBe(-1);
  });
  it("sends commands only to 1.2 and later", () => {
    expect(takesCommands("1.1")).toBe(false);
    expect(takesCommands(null)).toBe(false);
    expect(takesCommands("1.2")).toBe(true);
    expect(takesCommands("2.0")).toBe(true);
  });
  it("the connector file carries the same version as the CRM", () => {
    expect(SCRIPT).toMatch(new RegExp(`^\\$Version\\s*=\\s*'${CONNECTOR_VERSION.replace(".", "\\.")}'`, "m"));
  });
});

describe("status report", () => {
  it("reads a full report", () => {
    const s = parseConnectorStatus({
      version: "1.2", tallyReachable: true, tallyRunning: true, tallyPort: 9000, company: "Linga Bhairavi Enterprise", readOnly: true,
      lastError: null, windowsUser: "accounts", pc: "TALLY-PC", uptimeMinutes: 125, tallyExe: "C:\\Program Files\\TallyPrime\\tally.exe", lastTallyStart: null,
    });
    expect(s).toMatchObject({ version: "1.2", tallyReachable: true, tallyPort: 9000, company: "Linga Bhairavi Enterprise", readOnly: true, pc: "TALLY-PC", uptimeMinutes: 125 });
  });
  it("turns missing or malformed fields into null and trims long text", () => {
    const s = parseConnectorStatus({ tallyReachable: "yes", tallyPort: 99999, company: "x".repeat(500), uptimeMinutes: -4, lastError: "a\nb" });
    expect(s).toMatchObject({ tallyReachable: null, tallyPort: null, uptimeMinutes: null, version: null, readOnly: null, lastError: "a b" });
    expect(s!.company).toHaveLength(200);
    expect(parseConnectorStatus({ tallyReachable: "false", tallyPort: "9001" })).toMatchObject({ tallyReachable: false, tallyPort: 9001 });
  });
  it("gives null when there is no report (older connectors)", () => {
    expect(parseConnectorStatus(undefined)).toBeNull();
    expect(parseConnectorStatus(null)).toBeNull();
    expect(parseConnectorStatus("status")).toBeNull();
    expect(parseConnectorStatus([1, 2])).toBeNull();
  });
});

describe("command queue", () => {
  const t0 = DAY;
  it("queues newest first, does not repeat a waiting command and keeps a short list", () => {
    let list: ConnectorCommand[] = [];
    list = enqueue(list, newCommand("check", 1, t0));
    list = enqueue(list, newCommand("check", 1, t0 + 1));
    expect(list).toHaveLength(1);
    list = enqueue(list, newCommand("start_tally", 1, t0 + 2));
    expect(list.map((c) => c.type)).toEqual(["start_tally", "check"]);
    for (let i = 0; i < 30; i++) list = enqueue(list, { ...newCommand("restart", 1, t0 + 10 + i), status: "done" });
    expect(list.length).toBe(COMMANDS_KEPT);
  });

  it("hands waiting commands out once, oldest first, and records only answers to commands handed out", () => {
    let list: ConnectorCommand[] = [];
    const a = newCommand("check", 1, t0);
    const b = newCommand("start_tally", 1, t0 + 5);
    list = enqueue(enqueue(list, a), b);
    // an answer to a command not handed out yet is ignored
    expect(applyAcks(list, [{ id: a.id, ok: true, result: "x" }], t0 + 6)[1].status).toBe("queued");
    const took = takeQueued(list, t0 + 10);
    expect(took.deliver.map((d) => d.type)).toEqual(["check", "start_tally"]);
    expect(takeQueued(took.list, t0 + 20).deliver).toEqual([]);
    const acked = applyAcks(took.list, parseAcks([{ id: a.id, ok: true, result: "Tally answers on port 9000" }, { id: b.id, ok: false, result: "Tally was not found" }, { bad: 1 }]), t0 + 30);
    expect(acked.find((c) => c.id === a.id)).toMatchObject({ status: "done", result: "Tally answers on port 9000" });
    expect(acked.find((c) => c.id === b.id)).toMatchObject({ status: "failed", result: "Tally was not found" });
    // a second answer does not change it
    expect(applyAcks(acked, [{ id: a.id, ok: false, result: "again" }], t0 + 40).find((c) => c.id === a.id)?.status).toBe("done");
  });

  it("does not hand out a command that waited too long, and shows it as failed", () => {
    const c = newCommand("restart", 1, t0);
    expect(takeQueued([c], t0 + COMMAND_TIMEOUT_MS + 1).deliver).toEqual([]);
    expect(commandView(c, t0 + COMMAND_TIMEOUT_MS + 1)).toMatchObject({ status: "failed" });
    expect(commandView(c, t0 + 1000)).toMatchObject({ status: "queued" });
    expect(commandView({ ...c, status: "sent" }, t0 + COMMAND_TIMEOUT_MS + 1).result).toMatch(/did not answer/);
  });

  it("reads only well formed answers", () => {
    expect(parseAcks(null)).toEqual([]);
    expect(parseAcks([{ id: "", ok: true }, { id: "x", ok: "yes" }, { id: "y", ok: false }])).toEqual([{ id: "y", ok: false }]);
  });
});

describe("offline rule", () => {
  const p = { offlineMinutes: 10, startHour: 9, endHour: 19 };
  const base = { tokenHash: "h", createdAt: "2026-12-01T00:00:00Z", lastSeenAt: null as string | null, nextPollBy: 0 };
  it("knows office hours in India time", () => {
    expect(inWatchHours(DAY, p)).toBe(true);
    expect(inWatchHours(NIGHT, p)).toBe(false);
    expect(inWatchHours(Date.parse("2026-12-17T03:29:00Z"), p)).toBe(false); // 8:59 AM
    expect(inWatchHours(Date.parse("2026-12-17T03:30:00Z"), p)).toBe(true); // 9:00 AM
  });
  it("raises after the set minutes in office hours, keeps at night, resolves when back or not in use", () => {
    const seen = (msAgo: number, now: number) => ({ ...base, lastSeenAt: new Date(now - msAgo).toISOString(), nextPollBy: now - msAgo + 10_000 });
    expect(offlineDecision(seen(60_000, DAY), true, DAY, p)).toBe("resolve");
    expect(offlineDecision(seen(11 * 60_000, DAY), true, DAY, p)).toBe("raise");
    expect(offlineDecision(seen(60 * 60_000, NIGHT), true, NIGHT, p)).toBe("keep");
    expect(offlineDecision(seen(60 * 60_000, DAY), false, DAY, p)).toBe("resolve");
    expect(offlineDecision({ ...seen(60 * 60_000, DAY), tokenHash: "" }, true, DAY, p)).toBe("resolve");
    // a connector that said it would be back in 10 minutes (night poll) is not offline before that
    expect(offlineDecision({ ...base, lastSeenAt: new Date(DAY - 12 * 60_000).toISOString(), nextPollBy: DAY - 2 * 60_000 }, true, DAY, p)).toBe("resolve");
    // never checked in: counted from when the key was made
    expect(offlineDecision(base, true, DAY, p)).toBe("raise");
  });
});

describe("Tally not answering rule (31 Dec 2026)", () => {
  const p = { startHour: 9, endHour: 19, tallyDownMinutes: 60 };
  const run = (minsAgo: number, now: number, status = "error", connectionError = status === "error") => ({ status, startedAt: now - minsAgo * 60_000, finished: true, connectionError });
  it("raises after an hour of connection failures in office hours, counted from the first failure after the last good run", () => {
    const r = tallyDownDecision([run(5, DAY), run(20, DAY), run(70, DAY), run(90, DAY, "ok")], true, DAY, p);
    expect(r.decision).toBe("raise");
    expect(r.since).toBe(DAY - 70 * 60_000);
    expect(r.lastGood).toBe(DAY - 90 * 60_000);
  });
  it("does not raise before the hour, keeps at night, and resolves when a run works or sync is off", () => {
    expect(tallyDownDecision([run(5, DAY), run(30, DAY), run(40, DAY, "ok")], true, DAY, p).decision).toBe("resolve");
    expect(tallyDownDecision([run(5, NIGHT), run(300, NIGHT)], true, NIGHT, p).decision).toBe("keep");
    expect(tallyDownDecision([run(5, DAY, "ok"), run(20, DAY), run(300, DAY)], true, DAY, p).decision).toBe("resolve");
    expect(tallyDownDecision([run(5, DAY), run(300, DAY)], false, DAY, p).decision).toBe("resolve");
    expect(tallyDownDecision([], true, DAY, p).decision).toBe("resolve");
  });
  it("ignores data errors and runs still going", () => {
    expect(tallyDownDecision([run(5, DAY, "error", false), run(300, DAY)], true, DAY, p).decision).toBe("resolve");
    expect(tallyDownDecision([{ status: "ok", startedAt: DAY - 60_000, finished: false, connectionError: false }, run(5, DAY), run(300, DAY)], true, DAY, p).decision).toBe("raise");
  });
  it("reads the port from the connector error", () => {
    expect(portInError("Tally did not answer on this PC (port 9001). Check that Tally is open")).toBe(9001);
    expect(portInError("The Tally PC did not answer in time")).toBeNull();
  });
});

describe("connector file", () => {
  it("has every placeholder, and only plain ASCII so Windows PowerShell 5.1 reads it", () => {
    for (const ph of ["__CRM_URL__", "__CONNECTOR_KEY__", "__READ_ONLY__", "__TALLY_PORT__"]) expect(SCRIPT).toContain(ph);
    expect(/[^\x00-\x7f]/.test(SCRIPT)).toBe(false);
  });
  it("is filled with the CRM address, key, direction and port, with Windows line ends", () => {
    const out = fillConnectorScript(SCRIPT, { crmUrl: "https://crm.example.com", key: "lbetc_abc", readOnly: true, tallyPort: 9001 });
    expect(out).not.toMatch(/__[A-Z_]+__/);
    expect(out).toContain("$CrmUrl    = 'https://crm.example.com'");
    expect(out).toContain("$Key       = 'lbetc_abc'");
    expect(out).toContain("$PortText  = '9001'");
    expect(out).toContain("'1' -ne '0'");
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
    expect(fillConnectorScript("p='__TALLY_PORT__' r='__READ_ONLY__'", { crmUrl: "", key: "", readOnly: false, tallyPort: 0 })).toBe("p='9000' r='0'");
  });
  it("still refuses Import requests while read-only, and takes read-only from the CRM's answer", () => {
    expect(SCRIPT).toMatch(/if \(\$script:ReadOnly -and \(\[string\]\$Job\.xml -match '<TALLYREQUEST>\\s\*Import'\)\)/);
    expect(SCRIPT).toMatch(/\$script:ReadOnly = \$ro/);
  });
});
