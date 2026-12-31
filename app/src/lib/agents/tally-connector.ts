/**
 * Tally PC watch agent: an alert for the admin and the accounts team when the LBE Tally Connector has not checked in
 * for a while during office hours, resolved by itself when it is back. The rule is offlineDecision() in
 * src/lib/tally/connector.ts (unit tested). Runs with the other agents, every 5 minutes from the ops cron
 * (/api/cron/tally-watch) and straight after the connector comes back. Deterministic, no AI. Maintainer: Sirah Digital.
 *
 * 31 Dec 2026: also "Tally is not answering": the PC is online but every sync since the last good one failed because
 * Tally did not answer (closed, no company, port off) for an hour in office hours. Rule: tallyDownDecision().
 */
import "server-only";
import { desc, gte } from "drizzle-orm";
import type { DB } from "@/db";
import { tallySyncRuns } from "@/db/schema";
import { fmtDateTime, todayIST } from "@/lib/format";
import { loadAgentState, patchAgentState } from "@/lib/tally/agent";
import { loadTallyConfig } from "@/lib/tally/config";
import { DEFAULT_TALLY_DOWN_MINUTES, DEFAULT_WATCH, offlineDecision, portInError, tallyDownDecision, type WatchParams, type WatchRun } from "@/lib/tally/connector";
import { defineAgent, numericParams } from "./define";
import type { AlertDraft } from "./types";

export const TALLY_WATCH_KEY = "tally_connector";
const ROLES = ["admin", "accounts"] as const;
export const offlineKey = (role: (typeof ROLES)[number]) => `tally:connector-offline:${role}`;
export const tallyDownKey = (role: (typeof ROLES)[number]) => `tally:not-answering:${role}`;
type Params = WatchParams & { tallyDownMinutes?: number };
const OFFLINE_PREFIX = "tally:connector-offline:";
const DOWN_PREFIX = "tally:not-answering:";
/** resolveKeys for the engine: resolve every open alert except the kept kinds */
const resolveExcept = (keep: string[]) => keep.length ? (open: string[]) => open.filter((k) => !keep.some((p) => k.startsWith(p))) : undefined;

const meta = {
  offlineMinutes: { label: "Alert when the Tally PC has not checked in for (minutes)", min: 5, max: 240, unit: "minutes" },
  startHour: { label: "Office hours start (hour, 24 hour clock)", hint: "No new alert before this hour. India time.", min: 0, max: 23 },
  endHour: { label: "Office hours end (hour, 24 hour clock)", hint: "No new alert from this hour. India time.", min: 1, max: 24 },
  tallyDownMinutes: { label: "Alert when the PC is on but Tally has not answered for (minutes)", hint: "Every sync failed because Tally was closed or its port was off.", min: 15, max: 1440, unit: "minutes" },
};

/** Sync runs of the last 30 days, newest first (enough to find the last one that worked). */
async function recentRuns(db: DB, now: number): Promise<{ runs: WatchRun[]; lastMessage: string | null }> {
  const rows = await db.select({ status: tallySyncRuns.status, startedAt: tallySyncRuns.startedAt, finishedAt: tallySyncRuns.finishedAt, errors: tallySyncRuns.errors })
    .from(tallySyncRuns).where(gte(tallySyncRuns.startedAt, new Date(now - 30 * 86_400_000))).orderBy(desc(tallySyncRuns.startedAt)).limit(5000);
  const conn = (e: unknown) => Array.isArray(e) ? e.find((x) => x && typeof x === "object" && (x as { entityType?: unknown }).entityType === "connection") as { message?: string } | undefined : undefined;
  const runs = rows.map((r) => ({ status: r.status, startedAt: new Date(r.startedAt).getTime(), finished: r.finishedAt != null, connectionError: !!conn(r.errors) }));
  const newest = rows.find((r) => r.finishedAt != null);
  return { runs, lastMessage: newest ? conn(newest.errors)?.message ?? null : null };
}

/**
 * The drafts for one check. keep lists the alert key prefixes that stay open although no draft is made for them now
 * (still offline / still not answering outside office hours); every other open alert of this agent is resolved.
 */
export async function tallyWatchDrafts(db: DB, params: Params, now = Date.now()): Promise<{ alerts: AlertDraft[]; keep: string[] }> {
  const [state, cfg] = await Promise.all([loadAgentState(db), loadTallyConfig(db)]);
  const decision = offlineDecision(state, cfg.mode === "agent", now, params);
  if (decision !== "raise") {
    // the PC is on (or it is out of hours): is Tally itself answering?
    const { runs, lastMessage } = await recentRuns(db, now);
    const down = tallyDownDecision(runs, cfg.enabled && cfg.mode === "agent", now, { ...params, tallyDownMinutes: params.tallyDownMinutes ?? DEFAULT_TALLY_DOWN_MINUTES });
    const keep = [...(decision === "keep" ? [OFFLINE_PREFIX] : []), ...(down.decision !== "resolve" ? [DOWN_PREFIX] : [])];
    if (down.decision === "raise" && decision === "resolve") return { alerts: tallyDownDrafts(state.host, down.since!, down.lastGood, portInError(lastMessage)), keep: [] };
    return { alerts: [], keep };
  }
  const since = state.lastSeenAt ? `Last seen ${fmtDateTime(state.lastSeenAt)}${state.host ? ` on ${state.host}` : ""}.` : "The connector has not checked in yet.";
  const alerts = ROLES.map((role): AlertDraft => ({
    dedupeKey: offlineKey(role),
    severity: "warning",
    title: "The Tally PC is offline",
    message: `${since} Invoices and receipts cannot reach Tally until it is back. Check that the PC is on and logged in, then use Download repair file on the Tally sync page if it does not come back.`,
    link: "/integrations/tally",
    entityType: "tally_connector",
    assignedRole: role,
  }));
  if (!state.offlineAlerted) await patchAgentState(db, { offlineAlerted: true });
  return { alerts, keep: [] };
}

function tallyDownDrafts(host: string | null | undefined, since: number, lastGood: number | null, port: number | null): AlertDraft[] {
  const where = host ? `the Tally PC (${host})` : "the Tally PC";
  const p = port ? ` ${port}` : "";
  const message = `Tally sync has failed since ${fmtDateTime(new Date(since))}: ${where} is on and the connector is running, but Tally does not answer${port ? ` on port ${port}` : ""}, so nothing comes in from Tally.`
    + ` On that PC open TallyPrime with the company loaded, then use Sync now on the Tally sync page.`
    + ` If it still fails: in TallyPrime press F1 (Help) > Settings > Connectivity, set "TallyPrime acts as" to Both and the port to${p || " the connector's port"}, and restart Tally.`
    + (lastGood ? ` Last sync that worked: ${fmtDateTime(new Date(lastGood))}.` : "");
  return ROLES.map((role): AlertDraft => ({
    dedupeKey: tallyDownKey(role), severity: "warning", title: "Tally is not answering on the Tally PC", message,
    link: "/integrations/tally", entityType: "tally_connector", assignedRole: role,
  }));
}

export const tallyConnectorAgent = defineAgent({
  key: TALLY_WATCH_KEY,
  name: "Tally PC watch",
  description: "Tells the admin and the accounts team when the Tally PC (LBE Tally Connector) has not checked in for a while during office hours, or when the PC is on but Tally itself has not answered for an hour, and clears the alert by itself when it is back.",
  ownerRole: "admin",
  defaultParams: { ...DEFAULT_WATCH, tallyDownMinutes: DEFAULT_TALLY_DOWN_MINUTES },
  paramSchema: numericParams(meta),
  paramMeta: meta,
  minutesSavedPerAlert: 15,
  async run({ db, params }) {
    const r = await tallyWatchDrafts(db, params);
    return { alerts: r.alerts, resolveKeys: resolveExcept(r.keep) };
  },
});

/**
 * The frequent check (ops cron every 5 minutes, and a connector that comes back). Uses the engine's de-duplication but
 * records no agent run, so the on-login refresh of all agents still happens. Respects the agent being switched off.
 */
export async function runTallyWatch(db: DB, now = Date.now()): Promise<{ raised: number; resolved: number; skipped?: boolean }> {
  const { applyDrafts, loadAgentRules } = await import("./engine");
  const rule = (await loadAgentRules(db)).find((r) => r.agent.key === TALLY_WATCH_KEY);
  if (rule && !rule.enabled) return { raised: 0, resolved: 0, skipped: true };
  const params = { ...DEFAULT_WATCH, tallyDownMinutes: DEFAULT_TALLY_DOWN_MINUTES, ...(rule?.params ?? {}) } as Params;
  const r = await tallyWatchDrafts(db, params, now);
  const a = await applyDrafts(db, TALLY_WATCH_KEY, r.alerts, todayIST(), resolveExcept(r.keep));
  return { raised: a.created + a.reopened, resolved: a.resolved };
}
