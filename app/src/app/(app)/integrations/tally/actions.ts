"use server";
/** Tally sync page actions: save settings, test the connection, sync now. Maintainer: Sirah Digital. */
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";
import { loadTallyConfig, saveTallyConfig, sealSecret, tallyConfigSchema, type TallyConfig } from "@/lib/tally/config";
import { runTallySync, testTallyConnection } from "@/lib/tally/sync";
import { resetImportState } from "@/lib/tally/import";
import { agentOnline, createAgentKey, loadAgentState, removeAgentKey, requestAgentRun } from "@/lib/tally/agent";

const PAGE = "/integrations/tally";
const back = (kind: "ok" | "err", msg: string, tab?: string) => `${PAGE}?${tab ? `tab=${tab}&` : ""}${kind}=${encodeURIComponent(msg.slice(0, 400))}`;
const errMsg = (e: unknown) => (e instanceof z.ZodError ? e.issues.map((i) => i.message).join("; ") : publicError(e));

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const on = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";

const LEDGER_KEYS = ["sales", "purchase", "salesInterstate", "purchaseInterstate", "salesNoGst", "cgstOutput", "sgstOutput", "igstOutput", "cgstInput", "sgstInput", "igstInput", "roundOff", "cash", "bank"] as const;
const VTYPE_KEYS = ["sales", "purchase", "receipt", "payment", "creditNote", "debitNote"] as const;
const PULL_KEYS = ["customers", "vendors", "items", "sales", "purchases", "receipts", "payments", "creditNotes", "debitNotes", "openingBalances"] as const;
const PUSH_KEYS = ["customers", "vendors", "stockItems", "sales", "purchases", "receipts", "payments", "creditNotes", "debitNotes"] as const;

/** Builds the config from the form. Blank secret fields keep the stored secret; "clear" checkboxes remove it. */
function fromForm(f: FormData, current: TallyConfig): TallyConfig {
  const secret = (field: "password" | "headerValue") => {
    if (on(f, `clear_${field}`)) return "";
    const typed = String(f.get(`auth_${field}`) ?? "");
    return typed ? sealSecret(typed) : current.auth[field];
  };
  const authType = str(f, "auth_type");
  return {
    enabled: on(f, "enabled"),
    mode: str(f, "mode") === "live" ? "live" : str(f, "mode") === "agent" ? "agent" : "demo",
    url: str(f, "url"),
    company: str(f, "company"),
    chakraaCompany: str(f, "chakraaCompany"),
    invoiceMode: str(f, "invoiceMode") === "item" ? "item" : "accounting",
    startDate: str(f, "startDate"),
    pull: Object.fromEntries(PULL_KEYS.map((k) => [k, on(f, `pull_${k}`)])) as TallyConfig["pull"],
    ledgers: Object.fromEntries(LEDGER_KEYS.map((k) => [k, str(f, `ledger_${k}`)])) as TallyConfig["ledgers"],
    voucherTypes: Object.fromEntries(VTYPE_KEYS.map((k) => [k, str(f, `vtype_${k}`)])) as TallyConfig["voucherTypes"],
    push: Object.fromEntries(PUSH_KEYS.map((k) => [k, on(f, `push_${k}`)])) as TallyConfig["push"],
    auth: {
      type: authType === "basic" || authType === "header" ? authType : "none",
      username: str(f, "auth_username"),
      password: secret("password"),
      headerName: str(f, "auth_headerName"),
      headerValue: secret("headerValue"),
    },
    autoSyncMinutes: ([0, 15, 30, 60, 120] as const).find((n) => String(n) === str(f, "autoSyncMinutes")) ?? 60,
    direction: str(f, "direction") === "both" ? "both" : "pull",
  };
}

export async function saveTallySettingsAction(form: FormData) {
  const user = await requireWrite("integrations");
  let target: string;
  try {
    const db = await getDb();
    const current = await loadTallyConfig(db);
    const next = tallyConfigSchema.parse(fromForm(form, current));
    await saveTallyConfig(db, next);
    // never write secrets to the audit log
    await audit(db, user.id, "update", "tally_config", null, {
      enabled: next.enabled, mode: next.mode, url: next.url, company: next.company, invoiceMode: next.invoiceMode, startDate: next.startDate,
      push: next.push, pull: next.pull, authType: next.auth.type, autoSyncMinutes: next.autoSyncMinutes, direction: next.direction,
    });
    target = back("ok", next.enabled ? "Tally settings saved. Use Test connection to check them" : "Tally settings saved. Sync is turned off", "settings");
  } catch (e) {
    target = back("err", errMsg(e), "settings");
  }
  revalidatePath(PAGE);
  redirect(target);
}

export async function testTallyConnectionAction() {
  const user = await requireWrite("integrations");
  let target: string;
  try {
    const db = await getDb();
    const r = await testTallyConnection(db);
    await audit(db, user.id, "test", "tally_config", null, { ok: r.ok });
    target = back(r.ok ? "ok" : "err", r.message);
  } catch (e) {
    target = back("err", errMsg(e));
  }
  redirect(target);
}

export async function syncTallyNowAction() {
  const user = await requireWrite("integrations");
  let target: string;
  try {
    const db = await getDb();
    const cfg = await loadTallyConfig(db);
    if (!cfg.enabled) throw new Error("Tally sync is turned off. Turn it on in Settings first");
    if (cfg.mode === "agent") {
      await requestThroughConnector(db, "manual", user.id);
      target = back("ok", "Sync started on the Tally PC. This page updates by itself when it finishes");
    } else {
      const r = await runTallySync(db, { trigger: "manual", userId: user.id });
      target = back(r.status === "ok" ? "ok" : "err", r.status === "ok" ? `Sync finished. A backup was kept with the run. ${r.summary}` : `Sync finished with problems. ${r.summary}. See the run history below`);
    }
  } catch (e) {
    target = back("err", errMsg(e));
  }
  revalidatePath(PAGE);
  revalidatePath("/billing", "layout");
  redirect(target);
}

/** Dry run: shows what Sync now would send and which Tally receipts it would apply. Sends and changes nothing. */
export async function previewTallySyncAction() {
  const user = await requireWrite("integrations");
  let target: string;
  try {
    const db = await getDb();
    if ((await loadTallyConfig(db)).mode === "agent") {
      await requestThroughConnector(db, "preview", user.id);
      target = back("ok", "Preview started on the Tally PC. This page updates by itself when it finishes");
    } else {
      const r = await runTallySync(db, { trigger: "preview", userId: user.id });
      target = back(r.status === "error" ? "err" : "ok", r.summary);
    }
  } catch (e) {
    target = back("err", errMsg(e));
  }
  revalidatePath(PAGE);
  redirect(`${target}#tally-preview`);
}

// ---------------------------------------------------------------- v6: LBE Tally Connector

type Db = Awaited<ReturnType<typeof getDb>>;

/** In connector mode the PC runs the sync at its next check-in (a few seconds); the page then refreshes itself. */
async function requestThroughConnector(db: Db, kind: "manual" | "preview", userId: number) {
  const st = await loadAgentState(db);
  if (!st.tokenHash) throw new Error("Set up the LBE Tally Connector first (Overview tab)");
  if (!agentOnline(st)) throw new Error("The Tally PC is offline. Switch on the PC, log in and open Tally, then try again");
  await requestAgentRun(db, kind, userId);
  await audit(db, userId, kind === "preview" ? "preview_requested" : "sync_requested", "tally_sync", null, { via: "connector" });
}

/**
 * Makes a new connector key (replacing the old one) and returns it once, with this CRM's address,
 * so the browser can put both into the connector file it downloads. The key is stored only as a hash.
 */
export async function setupConnectorAction(): Promise<{ ok: true; key: string; crmUrl: string; readOnly: boolean } | { ok: false; error: string }> {
  const user = await requireWrite("integrations");
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
    if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) throw new Error("Could not work out this CRM's address");
    const db = await getDb();
    const key = await createAgentKey(db);
    const readOnly = (await loadTallyConfig(db)).direction === "pull";
    await audit(db, user.id, "connector_key_created", "tally_config", null, { hint: key.slice(-4) });
    revalidatePath(PAGE);
    return { ok: true, key, crmUrl: `${proto}://${host}`, readOnly };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

/** Removes the connector key: the connector on the PC stops working at once. */
export async function removeConnectorAction() {
  const user = await requireWrite("integrations");
  const db = await getDb();
  await removeAgentKey(db);
  await audit(db, user.id, "connector_key_removed", "tally_config", null, {});
  revalidatePath(PAGE);
  redirect(back("ok", "The connector was removed. The Tally PC can no longer reach the CRM until you set it up again"));
}

/** Reads all of Tally's history again at the next sync. Nothing is copied twice (records are matched by Tally GUID and number). */
export async function restartTallyImportAction() {
  const user = await requireWrite("integrations");
  const db = await getDb();
  await resetImportState(db);
  await audit(db, user.id, "import_restarted", "tally_config", null, {});
  revalidatePath(PAGE);
  redirect(back("ok", "The next sync reads all of Tally again from the start of the books. Records already in the CRM are not copied twice", "settings"));
}
