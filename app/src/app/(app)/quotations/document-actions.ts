"use server";
/**
 * v5 customer documents: offer type and brand, Annexure B (AMC options), Annexure C (refill schedule),
 * spec-to-confirm flags with engineer approval of the technical BOQ, and the admin's offer template
 * overrides (settings key "offerTemplates"). Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { quotationAmcOptions, quotationLines, quotationRefillSchedule, quotations, settings } from "@/db/schema";
import { getSession, requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-diff";
import { publicError } from "@/lib/errors";
import { canApproveTechBoq, canWrite } from "@/lib/rbac";
import { isQuoteLocked } from "@/lib/price-controls";
import { assertQuoteInScope } from "@/lib/record-scope-server";
import { fillMasterPrices } from "@/lib/master-boq-server";
import {
  DEFAULT_AMC_INCLUSIONS, OFFER_TYPES, amcTotal, applySelection, defaultAmcOptions, getOfferTemplateOverrides, getRefillRateCard, nextTechBoqStatus,
  parseOfferTemplateOverrides, parseOfferType, parseTechBoqStatus, refillLabel, standardRefillRows, type OfferTemplateOverrides,
} from "@/lib/offer-templates";

// ---------------------------------------------------------------- helpers
const idSchema = z.coerce.number().int().positive();
const optText = (m: number) => z.string().trim().max(m).nullish().transform((v) => (v ? v : null));
const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === "1", z.boolean());

function errMsg(e: unknown) {
  if (e instanceof z.ZodError) {
    const i = e.issues[0];
    return i ? `${i.path.length ? i.path.join(".") + ": " : ""}${i.message}` : "Invalid input";
  }
  return publicError(e, "Something went wrong");
}
function withMsg(path: string, key: "ok" | "err", msg: string) {
  const [p, hash] = path.split("#");
  const clean = p.replace(/([?&])(ok|err)=[^&]*/g, "$1").replace(/[?&]+$/, "").replace(/\?&/, "?");
  return `${clean}${clean.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`;
}
const docsTab = (id: number, anchor?: string) => `/quotations/${id}?tab=documents${anchor ? `#${anchor}` : ""}`;

async function loadEditable(db: DB, id: number) {
  const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
  if (!q) throw new Error("Quotation not found");
  await assertQuoteInScope(q); // v5: sales changes only its own quotations
  // v5: once issued (sent, or a draft that was sent before) the customer copy is locked; changes go through Revise
  if (isQuoteLocked(q)) throw new Error("This quotation has been issued and is locked. Use Revise to make a new revision");
  return q;
}
function revalidateDocs(id: number) {
  revalidatePath(`/quotations/${id}`);
  revalidatePath(`/quotations/${id}/print`);
  revalidatePath(`/tech-boq/${id}`);
  revalidatePath("/tech-boq");
}

// ---------------------------------------------------------------- offer type and brand
const offerSchema = z.object({
  id: idSchema,
  offerType: z.enum(OFFER_TYPES, "Choose an offer type"),
  brand: optText(60),
});

export async function saveOfferSettings(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const p = offerSchema.parse({ id: form.get("id"), offerType: form.get("offerType"), brand: form.get("brand") });
    const db = await getDb();
    const q = await loadEditable(db, id);
    await db.update(quotations).set({ offerType: p.offerType, brand: p.brand }).where(eq(quotations.id, id));
    await audit(db, user.id, "update", "quotation", id, { offerType: { from: q.offerType, to: p.offerType }, brand: { from: q.brand, to: p.brand } });
    revalidateDocs(id);
    target = withMsg(docsTab(id, "offer"), "ok", "Offer type saved");
  } catch (e) {
    target = withMsg(docsTab(id, "offer"), "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- Annexure B: AMC options
const amcSchema = z.object({
  id: idSchema,
  optionId: z.union([idSchema, z.literal("")]).nullish().transform((v) => (typeof v === "number" ? v : null)),
  termYears: z.coerce.number().int().min(1, "Term must be 1 to 5 years").max(5, "Term must be 1 to 5 years"),
  annualFee: z.coerce.number().min(0, "Fee cannot be negative").max(1e9),
  visitsPerYear: z.coerce.number().int().min(0).max(52, "At most 52 visits a year"),
  reports: checkbox, qrRegister: checkbox, staffDemo: checkbox, prioritySupport: checkbox,
});

export async function saveAmcOption(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const p = amcSchema.parse({
      id: form.get("id"), optionId: form.get("optionId"), termYears: form.get("termYears"), annualFee: form.get("annualFee"),
      visitsPerYear: form.get("visitsPerYear"), reports: form.get("reports"), qrRegister: form.get("qrRegister"),
      staffDemo: form.get("staffDemo"), prioritySupport: form.get("prioritySupport"),
    });
    const db = await getDb();
    await loadEditable(db, id);
    const values = {
      termYears: p.termYears, annualFee: p.annualFee, total: amcTotal(p.annualFee, p.termYears), visitsPerYear: p.visitsPerYear,
      reports: p.reports, qrRegister: p.qrRegister, staffDemo: p.staffDemo, prioritySupport: p.prioritySupport,
    };
    if (p.optionId) {
      const r = await db.update(quotationAmcOptions).set(values)
        .where(and(eq(quotationAmcOptions.id, p.optionId), eq(quotationAmcOptions.quotationId, id))).returning({ id: quotationAmcOptions.id });
      if (!r.length) throw new Error("AMC option not found");
      await audit(db, user.id, "update", "quotation", id, { amcOption: p.optionId, ...values });
    } else {
      const [{ m }] = await db.select({ m: max(quotationAmcOptions.sortOrder) }).from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, id));
      const [r] = await db.insert(quotationAmcOptions).values({ quotationId: id, ...values, selected: false, sortOrder: Number(m ?? 0) + 1 })
        .returning({ id: quotationAmcOptions.id });
      await audit(db, user.id, "create", "quotation", id, { amcOption: r.id, ...values });
    }
    revalidateDocs(id);
    target = withMsg(docsTab(id, "amc"), "ok", p.optionId ? "AMC option saved" : "AMC option added");
  } catch (e) {
    target = withMsg(docsTab(id, "amc"), "err", errMsg(e));
  }
  redirect(target);
}

export async function deleteAmcOption(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const optionId = idSchema.parse(form.get("optionId"));
    const db = await getDb();
    await loadEditable(db, id);
    const r = await db.delete(quotationAmcOptions).where(and(eq(quotationAmcOptions.id, optionId), eq(quotationAmcOptions.quotationId, id)))
      .returning({ termYears: quotationAmcOptions.termYears });
    if (!r.length) throw new Error("AMC option not found");
    await audit(db, user.id, "delete", "quotation", id, { amcOption: optionId, termYears: r[0].termYears });
    revalidateDocs(id);
    target = withMsg(docsTab(id, "amc"), "ok", "AMC option removed");
  } catch (e) {
    target = withMsg(docsTab(id, "amc"), "err", errMsg(e));
  }
  redirect(target);
}

/** Marks the option the customer chose. Only one option is selected at a time; choosing it again clears it. */
export async function selectAmcOption(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const optionId = idSchema.parse(form.get("optionId"));
    const db = await getDb();
    await loadEditable(db, id);
    const opts = await db.select({ id: quotationAmcOptions.id, selected: quotationAmcOptions.selected }).from(quotationAmcOptions)
      .where(eq(quotationAmcOptions.quotationId, id));
    if (!opts.some((o) => o.id === optionId)) throw new Error("AMC option not found");
    const next = applySelection(opts, optionId);
    await db.transaction(async (tx) => {
      await tx.update(quotationAmcOptions).set({ selected: false }).where(eq(quotationAmcOptions.quotationId, id));
      const chosen = next.find((o) => o.selected);
      if (chosen) await tx.update(quotationAmcOptions).set({ selected: true }).where(eq(quotationAmcOptions.id, chosen.id));
    });
    const chosen = next.find((o) => o.selected);
    await audit(db, user.id, "update", "quotation", id, { amcSelected: chosen?.id ?? null });
    revalidateDocs(id);
    target = withMsg(docsTab(id, "amc"), "ok", chosen ? "Selected package saved" : "Selection cleared");
  } catch (e) {
    target = withMsg(docsTab(id, "amc"), "err", errMsg(e));
  }
  redirect(target);
}

/** Adds the template's Basic / Professional / Premium packages (fees from settings offerTemplates, else the template). */
export async function loadDefaultAmcOptions(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const db = await getDb();
    const q = await loadEditable(db, id);
    const existing = await db.select({ termYears: quotationAmcOptions.termYears }).from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, id));
    const have = new Set(existing.map((e) => e.termYears));
    const rows = defaultAmcOptions(parseOfferType(q.offerType), await getOfferTemplateOverrides(db)).filter((o) => !have.has(o.termYears));
    if (!rows.length) throw new Error("The 1, 2 and 3 year options are already on this quotation");
    await db.insert(quotationAmcOptions).values(rows.map((o) => ({
      quotationId: id, termYears: o.termYears, annualFee: o.annualFee, total: o.total, visitsPerYear: o.visitsPerYear, reports: o.reports,
      qrRegister: o.qrRegister, staffDemo: o.staffDemo, prioritySupport: o.prioritySupport, selected: false, sortOrder: o.sortOrder,
    })));
    await audit(db, user.id, "create", "quotation", id, { amcDefaults: rows.map((r) => r.termYears) });
    revalidateDocs(id);
    target = withMsg(docsTab(id, "amc"), "ok", `${rows.length} standard AMC option${rows.length === 1 ? "" : "s"} added`);
  } catch (e) {
    target = withMsg(docsTab(id, "amc"), "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- Annexure C: refill rate schedule (not in the BOQ totals)
const dateOpt = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"), z.literal("")]).nullish().transform((v) => (v ? v : null));
const refillSchema = z.object({
  id: idSchema,
  rowId: z.union([idSchema, z.literal("")]).nullish().transform((v) => (typeof v === "number" ? v : null)),
  extinguisherType: z.string().trim().min(1, "Enter the extinguisher type").max(80),
  capacity: optText(40),
  qty: z.coerce.number().min(0, "Quantity cannot be negative").max(1e6),
  refillRate: z.coerce.number().min(0, "Rates cannot be negative").max(1e8),
  hptRate: z.coerce.number().min(0, "Rates cannot be negative").max(1e8),
  frequencyMonths: z.coerce.number().int().min(1).max(120),
  nextDue: dateOpt,
  remarks: optText(500),
});

export async function saveRefillRow(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const p = refillSchema.parse({
      id: form.get("id"), rowId: form.get("rowId"), extinguisherType: form.get("extinguisherType"), capacity: form.get("capacity"),
      qty: form.get("qty"), refillRate: form.get("refillRate"), hptRate: form.get("hptRate") || 0, frequencyMonths: form.get("frequencyMonths") || 12,
      nextDue: form.get("nextDue"), remarks: form.get("remarks"),
    });
    const db = await getDb();
    await loadEditable(db, id);
    const values = {
      extinguisherType: p.extinguisherType, capacity: p.capacity, qty: p.qty, refillRate: p.refillRate, hptRate: p.hptRate,
      frequencyMonths: p.frequencyMonths, nextDue: p.nextDue, remarks: p.remarks,
    };
    if (p.rowId) {
      const r = await db.update(quotationRefillSchedule).set(values)
        .where(and(eq(quotationRefillSchedule.id, p.rowId), eq(quotationRefillSchedule.quotationId, id))).returning({ id: quotationRefillSchedule.id });
      if (!r.length) throw new Error("Refill row not found");
      await audit(db, user.id, "update", "quotation", id, { refillRow: p.rowId, ...values });
    } else {
      const [{ m }] = await db.select({ m: max(quotationRefillSchedule.sortOrder) }).from(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, id));
      const [r] = await db.insert(quotationRefillSchedule).values({ quotationId: id, sortOrder: Number(m ?? 0) + 1, ...values }).returning({ id: quotationRefillSchedule.id });
      await audit(db, user.id, "create", "quotation", id, { refillRow: r.id, ...values });
    }
    revalidateDocs(id);
    target = withMsg(docsTab(id, "refill"), "ok", p.rowId ? "Refill row saved" : "Refill row added");
  } catch (e) {
    target = withMsg(docsTab(id, "refill"), "err", errMsg(e));
  }
  redirect(target);
}

export async function deleteRefillRow(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const rowId = idSchema.parse(form.get("rowId"));
    const db = await getDb();
    await loadEditable(db, id);
    const r = await db.delete(quotationRefillSchedule).where(and(eq(quotationRefillSchedule.id, rowId), eq(quotationRefillSchedule.quotationId, id)))
      .returning({ type: quotationRefillSchedule.extinguisherType });
    if (!r.length) throw new Error("Refill row not found");
    await audit(db, user.id, "delete", "quotation", id, { refillRow: rowId, type: r[0].type });
    revalidateDocs(id);
    target = withMsg(docsTab(id, "refill"), "ok", "Refill row removed");
  } catch (e) {
    target = withMsg(docsTab(id, "refill"), "err", errMsg(e));
  }
  redirect(target);
}

/** Adds the admin's refill rate card (settings "refillRateCard", else the FE template's typical rows) that are not on the schedule yet. */
export async function addStandardRefillRows(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const db = await getDb();
    await loadEditable(db, id);
    const existing = await db.select().from(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, id)).orderBy(asc(quotationRefillSchedule.sortOrder));
    const have = new Set(existing.map((r) => refillLabel(r).toLowerCase()));
    const add = standardRefillRows(await getRefillRateCard(db)).filter((r) => !have.has(refillLabel(r).toLowerCase()));
    if (!add.length) throw new Error("The standard rows are already on the schedule");
    const start = existing.reduce((m, r) => Math.max(m, r.sortOrder), 0);
    await db.insert(quotationRefillSchedule).values(add.map((r, i) => ({ quotationId: id, sortOrder: start + i + 1, ...r })));
    await audit(db, user.id, "create", "quotation", id, { refillStandardRows: add.length });
    revalidateDocs(id);
    target = withMsg(docsTab(id, "refill"), "ok", `${add.length} standard refill row${add.length === 1 ? "" : "s"} added. Enter the customer's quantities`);
  } catch (e) {
    target = withMsg(docsTab(id, "refill"), "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- technical BOQ: spec to confirm + engineer approval
/** Writers (sales, operations, admin) and the site engineer may flag lines; the engineer is the one confirming specs. */
async function requireSpecEditor() {
  const u = await getSession();
  if (!u) throw new Error("Not signed in");
  if (!canWrite(u, "quotations") && !canApproveTechBoq(u.role)) throw new Error("You do not have permission for this action");
  return u;
}

export async function saveSpecFlags(form: FormData) {
  const user = await requireSpecEditor();
  const id = idSchema.parse(form.get("id"));
  const back = String(form.get("back") ?? "") === "tech" ? `/tech-boq/${id}` : docsTab(id, "tech-boq");
  let target: string;
  try {
    const flagged = new Set(form.getAll("spec").map((v) => idSchema.parse(v)));
    const db = await getDb();
    const q = await loadEditable(db, id);
    const before = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, id));
    for (const f of flagged) if (!before.some((l) => l.id === f)) throw new Error("Line not found on this quotation");
    const after = before.map((l) => ({ ...l, specToConfirm: flagged.has(l.id) }));
    const changed = after.filter((l, i) => l.specToConfirm !== before[i].specToConfirm);
    const prevStatus = parseTechBoqStatus(q.techBoqStatus);
    const next = nextTechBoqStatus(prevStatus, before, after);
    await db.transaction(async (tx) => {
      const on = changed.filter((l) => l.specToConfirm).map((l) => l.id);
      const off = changed.filter((l) => !l.specToConfirm).map((l) => l.id);
      if (on.length) await tx.update(quotationLines).set({ specToConfirm: true }).where(and(eq(quotationLines.quotationId, id), inArray(quotationLines.id, on)));
      if (off.length) await tx.update(quotationLines).set({ specToConfirm: false }).where(and(eq(quotationLines.quotationId, id), inArray(quotationLines.id, off)));
      if (next !== prevStatus) {
        await tx.update(quotations).set({ techBoqStatus: next, techBoqApprovedBy: null, techBoqApprovedAt: null, ...(next === "not_required" ? { techBoqNote: null } : {}) })
          .where(eq(quotations.id, id));
      }
    });
    await audit(db, user.id, "update", "quotation", id, { specToConfirm: [...flagged], techBoq: next !== prevStatus ? { from: prevStatus, to: next } : undefined });
    revalidateDocs(id);
    target = withMsg(back, "ok", next === "pending" ? "Specs flagged. The technical BOQ now waits for engineer approval" : "Spec flags saved");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

const decideSchema = z.object({ id: idSchema, decision: z.enum(["approve", "reject"]), note: optText(1000) });

/** Site engineer (or admin) approves or rejects the technical BOQ. A rejection needs a note. */
export async function decideTechBoq(form: FormData) {
  const u = await getSession();
  const id = idSchema.parse(form.get("quotationId") ?? form.get("id"));
  const back = String(form.get("back") ?? "") === "quote" ? docsTab(id, "tech-boq") : `/tech-boq/${id}`;
  let target: string;
  try {
    if (!u) throw new Error("Not signed in");
    if (!canApproveTechBoq(u.role)) throw new Error("Only the site engineer or an admin can approve the technical BOQ");
    const p = decideSchema.parse({ id, decision: form.get("decision"), note: form.get("note") });
    if (p.decision === "reject" && !p.note) throw new Error("Say what needs to change when you reject the technical BOQ");
    const db = await getDb();
    const q = await loadEditable(db, id);
    const prev = parseTechBoqStatus(q.techBoqStatus);
    if (prev === "not_required") throw new Error("No line is flagged as spec to confirm, so no approval is needed");
    const status = p.decision === "approve" ? "approved" : "rejected";
    await db.update(quotations).set({ techBoqStatus: status, techBoqApprovedBy: u.id, techBoqApprovedAt: new Date(), techBoqNote: p.note })
      .where(eq(quotations.id, id));
    await audit(db, u.id, "update", "quotation", id, { techBoq: status, from: prev, note: p.note });
    // v10 master BOQ: on approval Sales gets the master rates (customer price, supplier price as cost) on lines with none yet
    if (status === "approved") { try { await fillMasterPrices(db, id, u.id); } catch (e) { console.error("[tech-boq] master price fill failed", e); } }
    revalidateDocs(id);
    revalidatePath("/quotations");
    target = withMsg(back, "ok", status === "approved" ? "Technical BOQ approved" : "Technical BOQ sent back with your note");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- admin: offer template overrides (settings JSON, no schema change)
const feeField = z.union([z.coerce.number().min(0, "Fees cannot be negative").max(1e9), z.literal("")]).nullish();
const visitsField = z.union([z.literal("").transform(() => null), z.coerce.number().int("Visits must be a whole number").min(0).max(52, "At most 52 visits a year")]);

export async function saveOfferTemplates(form: FormData) {
  const user = await requireWrite("settings", "company");
  let target: string;
  try {
    const raw: Record<string, unknown> = {};
    for (const t of OFFER_TYPES) {
      const terms = String(form.get(`terms_${t}`) ?? "").trim();
      const f = [1, 2, 3].map((y) => feeField.parse(form.get(`fee_${t}_${y}`)));
      // Annexure B inclusions: stored only when they differ from the template packages
      const inc = [1, 2, 3].map((y, i) => ({
        visitsPerYear: visitsField.parse(form.get(`visits_${t}_${y}`) ?? "") ?? DEFAULT_AMC_INCLUSIONS[i].visitsPerYear,
        reports: form.get(`reports_${t}_${y}`) === "on", qrRegister: form.get(`qr_${t}_${y}`) === "on",
        staffDemo: form.get(`demo_${t}_${y}`) === "on", prioritySupport: form.get(`priority_${t}_${y}`) === "on",
      }));
      const sameAsTemplate = !form.has(`visits_${t}_1`) || JSON.stringify(inc) === JSON.stringify(DEFAULT_AMC_INCLUSIONS);
      raw[t] = {
        ...(terms ? { terms } : {}),
        ...(f.every((x) => typeof x === "number") ? { amcAnnualFees: f } : {}),
        ...(sameAsTemplate ? {} : { amcInclusions: inc }),
      };
      if (f.some((x) => typeof x === "number") && !f.every((x) => typeof x === "number")) {
        throw new Error("Enter all three AMC fees for an offer type, or leave all three blank");
      }
    }
    const value: OfferTemplateOverrides = parseOfferTemplateOverrides(raw);
    const db = await getDb();
    const before = await getOfferTemplateOverrides(db);
    await db.insert(settings).values({ key: "offerTemplates", value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    await audit(db, user.id, "update", "settings", null, { key: "offerTemplates", types: Object.keys(value) },
      diffFields<Record<string, unknown>>(before, Object.fromEntries(OFFER_TYPES.map((t) => [t, value[t] ?? null])), OFFER_TYPES));
    target = withMsg("/settings#offer-templates", "ok", "Offer templates saved");
  } catch (e) {
    target = withMsg("/settings#offer-templates", "err", errMsg(e));
  }
  revalidatePath("/settings");
  redirect(target);
}
