"use server";
/**
 * Settings, System: the GST lookup service key that fills a party's name and address from its GSTIN
 * (settings key "gstlookup.config", lib/gst-lookup). The key is sealed on the server and never sent to the browser.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getActiveCompany } from "@/lib/active-company";
import { getPrintCompany } from "@/lib/print-company";
import { GST_LOOKUP_KEY, gstLookupStatus, saveGstLookupConfig, storedGstLookupKey, testGstLookupKey } from "@/lib/gst-lookup";
import { GST_PROVIDERS, GST_PROVIDER_KEYS, type GstProviderKey } from "@/lib/gst-lookup-core";
import { errMsg, flashUrl } from "../projects/_lib/forms";
import { settingsFormFailure, type SettingsFormState } from "./_lib/form-state";

const PAGE = "/settings/system";
const ANCHOR = "#gst-lookup";

const Input = z.object({
  enabled: z.boolean(),
  provider: z.enum(GST_PROVIDER_KEYS as [GstProviderKey, ...GstProviderKey[]], { message: "Choose a GST lookup service from the list" }),
  apiKey: z.string().trim().max(200, "That key is too long").regex(/^[A-Za-z0-9_\-.:]*$/, "The key has characters a key never has. Copy it again from the service's dashboard"),
  removeKey: z.boolean(),
});

export async function saveGstLookup(prev: SettingsFormState, form: FormData): Promise<SettingsFormState> {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target: string;
  try {
    const d = Input.parse({
      enabled: form.get("enabled") === "on",
      provider: String(form.get("provider") ?? ""),
      apiKey: String(form.get("apiKey") ?? ""),
      removeKey: form.get("removeKey") === "on",
    });
    const changed = await saveGstLookupConfig(db, { enabled: d.enabled, provider: d.provider, apiKey: d.removeKey ? "" : d.apiKey || undefined });
    // never the key itself in the audit log
    await audit(db, user.id, "update", "settings", null, { key: GST_LOOKUP_KEY, apiKey: changed.key }, { enabled: changed.enabled, provider: changed.provider });
    const s = await gstLookupStatus(db);
    const msg = !s.keyReadable ? "Saved. Add a key to fill names and addresses from the GSTIN"
      : s.enabled ? "Saved. Typing a GSTIN now fills the name and address" : "Saved. The GST lookup is switched off";
    target = flashUrl(PAGE, "ok", msg) + ANCHOR;
  } catch (e) {
    return settingsFormFailure(prev, e);
  }
  revalidatePath(PAGE);
  redirect(target);
}

/**
 * Checks the typed key (or the saved one when the field is blank). gstinapi.in has a free check; for other
 * services this looks up the company's own GSTIN once.
 */
export async function testGstLookup(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target: string;
  try {
    const typed = String(form.get("apiKey") ?? "").trim();
    const raw = String(form.get("provider") ?? "");
    const provider: GstProviderKey = (GST_PROVIDER_KEYS as string[]).includes(raw) ? (raw as GstProviderKey) : (await gstLookupStatus(db)).provider;
    const key = typed || (await storedGstLookupKey(db));
    if (!key) {
      target = flashUrl(PAGE, "err", "Type a key first, or save one, then test it") + ANCHOR;
    } else {
      const company = await getPrintCompany(db, await getActiveCompany(user));
      const r = await testGstLookupKey(provider, key, company.gstin || null);
      await audit(db, user.id, "test", "settings", null, { key: GST_LOOKUP_KEY, provider, ok: r.ok, typedKey: !!typed, charged: !GST_PROVIDERS[provider].freeTest });
      target = flashUrl(PAGE, r.ok ? "ok" : "err", `${r.message}${r.ok && typed ? ". Remember to save it" : ""}`) + ANCHOR;
    }
  } catch (e) {
    target = flashUrl(PAGE, "err", errMsg(e, "The key could not be tested. Please try again.")) + ANCHOR;
  }
  redirect(target);
}
