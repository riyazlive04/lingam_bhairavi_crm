/**
 * LBE Tally Connector, server side (v6). Maintainer: Sirah Digital.
 *
 * For a Tally that runs on an office PC. A small PowerShell program on that PC (public/tally-connector.ps1)
 * only makes outgoing HTTPS calls to the CRM:
 *   GET  /api/tally-agent/poll   -> { action: "job", id, xml } | { action: "idle", wait }
 *   POST /api/tally-agent/reply  <- { id, ok, status, body, error }
 * It hands each XML message to Tally on 127.0.0.1 and posts Tally's reply back. The sync itself still runs here,
 * through relayTransport(), so nothing about the sync logic changes. Tally gets no public address.
 *
 * Security: one random key per connector (shown once, stored as a SHA-256 hash, replaced or removed from the
 * Tally page); the endpoints accept nothing but that key; the connector only ever talks to Tally on its own PC.
 *
 * State lives in settings key "tally.agent" and is changed with jsonb merges, so the connector's frequent
 * "last seen" writes never overwrite a sync request made at the same moment.
 */
import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { settings, tallyAgentJobs, tallySyncRuns } from "@/db/schema";
import type { TallyConfig } from "./config";
import { TallyConnectionError, type SyncTrigger, type Transport } from "./sync";

export const AGENT_STATE_KEY = "tally.agent";
/** a run holds the lock at most this long (a crashed run frees it after this) */
export const RUN_LOCK_MS = 3 * 60_000;
/** how long the sync waits for the PC to answer one message */
export const RELAY_WAIT_MS = 25_000;
/** idle poll gap: short during office hours so Sync now starts within seconds; long at night so the database can sleep */
export const DAY_WAIT_S = 10;
export const NIGHT_WAIT_S = 600;
/** budget for one relayed run (the poll route allows 60 s) */
export const RELAY_BUDGET_MS = 30_000;

export type RequestKind = "manual" | "preview" | "cron";
export type AgentState = {
  tokenHash: string;
  hint: string;
  createdAt: string | null;
  lastSeenAt: string | null;
  /** epoch ms by which the next poll is expected (online = now is before this plus a minute) */
  nextPollBy: number;
  host: string | null;
  version: string | null;
  requestedAt: string | null;
  requestedKind: RequestKind | null;
  requestedBy: number | null;
  runLockAt: number;
};

const EMPTY: AgentState = {
  tokenHash: "", hint: "", createdAt: null, lastSeenAt: null, nextPollBy: 0, host: null, version: null,
  requestedAt: null, requestedKind: null, requestedBy: null, runLockAt: 0,
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rowsOf = <T>(r: unknown) => ((r as { rows?: T[] }).rows ?? []) as T[];

export async function loadAgentState(db: Pick<DB, "select">): Promise<AgentState> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, AGENT_STATE_KEY));
  const v = (row?.value && typeof row.value === "object" ? row.value : {}) as Partial<AgentState>;
  return { ...EMPTY, ...v };
}

/** Merges fields into the stored state (atomic jsonb merge, creates the row if missing). */
export async function patchAgentState(db: DB, patch: Partial<AgentState>): Promise<void> {
  const json = JSON.stringify(patch);
  await db.execute(sql`INSERT INTO settings(key, value) VALUES (${AGENT_STATE_KEY}, ${json}::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = settings.value || ${json}::jsonb`);
}

// ---------------------------------------------------------------- key

/** Makes a new connector key, replacing any old one (the old connector stops working). Returns the key once. */
export async function createAgentKey(db: DB): Promise<string> {
  const token = `lbetc_${randomBytes(32).toString("base64url")}`;
  await patchAgentState(db, { tokenHash: sha(token), hint: token.slice(-4), createdAt: new Date().toISOString(), lastSeenAt: null, nextPollBy: 0, host: null, version: null });
  return token;
}

export async function removeAgentKey(db: DB): Promise<void> {
  await patchAgentState(db, { tokenHash: "", hint: "", lastSeenAt: null, nextPollBy: 0, host: null, version: null, requestedAt: null, requestedKind: null });
}

/** Checks "Authorization: Bearer <key>" against the stored hash, in constant time. */
export function keyMatches(state: AgentState, authorization: string | null): boolean {
  const m = /^Bearer\s+(\S{20,200})$/.exec(authorization ?? "");
  if (!m || !state.tokenHash) return false;
  const a = Buffer.from(sha(m[1]), "hex");
  const b = Buffer.from(state.tokenHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------------------------------------------------------------- status

export function agentOnline(state: AgentState, now = Date.now()): boolean {
  return !!state.tokenHash && !!state.lastSeenAt && now < state.nextPollBy + 60_000;
}

export const lockHeld = (state: AgentState, now = Date.now()) => now - (state.runLockAt || 0) < RUN_LOCK_MS;

/** Office hours in India (7:00 to 21:00 IST): automatic syncs run and the connector checks in every few seconds. */
export function officeHours(now = Date.now()): boolean {
  const h = new Date(now + 5.5 * 3600_000).getUTCHours();
  return h >= 7 && h < 21;
}

/** Asks the connector to run a sync (or a preview) at its next check-in. */
export async function requestAgentRun(db: DB, kind: RequestKind, userId: number | null): Promise<void> {
  await patchAgentState(db, { requestedAt: new Date().toISOString(), requestedKind: kind, requestedBy: userId });
}

/** Takes the run lock if it is free. Clears the pending request in the same statement. */
export async function claimRunLock(db: DB, now = Date.now()): Promise<boolean> {
  const r = await db.execute(sql`UPDATE settings
    SET value = value || jsonb_build_object('runLockAt', ${now}::bigint, 'requestedAt', null, 'requestedKind', null)
    WHERE key = ${AGENT_STATE_KEY} AND COALESCE((value->>'runLockAt')::bigint, 0) < ${now - RUN_LOCK_MS}::bigint
    RETURNING key`);
  return rowsOf(r).length > 0;
}

export async function releaseRunLock(db: DB): Promise<void> {
  await patchAgentState(db, { runLockAt: 0 });
}

/** Whether an automatic run is due: office hours, the interval has passed, or the last run stopped early with progress. */
export async function autoRunDue(db: DB, cfg: TallyConfig, now = Date.now()): Promise<boolean> {
  if (!cfg.enabled || cfg.mode !== "agent" || !officeHours(now)) return false;
  const [last] = await db.select({ startedAt: tallySyncRuns.startedAt, finishedAt: tallySyncRuns.finishedAt, counts: tallySyncRuns.counts })
    .from(tallySyncRuns).where(ne(tallySyncRuns.trigger, "preview")).orderBy(desc(tallySyncRuns.id)).limit(1);
  if (!last) return cfg.autoSyncMinutes > 0;
  const c = (last.counts ?? {}) as { stoppedEarly?: boolean; pushed?: Record<string, number>; importAdvanced?: boolean; importRetry?: boolean };
  // progress: records sent (2-way), voucher windows read from Tally, or a smaller window to try next. Each of these
  // ends by itself: sending and reading run out of records, and the window cannot shrink below one day.
  const progressed = Object.values(c.pushed ?? {}).some((n) => Number(n) > 0) || !!c.importAdvanced || !!c.importRetry;
  // a big first sync continues straight away, a few runs in a row, while it is still moving forward
  if (c.stoppedEarly && progressed && last.finishedAt && now - new Date(last.finishedAt).getTime() < 10 * 60_000) return true;
  if (cfg.autoSyncMinutes === 0) return false;
  return now - new Date(last.startedAt).getTime() >= cfg.autoSyncMinutes * 60_000;
}

// ---------------------------------------------------------------- relay

/** Transport used by the sync in connector mode: writes the message for the PC and waits for Tally's reply. */
export function relayTransport(db: DB, o: { waitMs?: number; pollMs?: number } = {}): Transport {
  let checked = false;
  return async (xml) => {
    if (!checked) {
      checked = true;
      const st = await loadAgentState(db);
      if (!st.tokenHash) throw new TallyConnectionError("The LBE Tally Connector is not set up. Set it up on the Overview tab");
      if (!agentOnline(st)) throw new TallyConnectionError(`The Tally PC is offline${st.lastSeenAt ? ` (last seen ${new Date(st.lastSeenAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })})` : ""}. Switch on the PC, log in and open Tally`);
    }
    const [job] = await db.insert(tallyAgentJobs).values({ request: xml }).returning({ id: tallyAgentJobs.id });
    const deadline = Date.now() + (o.waitMs ?? RELAY_WAIT_MS);
    while (Date.now() < deadline) {
      await sleep(o.pollMs ?? 80);
      const [row] = await db.select({ status: tallyAgentJobs.status, response: tallyAgentJobs.response, error: tallyAgentJobs.error })
        .from(tallyAgentJobs).where(eq(tallyAgentJobs.id, job.id));
      if (row?.status === "done") return row.response ?? "";
      if (row?.status === "error") throw new TallyConnectionError(row.error || "The Tally PC could not pass the message to Tally");
    }
    await db.update(tallyAgentJobs).set({ status: "expired" })
      .where(and(eq(tallyAgentJobs.id, job.id), inArray(tallyAgentJobs.status, ["pending", "taken"])));
    throw new TallyConnectionError("The Tally PC did not answer in time. Check that the PC is on, the LBE Tally Connector is running and Tally is open with the company loaded");
  };
}

/** Hands the oldest waiting message to the connector (each message goes to exactly one poll). */
export async function claimNextJob(db: DB): Promise<{ id: number; xml: string } | null> {
  const r = await db.execute(sql`UPDATE tally_agent_jobs SET status = 'taken', taken_at = now()
    WHERE id = (SELECT id FROM tally_agent_jobs WHERE status = 'pending' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id, request`);
  const row = rowsOf<{ id: number; request: string }>(r)[0];
  return row ? { id: Number(row.id), xml: row.request } : null;
}

export const replySchema = z.object({
  id: z.number().int().positive(),
  ok: z.boolean(),
  status: z.number().int().min(0).max(999).nullish(),
  body: z.string().max(4_000_000).nullish(),
  error: z.string().max(2000).nullish(),
});
export type AgentReply = z.infer<typeof replySchema>;

/** Stores the connector's answer. Only a message that was handed out and is still awaited can be answered. */
export async function completeJob(db: DB, r: AgentReply): Promise<boolean> {
  const status = r.status ?? 0;
  const ok = r.ok && status >= 200 && status < 300;
  const error = ok ? null : r.ok ? `Tally answered HTTP ${status}` : (r.error || "The Tally PC could not reach Tally");
  const done = await db.update(tallyAgentJobs)
    .set({ status: ok ? "done" : "error", response: ok ? (r.body ?? "") : null, error, doneAt: new Date() })
    .where(and(eq(tallyAgentJobs.id, r.id), eq(tallyAgentJobs.status, "taken")))
    .returning({ id: tallyAgentJobs.id });
  return done.length > 0;
}

/** Old messages are kept a day for troubleshooting, then removed. */
export async function pruneJobs(db: DB): Promise<void> {
  await db.delete(tallyAgentJobs).where(lt(tallyAgentJobs.createdAt, new Date(Date.now() - 24 * 3600_000)));
}

// ---------------------------------------------------------------- one poll

export type PollResult = { status: 200 | 401; body: { action: "job"; id: number; xml: string } | { action: "idle"; wait: number } | { error: string } };
export type RunStarter = (trigger: SyncTrigger, userId: number | null) => void;

/**
 * One check-in from the connector. Hands over a waiting message; while a run is going, waits up to longPollMs
 * for its next message; otherwise starts a requested or due run (through startRun, which the route wires to
 * next/server after()) and tells the connector when to come back.
 */
export async function handlePoll(db: DB, o: {
  authorization: string | null; host?: string | null; version?: string | null;
  loadConfig: () => Promise<TallyConfig>; startRun: RunStarter; now?: () => number; longPollMs?: number;
}): Promise<PollResult> {
  const now = o.now ?? Date.now;
  const state = await loadAgentState(db);
  if (!keyMatches(state, o.authorization)) return { status: 401, body: { error: "This connector key is not valid. Set up the connector again from the Tally page" } };

  let job = await claimNextJob(db);
  if (!job && lockHeld(state, now())) {
    const until = now() + (o.longPollMs ?? 10_000);
    while (!job && now() < until) { await sleep(100); job = await claimNextJob(db); }
  }

  let wait = officeHours(now()) ? DAY_WAIT_S : NIGHT_WAIT_S;
  if (!job && !lockHeld(state, now())) {
    const cfg = await o.loadConfig();
    const kind: SyncTrigger | null = state.requestedAt
      ? (state.requestedKind === "preview" ? "preview" : state.requestedKind === "cron" ? "cron" : "manual")
      : (await autoRunDue(db, cfg, now())) ? "auto" : null;
    if (kind && (kind === "preview" || cfg.enabled) && cfg.mode === "agent" && (await claimRunLock(db, now()))) {
      o.startRun(kind, state.requestedAt ? state.requestedBy : null);
      wait = 0;
    } else if (kind && state.requestedAt && (!cfg.enabled || cfg.mode !== "agent")) {
      await patchAgentState(db, { requestedAt: null, requestedKind: null });
    }
  }
  if (job) wait = 0;

  await patchAgentState(db, {
    lastSeenAt: new Date(now()).toISOString(), nextPollBy: now() + wait * 1000,
    host: (o.host ?? "").replace(/[^\w .-]/g, "").slice(0, 60) || state.host,
    version: (o.version ?? "").replace(/[^\w.-]/g, "").slice(0, 20) || state.version,
  });
  return job ? { status: 200, body: { action: "job", id: job.id, xml: job.xml } } : { status: 200, body: { action: "idle", wait } };
}

// ---------------------------------------------------------------- one reply

export type ReplyResult = { status: 200 | 400 | 401; body: { ok: boolean; action?: "job"; id?: number; xml?: string } | { error: string } };

/**
 * Tally's answer to one message. While a run is going, the response also carries the run's next message
 * (waiting up to waitNextMs for it), which saves the connector a round trip per record.
 */
export async function handleReply(db: DB, o: { authorization: string | null; payload: unknown; waitNextMs?: number }): Promise<ReplyResult> {
  const state = await loadAgentState(db);
  if (!keyMatches(state, o.authorization)) return { status: 401, body: { error: "This connector key is not valid" } };
  const parsed = replySchema.safeParse(o.payload);
  if (!parsed.success) return { status: 400, body: { error: "Bad reply" } };
  const stored = await completeJob(db, parsed.data);
  let next: { id: number; xml: string } | null = null;
  if (stored && lockHeld(state)) {
    const until = Date.now() + (o.waitNextMs ?? 2000);
    while (!next && Date.now() < until) {
      next = await claimNextJob(db);
      if (!next) await sleep(40);
    }
  }
  return { status: 200, body: next ? { ok: stored, action: "job", id: next.id, xml: next.xml } : { ok: stored } };
}
