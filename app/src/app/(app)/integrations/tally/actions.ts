"use server";
/** Tally sync page actions: save settings, test the connection, sync now. Maintainer: Sirah Digital. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";
import { loadTallyConfig, saveTallyConfig, sealSecret, tallyConfigSchema, type TallyConfig } from "@/lib/tally/config";
import { runTallySync, testTallyConnection } from "@/lib/tally/sync";

const PAGE = "/integrations/tally";
const back = (kind: "ok" | "err", msg: string, tab?: string) => `${PAGE}?${tab ? `tab=${tab}&` : ""}${kind}=${encodeURIComponent(msg.slice(0, 400))}`;
const errMsg = (e: unknown) => (e instanceof z.ZodError ? e.issues.map((i) => i.message).join("; ") : publicError(e));

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const on = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";

const LEDGER_KEYS = ["sales", "purchase", "salesInterstate", "purchaseInterstate", "cgstOutput", "sgstOutput", "igstOutput", "cgstInput", "sgstInput", "igstInput", "roundOff", "cash", "bank"] as const;
const VTYPE_KEYS = ["sales", "purchase", "receipt", "payment", "creditNote", "debitNote"] as const;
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
    mode: str(f, "mode") === "live" ? "live" : "demo",
    url: str(f, "url"),
    company: str(f, "company"),
    invoiceMode: str(f, "invoiceMode") === "item" ? "item" : "accounting",
    startDate: str(f, "startDate"),
    pullReceipts: on(f, "pullReceipts"),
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
      push: next.push, pullReceipts: next.pullReceipts, authType: next.auth.type,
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
    const r = await runTallySync(db, { trigger: "manual", userId: user.id });
    target = back(r.status === "ok" ? "ok" : "err", r.status === "ok" ? `Sync finished. A backup was kept with the run. ${r.summary}` : `Sync finished with problems. ${r.summary}. See the run history below`);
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
    const r = await runTallySync(db, { trigger: "preview", userId: user.id });
    target = back(r.status === "error" ? "err" : "ok", r.summary);
  } catch (e) {
    target = back("err", errMsg(e));
  }
  revalidatePath(PAGE);
  redirect(`${target}#tally-preview`);
}
