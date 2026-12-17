/**
 * Tally PC watch agent: an alert for the admin and the accounts team when the LBE Tally Connector has not checked in
 * for a while during office hours, resolved by itself when it is back. The rule is offlineDecision() in
 * src/lib/tally/connector.ts (unit tested). Runs with the other agents, every 5 minutes from the ops cron
 * (/api/cron/tally-watch) and straight after the connector comes back. Deterministic, no AI. Maintainer: Sirah Digital.
 */
import "server-only";
import type { DB } from "@/db";
import { fmtDateTime, todayIST } from "@/lib/format";
import { loadAgentState, patchAgentState } from "@/lib/tally/agent";
import { loadTallyConfig } from "@/lib/tally/config";
import { DEFAULT_WATCH, offlineDecision, type WatchParams } from "@/lib/tally/connector";
import { defineAgent, numericParams } from "./define";
import type { AlertDraft } from "./types";

export const TALLY_WATCH_KEY = "tally_connector";
const ROLES = ["admin", "accounts"] as const;
export const offlineKey = (role: (typeof ROLES)[number]) => `tally:connector-offline:${role}`;

const meta = {
  offlineMinutes: { label: "Alert when the Tally PC has not checked in for (minutes)", min: 5, max: 240, unit: "minutes" },
  startHour: { label: "Office hours start (hour, 24 hour clock)", hint: "No new alert before this hour. India time.", min: 0, max: 23 },
  endHour: { label: "Office hours end (hour, 24 hour clock)", hint: "No new alert from this hour. India time.", min: 1, max: 24 },
};

/** The drafts for one check: raise, resolve (no drafts) or keep (no drafts, and nothing is resolved). */
export async function tallyWatchDrafts(db: DB, params: WatchParams, now = Date.now()): Promise<{ alerts: AlertDraft[]; keep: boolean }> {
  const [state, cfg] = await Promise.all([loadAgentState(db), loadTallyConfig(db)]);
  const decision = offlineDecision(state, cfg.mode === "agent", now, params);
  if (decision !== "raise") return { alerts: [], keep: decision === "keep" };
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
  return { alerts, keep: false };
}

export const tallyConnectorAgent = defineAgent({
  key: TALLY_WATCH_KEY,
  name: "Tally PC watch",
  description: "Tells the admin and the accounts team when the Tally PC (LBE Tally Connector) has not checked in for a while during office hours, and clears the alert by itself when it is back.",
  ownerRole: "admin",
  defaultParams: { ...DEFAULT_WATCH },
  paramSchema: numericParams(meta),
  paramMeta: meta,
  minutesSavedPerAlert: 15,
  async run({ db, params }) {
    const r = await tallyWatchDrafts(db, params);
    return { alerts: r.alerts, resolveKeys: r.keep ? () => [] : undefined };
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
  const params = { ...DEFAULT_WATCH, ...(rule?.params ?? {}) } as WatchParams;
  const r = await tallyWatchDrafts(db, params, now);
  const a = await applyDrafts(db, TALLY_WATCH_KEY, r.alerts, todayIST(), r.keep ? () => [] : undefined);
  return { raised: a.created + a.reopened, resolved: a.resolved };
}
