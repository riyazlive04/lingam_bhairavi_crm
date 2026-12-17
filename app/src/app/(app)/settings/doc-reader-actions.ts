"use server";
/** Settings, System: the document reading key for scans and photos (settings key "docreader.config"). */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { DOC_READER_KEY, saveDocReaderConfig, storedDocReaderKey, testDocReaderKey, docReaderStatus } from "@/lib/doc-reader";
import { errMsg, flashUrl } from "../projects/_lib/forms";
import { settingsFormFailure, type SettingsFormState } from "./_lib/form-state";

const PAGE = "/settings/system";
const ANCHOR = "#doc-reader";

const Input = z.object({
  enabled: z.boolean(),
  model: z.string().trim().max(80, "Model name is too long").regex(/^(models\/)?[A-Za-z0-9][A-Za-z0-9.\-_]*$/, "Model name can only have letters, numbers, dots and dashes, like gemini-2.5-flash"),
  apiKey: z.string().trim().max(200, "That key is too long").regex(/^[A-Za-z0-9_\-.]*$/, "The key has characters a Google key never has. Copy it again from Google AI Studio"),
  removeKey: z.boolean(),
});

export async function saveDocReader(prev: SettingsFormState, form: FormData): Promise<SettingsFormState> {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target: string;
  try {
    const d = Input.parse({
      enabled: form.get("enabled") === "on",
      model: String(form.get("model") ?? "") || "gemini-2.5-flash",
      apiKey: String(form.get("apiKey") ?? ""),
      removeKey: form.get("removeKey") === "on",
    });
    const changed = await saveDocReaderConfig(db, { enabled: d.enabled, model: d.model, apiKey: d.removeKey ? "" : d.apiKey || undefined });
    // never the key itself in the audit log
    await audit(db, user.id, "update", "settings", null, { key: DOC_READER_KEY, apiKey: changed.key }, { enabled: [changed.enabled[0], changed.enabled[1]], model: [changed.model[0], changed.model[1]] });
    const s = await docReaderStatus(db);
    const msg = !s.keyReadable ? "Saved. Add a key to read scans and photos"
      : s.enabled ? "Saved. Scans and photos can now be read" : "Saved. Reading scans and photos is switched off";
    target = flashUrl(PAGE, "ok", msg) + ANCHOR;
  } catch (e) {
    return settingsFormFailure(prev, e);
  }
  revalidatePath(PAGE);
  redirect(target);
}

/** Checks the typed key (or the saved one when the field is blank) with Google. Reads no document, costs nothing. */
export async function testDocReader(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target: string;
  try {
    const typed = String(form.get("apiKey") ?? "").trim();
    const model = String(form.get("model") ?? "").trim() || (await docReaderStatus(db)).model;
    const key = typed || (await storedDocReaderKey(db));
    if (!key) {
      target = flashUrl(PAGE, "err", "Type a key first, or save one, then test it") + ANCHOR;
    } else {
      const r = await testDocReaderKey(key, model);
      await audit(db, user.id, "test", "settings", null, { key: DOC_READER_KEY, ok: r.ok, typedKey: !!typed });
      target = (r.ok
        ? flashUrl(PAGE, "ok", `The key works with ${r.model}.${typed ? " Remember to save it" : ""}`)
        : flashUrl(PAGE, "err", r.message)) + ANCHOR;
    }
  } catch (e) {
    target = flashUrl(PAGE, "err", errMsg(e, "The key could not be tested. Please try again.")) + ANCHOR;
  }
  redirect(target);
}
