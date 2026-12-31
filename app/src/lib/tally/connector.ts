/**
 * LBE Tally Connector: shared rules with no database (safe for the browser and for tests).
 * The connector version, the status report it sends with each check-in, remote commands, the offline rule
 * and filling the connector file. Server side: ./agent.ts. Maintainer: Sirah Digital.
 */
import { z } from "zod";

/** The connector version in public/tally-connector.ps1. Raise both together: connectors older than this update themselves. */
export const CONNECTOR_VERSION = "1.2";
/** connectors from this version on send a status report and take commands */
export const COMMANDS_FROM_VERSION = "1.2";

/** -1, 0 or 1 for dotted versions such as 1.2 and 1.10 (anything unreadable counts as 0). */
export function compareVersions(a: string | null | undefined, b: string | null | undefined): number {
  const pa = String(a ?? "").split(".").map((x) => Number.parseInt(x, 10) || 0);
  const pb = String(b ?? "").split(".").map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

export const takesCommands = (version: string | null | undefined) => !!version && compareVersions(version, COMMANDS_FROM_VERSION) >= 0;

// ---------------------------------------------------------------- status report

const text = (max: number) => z.preprocess((v) => (v == null ? null : String(v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) || null), z.string().nullable());
const flag = z.preprocess((v) => (typeof v === "boolean" ? v : v === "true" || v === 1 || v === "1" ? true : v === "false" || v === 0 || v === "0" ? false : null), z.boolean().nullable());
const int = (max: number) => z.preprocess((v) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : Number.NaN;
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : null;
}, z.number().nullable());

const statusSchema = z.object({
  version: text(20).optional(),
  tallyReachable: flag.optional(),
  tallyRunning: flag.optional(),
  tallyPort: int(65535).optional(),
  company: text(200).optional(),
  readOnly: flag.optional(),
  lastError: text(400).optional(),
  windowsUser: text(80).optional(),
  pc: text(60).optional(),
  uptimeMinutes: int(10_000_000).optional(),
  tallyExe: text(260).optional(),
  lastTallyStart: text(40).optional(),
});

export type ConnectorStatus = {
  version: string | null; tallyReachable: boolean | null; tallyRunning: boolean | null; tallyPort: number | null;
  company: string | null; readOnly: boolean | null; lastError: string | null; windowsUser: string | null; pc: string | null;
  uptimeMinutes: number | null; tallyExe: string | null; lastTallyStart: string | null;
};

/** Reads the status report from a check-in. Anything missing or malformed becomes null; no report at all gives null. */
export function parseConnectorStatus(raw: unknown): ConnectorStatus | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = statusSchema.safeParse(raw);
  if (!r.success) return null;
  const s = r.data;
  return {
    version: s.version ?? null, tallyReachable: s.tallyReachable ?? null, tallyRunning: s.tallyRunning ?? null, tallyPort: s.tallyPort ?? null,
    company: s.company ?? null, readOnly: s.readOnly ?? null, lastError: s.lastError ?? null, windowsUser: s.windowsUser ?? null, pc: s.pc ?? null,
    uptimeMinutes: s.uptimeMinutes ?? null, tallyExe: s.tallyExe ?? null, lastTallyStart: s.lastTallyStart ?? null,
  };
}

// ---------------------------------------------------------------- remote commands

export const COMMAND_TYPES = ["check", "start_tally", "restart", "update", "apply_direction"] as const;
export type CommandType = (typeof COMMAND_TYPES)[number];
export const COMMAND_LABEL: Record<CommandType, string> = {
  check: "Check now",
  start_tally: "Start Tally",
  restart: "Restart connector",
  update: "Update connector",
  apply_direction: "Apply sync direction",
};

export type CommandStatus = "queued" | "sent" | "done" | "failed";
export type ConnectorCommand = {
  id: string;
  type: CommandType;
  status: CommandStatus;
  queuedAt: string;
  queuedBy: number | null;
  sentAt: string | null;
  doneAt: string | null;
  result: string | null;
};

/** a command nobody picked up or answered in this time shows as failed */
export const COMMAND_TIMEOUT_MS = 15 * 60_000;
/** the latest commands kept for the page */
export const COMMANDS_KEPT = 15;

export const ackSchema = z.object({
  id: z.string().trim().min(1).max(40),
  ok: z.boolean(),
  result: z.string().max(2000).nullish(),
});
export type CommandAck = z.infer<typeof ackSchema>;

/** Reads the acknowledgements in a check-in; bad entries are skipped. */
export function parseAcks(raw: unknown): CommandAck[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).flatMap((a) => {
    const r = ackSchema.safeParse(a);
    return r.success ? [r.data] : [];
  });
}

export function newCommand(type: CommandType, userId: number | null, now = Date.now()): ConnectorCommand {
  const id = `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return { id, type, status: "queued", queuedAt: new Date(now).toISOString(), queuedBy: userId, sentAt: null, doneAt: null, result: null };
}

/** Adds a command to the list (newest first). A command of the same type still waiting is replaced, not repeated. */
export function enqueue(list: ConnectorCommand[], cmd: ConnectorCommand): ConnectorCommand[] {
  return [cmd, ...list.filter((c) => !(c.type === cmd.type && c.status === "queued"))].slice(0, COMMANDS_KEPT);
}

/** Marks waiting commands as handed to the connector; returns the new list and what to deliver (oldest first). */
export function takeQueued(list: ConnectorCommand[], now = Date.now()): { list: ConnectorCommand[]; deliver: { id: string; type: CommandType }[] } {
  const deliver: { id: string; type: CommandType }[] = [];
  const next = list.map((c) => {
    if (c.status !== "queued" || now - Date.parse(c.queuedAt) > COMMAND_TIMEOUT_MS) return c;
    deliver.push({ id: c.id, type: c.type });
    return { ...c, status: "sent" as const, sentAt: new Date(now).toISOString() };
  });
  return { list: next, deliver: deliver.reverse() };
}

/** Records the connector's answers. Only a command that was handed out can be answered, once. */
export function applyAcks(list: ConnectorCommand[], acks: CommandAck[], now = Date.now()): ConnectorCommand[] {
  if (!acks.length) return list;
  const by = new Map(acks.map((a) => [a.id, a]));
  return list.map((c) => {
    const a = by.get(c.id);
    if (!a || c.status !== "sent") return c;
    return { ...c, status: a.ok ? "done" : "failed", doneAt: new Date(now).toISOString(), result: (a.result ?? "").slice(0, 2000) || null };
  });
}

/** What the page shows: a command left waiting too long counts as failed. */
export function commandView(c: ConnectorCommand, now = Date.now()): { status: CommandStatus; result: string | null } {
  if ((c.status === "queued" || c.status === "sent") && now - Date.parse(c.queuedAt) > COMMAND_TIMEOUT_MS) {
    return { status: "failed", result: c.status === "queued" ? "The connector did not check in to collect it" : "The connector did not answer" };
  }
  return { status: c.status, result: c.result };
}

// ---------------------------------------------------------------- offline alert

export type WatchParams = { offlineMinutes: number; startHour: number; endHour: number };
export const DEFAULT_WATCH: WatchParams = { offlineMinutes: 10, startHour: 9, endHour: 19 };

/** Whether now (India time) is inside the watch hours, start hour inclusive, end hour exclusive. */
export function inWatchHours(now: number, p: Pick<WatchParams, "startHour" | "endHour">): boolean {
  const ist = new Date(now + 5.5 * 3600_000);
  const h = ist.getUTCHours() + ist.getUTCMinutes() / 60;
  return h >= p.startHour && h < p.endHour;
}

/**
 * The offline rule. raise: the connector is set up, Tally runs through it, it has not checked in for the set minutes and
 * it is office hours. resolve: it is back (or no longer in use). keep: still offline outside office hours, so an alert
 * already raised stays open but no new one is made.
 */
export function offlineDecision(
  s: { tokenHash: string; lastSeenAt: string | null; createdAt: string | null; nextPollBy: number },
  agentMode: boolean,
  now: number,
  p: WatchParams,
): "raise" | "resolve" | "keep" {
  if (!agentMode || !s.tokenHash) return "resolve";
  const seen = Date.parse(s.lastSeenAt ?? s.createdAt ?? "") || 0;
  // the connector says when it will be back (up to 10 minutes at night): count from then
  const due = Math.max(seen, s.nextPollBy || 0);
  if (now - due < p.offlineMinutes * 60_000) return "resolve";
  return inWatchHours(now, p) ? "raise" : "keep";
}

/** How long Tally may refuse the connector (PC online) before the "Tally is not answering" alert, in minutes. */
export const DEFAULT_TALLY_DOWN_MINUTES = 60;

/** A finished sync run, as the Tally watch reads it. */
export type WatchRun = { status: string; startedAt: number; finished: boolean; connectionError: boolean };

/**
 * 31 Dec 2026: the "Tally is not answering" rule. The connector checks in (the PC is on) but every sync since the last
 * one that worked failed because Tally itself did not answer (closed, no company open, or its port switched off).
 * Before this the CRM stayed quiet: syncs failed for two weeks and nobody was told.
 * raise: the newest finished run failed on the connection, the failing started at least downMinutes ago and it is
 * office hours. keep: same, outside office hours (an open alert stays). resolve: a run worked again, sync is off, or
 * the newest failure is something else (data errors are shown on the Tally page).
 * Returns when the failing started (first failed run after the last good one) for the alert text.
 */
export function tallyDownDecision(
  runs: readonly WatchRun[],
  syncOn: boolean,
  now: number,
  p: Pick<WatchParams, "startHour" | "endHour"> & { tallyDownMinutes?: number },
): { decision: "raise" | "resolve" | "keep"; since: number | null; lastGood: number | null } {
  const done = runs.filter((r) => r.finished).sort((a, b) => b.startedAt - a.startedAt);
  const good = done.find((r) => r.status !== "error");
  const lastGood = good?.startedAt ?? null;
  const newest = done[0];
  if (!syncOn || !newest || newest.status !== "error" || !newest.connectionError) return { decision: "resolve", since: null, lastGood };
  const failing = done.filter((r) => r.status === "error" && (lastGood == null || r.startedAt > lastGood));
  const since = failing.length ? Math.min(...failing.map((r) => r.startedAt)) : newest.startedAt;
  const mins = p.tallyDownMinutes ?? DEFAULT_TALLY_DOWN_MINUTES;
  if (now - since < mins * 60_000) return { decision: "resolve", since, lastGood };
  return { decision: inWatchHours(now, p) ? "raise" : "keep", since, lastGood };
}

/** The Tally port named in a connector error ("... on this PC (port 9001) ..."), if any. */
export const portInError = (message: string | null | undefined): number | null => {
  const m = /port (\d{2,5})/i.exec(message ?? "");
  return m ? Number(m[1]) : null;
};

// ---------------------------------------------------------------- the connector file

/** Fills the placeholders in public/tally-connector.ps1. Windows line ends, so Notepad and PowerShell 5.1 read it well. */
export function fillConnectorScript(template: string, v: { crmUrl: string; key: string; readOnly: boolean; tallyPort?: number | null }): string {
  const port = v.tallyPort && v.tallyPort > 0 && v.tallyPort < 65536 ? String(Math.round(v.tallyPort)) : "9000";
  return template
    .replaceAll("__CRM_URL__", v.crmUrl)
    .replaceAll("__CONNECTOR_KEY__", v.key)
    .replaceAll("__READ_ONLY__", v.readOnly ? "1" : "0")
    .replaceAll("__TALLY_PORT__", port)
    .replace(/\r?\n/g, "\r\n");
}
