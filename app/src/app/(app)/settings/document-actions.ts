"use server";
/**
 * Owner (admin) settings for customer documents and customers, stored as JSON in the settings table:
 * document branding (logo, signatory, signature, stamp), the refill rate card (Annexure C), Form 3 divisions,
 * the default credit limit and the bulk credit limit update. Every action is admin-only on the server
 * (requireWrite("settings")) and audited. Maintainer: Sirah Digital.
 */
import { companyName, companySettingKey, parseCompany, type CompanyKey } from "@/lib/companies";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { customers } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { diffFields, type AuditChanges } from "@/lib/audit-diff";
import {
  BRAND_IMAGE_KEYS, BrandImageError, FORM3_MAX_DIVISIONS, imageToDataUrl, parseCustomerDefaults, parseDocBranding, parseForm3Settings,
  type BrandImageKey,
} from "@/lib/document-settings";
import { REFILL_CARD_MAX_ROWS, getRefillRateCard, refillLabel, type RefillRateRow } from "@/lib/offer-templates";
import { CREDIT_IMPORT_MAX_BYTES, CREDIT_IMPORT_MAX_ROWS, matchCreditRows, parseCreditGrid, type CreditPreview } from "@/lib/credit-import";
import { UserError, errMsg, flashUrl } from "../projects/_lib/forms";
import { readSetting, writeSetting } from "./_lib/settings";
import { parseCashBillSettings } from "@/lib/cash-bill";
import { TRAINING_DEFAULTS, parseTrainingSections, trainingSectionsFromForm } from "@/lib/training-report";
import { CreditFileError, readCreditFile } from "./_lib/credit-file";
import { layoutSettingsFromForm, layoutSheetKey, parseLayoutSheetSettings } from "@/lib/layout-sheet";

const DOCS = "/settings/documents";
const CUSTS = "/settings/customers";
const t = (max: number) => z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(max));

/** Short audit text for an image: never the data URL itself. */
const imgNote = (v: string | null) => (v ? `${v.slice(5, v.indexOf(";"))}, ${Math.round((v.length * 3) / 4 / 1024)} KB` : null);

// ---------------------------------------------------------------- branding: logo, signatory, signature, stamp
const BrandingInput = z.object({
  signatoryName: t(120),
  signatoryDesignation: t(120),
});

const IMAGE_LABEL: Record<BrandImageKey, string> = { logo: "Logo", signature: "Signature", stamp: "Stamp", wordmark: "Purchase order and challan logo", partners: "Partner brand logos" };

const docsFor = (co: CompanyKey) => (co === "lbe" ? DOCS : `${DOCS}?company=${co}`);

export async function saveDocBranding(form: FormData) {
  const user = await requireWrite("settings", "documents");
  const db = await getDb();
  let target: string;
  let co: CompanyKey = "lbe";
  let key = "documentBranding";
  try {
    const d = BrandingInput.parse({ signatoryName: form.get("signatoryName"), signatoryDesignation: form.get("signatoryDesignation") });
    // v7: each company has its own logo, signatory, signature and stamp
    co = parseCompany(form.get("company"));
    key = companySettingKey("documentBranding", co);
    const raw = await readSetting(db, key);
    const before = parseDocBranding(raw);
    const images: Record<BrandImageKey, string | null> = { logo: before.logo, signature: before.signature, stamp: before.stamp, wordmark: before.wordmark, partners: before.partners };
    for (const k of BRAND_IMAGE_KEYS) {
      if (form.get(`remove_${k}`) === "on") images[k] = null;
      const f = form.get(k);
      if (f instanceof File && f.size > 0) {
        try {
          images[k] = imageToDataUrl(new Uint8Array(await f.arrayBuffer()));
        } catch (e) {
          if (e instanceof BrandImageError) throw new BrandImageError(`${IMAGE_LABEL[k]}: ${e.message}`);
          throw e;
        }
      }
    }
    const after = { ...d, ...images, printSignature: form.get("printSignature") === "on" };
    await writeSetting(db, key, { ...raw, ...after });
    const view = (b: typeof after) => ({ ...b, logo: imgNote(b.logo), signature: imgNote(b.signature), stamp: imgNote(b.stamp), wordmark: imgNote(b.wordmark), partners: imgNote(b.partners) });
    const changes = diffFields(view(before), view(after), ["signatoryName", "signatoryDesignation", "printSignature", "logo", "signature", "stamp", "wordmark", "partners"]);
    await audit(db, user.id, "update", "settings", null, { key, company: co }, changes);
    target = flashUrl(docsFor(co), "ok", `Logo and signatory saved for ${companyName(co)}`);
  } catch (e) {
    target = flashUrl(docsFor(co), "err", e instanceof BrandImageError ? e.message : errMsg(e));
  }
  revalidatePath("/", "layout");
  redirect(target);
}

// ---------------------------------------------------------------- v8 cash bill payment note and training report text
export async function saveCashBillSettings(form: FormData) {
  const user = await requireWrite("settings", "documents");
  const db = await getDb();
  let target: string;
  let co: CompanyKey = "lbe";
  try {
    co = parseCompany(form.get("company"));
    const key = companySettingKey("cashBill", co);
    const paymentNote = t(300).parse(form.get("paymentNote"));
    const raw = await readSetting(db, key);
    const before = parseCashBillSettings(raw);
    const after = parseCashBillSettings({ paymentNote });
    await writeSetting(db, key, { ...raw, paymentNote: after.paymentNote });
    await audit(db, user.id, "update", "settings", null, { key, company: co }, diffFields(before, after, ["paymentNote"]));
    target = flashUrl(`${docsFor(co)}#cash-bill`, "ok", "Cash bill payment note saved");
  } catch (e) {
    target = flashUrl(`${docsFor(co)}#cash-bill`, "err", errMsg(e));
  }
  revalidatePath(DOCS);
  redirect(target);
}

export async function saveTrainingDefaults(form: FormData) {
  const user = await requireWrite("settings", "documents");
  const db = await getDb();
  let target: string;
  let co: CompanyKey = "lbe";
  try {
    co = parseCompany(form.get("company"));
    const key = companySettingKey("trainingReport", co);
    const raw = await readSetting(db, key);
    const before = parseTrainingSections(raw);
    const after = form.get("reset") === "1" ? TRAINING_DEFAULTS : trainingSectionsFromForm(form);
    await writeSetting(db, key, { ...after });
    await audit(db, user.id, "update", "settings", null, { key, company: co, reset: form.get("reset") === "1" },
      diffFields(before, after, ["objective", "topics", "practicalIntro", "practical", "participation", "observations", "conclusion", "recommendations"]));
    target = flashUrl(`${docsFor(co)}#training`, "ok", form.get("reset") === "1" ? "Training report text reset to the standard text" : "Training report text saved");
  } catch (e) {
    target = flashUrl(`${docsFor(co)}#training`, "err", errMsg(e));
  }
  revalidatePath(DOCS);
  redirect(target);
}

// ---------------------------------------------------------------- layout drawing sheet: legend and standard notes
export async function saveLayoutSheetSettings(form: FormData) {
  const user = await requireWrite("settings", "documents");
  const db = await getDb();
  let target: string;
  let co: CompanyKey = "lbe";
  try {
    co = parseCompany(form.get("company"));
    const key = layoutSheetKey(co);
    const reset = form.get("reset") === "1";
    const before = parseLayoutSheetSettings(await readSetting(db, key));
    const after = reset ? parseLayoutSheetSettings({}) : layoutSettingsFromForm(form);
    await writeSetting(db, key, { legend: after.legend, notes: after.notes });
    const view = (v: typeof after) => ({
      legend: v.legend.map((r) => (r.visible ? r.label : `${r.label} (hidden)`)).join(", "),
      notes: v.notes.join(" | "),
    });
    await audit(db, user.id, "update", "settings", null, { key, company: co, reset }, diffFields(view(before), view(after), ["legend", "notes"]));
    // the message goes in the query and the section in the hash, so the flash shows and the page scrolls to it
    target = `${flashUrl(docsFor(co), "ok", reset ? "Layout sheet legend and notes reset to the standard ones" : "Layout sheet legend and notes saved")}#layout-sheet`;
  } catch (e) {
    target = `${flashUrl(docsFor(co), "err", errMsg(e))}#layout-sheet`;
  }
  revalidatePath(DOCS);
  redirect(target);
}

// ---------------------------------------------------------------- refill rate card (Annexure C)
const RateRow = z.object({
  extinguisherType: z.string().trim().min(1, "Enter the extinguisher type").max(80),
  capacity: z.string().trim().max(40).transform((v) => v || null),
  refillRate: z.coerce.number("Enter the refill rate").min(0, "Rates cannot be negative").max(1e8),
  hptRate: z.preprocess((v) => (v === "" || v == null ? 0 : v), z.coerce.number().min(0, "Rates cannot be negative").max(1e8)),
  frequencyMonths: z.preprocess((v) => (v === "" || v == null ? 12 : v), z.coerce.number().int("Frequency must be whole months").min(1, "Frequency must be 1 to 120 months").max(120, "Frequency must be 1 to 120 months")),
});

export async function saveRefillRateCard(form: FormData) {
  const user = await requireWrite("settings", "documents");
  const db = await getDb();
  let target: string;
  try {
    const before = await getRefillRateCard(db);
    let rows: RefillRateRow[] = [];
    if (form.get("reset") !== "1") {
      const count = Math.min(Number(form.get("count") ?? 0) || 0, REFILL_CARD_MAX_ROWS + 10);
      const seen = new Set<string>();
      for (let i = 0; i < count; i++) {
        if (form.get(`remove_${i}`) === "on") continue;
        const g = (k: string) => String(form.get(`${k}_${i}`) ?? "").trim();
        if (!g("type") && !g("capacity") && !g("refill") && !g("hpt")) continue; // blank row
        const p = RateRow.safeParse({ extinguisherType: g("type"), capacity: g("capacity"), refillRate: g("refill") === "" ? undefined : g("refill"), hptRate: g("hpt"), frequencyMonths: g("freq") });
        if (!p.success) throw new UserError(`Row ${i + 1}: ${p.error.issues[0]?.message ?? "invalid"}`);
        const key = refillLabel(p.data).toLowerCase();
        if (seen.has(key)) throw new UserError(`Row ${i + 1}: ${refillLabel(p.data)} is listed twice`);
        seen.add(key);
        rows.push(p.data);
      }
      if (rows.length > REFILL_CARD_MAX_ROWS) throw new UserError(`At most ${REFILL_CARD_MAX_ROWS} rows`);
    } else rows = [];
    await writeSetting(db, "refillRateCard", { rows });
    await audit(db, user.id, "update", "settings", null, { key: "refillRateCard", rows: rows.length, reset: !rows.length },
      diffFields({ rows: before ?? null }, { rows: rows.length ? rows : null }, ["rows"]));
    target = flashUrl(`${DOCS}#refill-card`, "ok", rows.length ? `Refill rate card saved (${rows.length} rows)` : "Refill rate card reset to the standard rows");
  } catch (e) {
    target = flashUrl(`${DOCS}#refill-card`, "err", errMsg(e));
  }
  revalidatePath(DOCS);
  redirect(target);
}

// ---------------------------------------------------------------- Form 3 divisions
export async function saveForm3Settings(form: FormData) {
  const user = await requireWrite("settings", "documents");
  const db = await getDb();
  let target: string;
  try {
    const defaultDivision = z.string().trim().min(1, "Enter the default division").max(200).parse(String(form.get("defaultDivision") ?? ""));
    const list = String(form.get("divisions") ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (list.some((d) => d.length > 200)) throw new UserError("Each division must be 200 characters or fewer");
    if (list.length > FORM3_MAX_DIVISIONS) throw new UserError(`At most ${FORM3_MAX_DIVISIONS} divisions`);
    const raw = await readSetting(db, "form3");
    const before = parseForm3Settings(raw);
    const after = parseForm3Settings({ defaultDivision, divisions: list });
    await writeSetting(db, "form3", { ...raw, ...after });
    await audit(db, user.id, "update", "settings", null, { key: "form3" }, diffFields(before, after, ["defaultDivision", "divisions"]));
    target = flashUrl(`${DOCS}#form3`, "ok", "Form 3 divisions saved");
  } catch (e) {
    target = flashUrl(`${DOCS}#form3`, "err", errMsg(e));
  }
  revalidatePath(DOCS);
  redirect(target);
}

// ---------------------------------------------------------------- customers: default credit limit
export async function saveCustomerDefaults(form: FormData) {
  const user = await requireWrite("settings", "customers");
  const db = await getDb();
  let target: string;
  try {
    const creditLimit = z.coerce.number("Enter a credit limit (0 for no limit)").min(0, "Credit limit cannot be negative").max(1e11)
      .parse(String(form.get("creditLimit") ?? "").trim() || 0);
    const raw = await readSetting(db, "customerDefaults");
    const before = parseCustomerDefaults(raw);
    await writeSetting(db, "customerDefaults", { ...raw, creditLimit });
    await audit(db, user.id, "update", "settings", null, { key: "customerDefaults" }, diffFields(before, { creditLimit }, ["creditLimit"]));
    target = flashUrl(CUSTS, "ok", "Default credit limit saved");
  } catch (e) {
    target = flashUrl(CUSTS, "err", errMsg(e));
  }
  revalidatePath(CUSTS);
  redirect(target);
}

// ---------------------------------------------------------------- customers: bulk credit limits (preview, then apply)
export type CreditPreviewState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | ({ status: "ok"; fileName: string; token: string } & CreditPreview);

export async function previewCreditImport(_prev: CreditPreviewState, form: FormData): Promise<CreditPreviewState> {
  try {
    await requireWrite("settings", "customers");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new CreditFileError("Choose the CSV or Excel file to upload.");
    if (file.size > CREDIT_IMPORT_MAX_BYTES) throw new CreditFileError("The file is larger than 2 MB.");
    const fileName = file.name.replace(/[\\/]/g, "_").slice(0, 160) || "file";
    const grid = await readCreditFile(fileName, new Uint8Array(await file.arrayBuffer()));
    const parsed = parseCreditGrid(grid);
    if ("error" in parsed) throw new CreditFileError(parsed.error);
    const db = await getDb();
    const all = await db.select({ id: customers.id, name: customers.name, creditLimit: customers.creditLimit, paymentTermsDays: customers.paymentTermsDays }).from(customers);
    const preview = matchCreditRows(parsed.rows, all, parsed.hasDays);
    return { status: "ok", fileName, token: `${Date.now()}-${fileName}`, ...preview };
  } catch (e) {
    if (e instanceof CreditFileError) return { status: "error", message: e.message };
    if (e instanceof Error && /permission|signed in/i.test(e.message)) return { status: "error", message: e.message };
    return { status: "error", message: errMsg(e, "Could not read the file. Please try again.") };
  }
}

const ApplyPayload = z.array(z.object({
  customerId: z.number().int().positive(),
  creditLimit: z.number().min(0).max(1e11),
  creditDays: z.number().int().min(0).max(365).nullable(),
})).min(1, "Nothing to update").max(CREDIT_IMPORT_MAX_ROWS);

/** Applies the previewed rows. Values are re-validated and every customer is re-read, so the audit diff is the real before/after. */
export async function applyCreditImport(form: FormData) {
  const user = await requireWrite("settings", "customers");
  const db = await getDb();
  let target: string;
  try {
    let raw: unknown;
    try { raw = JSON.parse(String(form.get("payload") ?? "")); } catch { throw new UserError("The preview could not be read. Upload the file again."); }
    const rows = ApplyPayload.parse(raw);
    if (new Set(rows.map((r) => r.customerId)).size !== rows.length) throw new UserError("A customer appears twice. Upload the file again.");
    const current = await db.select({ id: customers.id, name: customers.name, creditLimit: customers.creditLimit, paymentTermsDays: customers.paymentTermsDays })
      .from(customers).where(inArray(customers.id, rows.map((r) => r.customerId)));
    const byId = new Map(current.map((c) => [c.id, c]));
    if (byId.size !== rows.length) throw new UserError("Some customers in the preview no longer exist. Upload the file again.");
    const updates: { id: number; set: { creditLimit: number; paymentTermsDays?: number }; changes: AuditChanges }[] = [];
    for (const r of rows) {
      const c = byId.get(r.customerId)!;
      const set = { creditLimit: r.creditLimit, ...(r.creditDays != null ? { paymentTermsDays: r.creditDays } : {}) };
      const changes = diffFields(c, set, ["creditLimit", "paymentTermsDays"]);
      if (Object.keys(changes).length) updates.push({ id: c.id, set, changes });
    }
    await db.transaction(async (tx) => {
      for (const u of updates) {
        await tx.update(customers).set(u.set).where(eq(customers.id, u.id));
      }
    });
    for (const u of updates) await audit(db, user.id, "update", "customer", u.id, { bulkCreditImport: true }, u.changes);
    target = flashUrl(CUSTS, "ok", updates.length ? `Credit limits updated for ${updates.length} customer${updates.length === 1 ? "" : "s"}` : "Nothing changed: the file matches what is saved");
  } catch (e) {
    target = flashUrl(CUSTS, "err", errMsg(e));
  }
  revalidatePath("/customers");
  revalidatePath(CUSTS);
  redirect(target);
}
