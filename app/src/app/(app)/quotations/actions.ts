"use server";
import { getActiveCompany } from "@/lib/active-company";
import { parseCompany } from "@/lib/companies";
import { suggestProjectName } from "@/lib/site-visits";
import { closeBoqReady } from "../tech-boq/_lib/boq-ready";
import { closeChangeRequests, closeOwnerApproval, notifyRequester, openChangeRequests, openOwnerApproval, quoteApprovalKey } from "@/lib/owner-approvals";
import { reviewLine } from "@/lib/owner-review";
import { publicError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { z } from "zod";
import { PHONE_MESSAGE, isValidPhone } from "@/lib/phone";
import { getDb } from "@/db";
import {
  auditLog, boqTemplates, customers, followUps, priceHistory, projects, quotationLines, quotations, salesOrderLines, salesOrders,
  quotationAmcOptions, quotationOptionLines, quotationRefillSchedule,
} from "@/db/schema";
import { LOST_CATEGORIES, LOST_CATEGORY_LABEL } from "@/lib/lost-reasons";
import { cleanSections, replacedGroupName, unappliedDiscount } from "@/lib/quote-options";
import { lumpSumQty, normalizeUom } from "@/lib/units";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { PartyError, SimilarPartyError, createCustomerRecord } from "@/lib/parties";
import { hsnToItemField, lineHsnField, saveHsnToItems } from "@/lib/hsn-server";
import { SYSTEMS } from "@/lib/constants";
import { queueEmail } from "@/lib/email";
import { addDays, money, round2, todayIST } from "@/lib/format";
import { autoLinkOrderLines, duplicatePoMessage, orderWithPo } from "@/lib/orders";
import { alertOrderPunched } from "@/lib/order-alerts";
import { followUpEveryDays } from "@/lib/follow-up-gap";
import { canSeeBuyingCost } from "@/lib/rbac";
import { nextNumber } from "@/lib/sequence";
import {
  approvalAfterChange, approvalBlocks, computeQuoteTotals, costSnapshot, getPricingSettings, isRefillQuote, parseApprovalStatus,
  REFILL_SYSTEM, suggestRates, type ApprovalStatus, type CostSource, type PricingSettings,
} from "@/lib/pricing";
import { getCompanySettings, isEditableStatus, revisionNumber } from "@/lib/quotations";
import { nextTechBoqStatus, parseTechBoqStatus, techBoqBlocksIssue } from "@/lib/offer-templates"; // v5 customer documents
import { isQuoteLocked, quoteApprovalReasons } from "@/lib/price-controls"; // v5 price controls
import {
  approvalReasonsForQuote, assertOwnerConfirmed, assertPriceControls, auditChange, carryNegotiations, checkEditorDiscount, customerCredit, ownerConfirmed,
  ownerReviewFor, quoteNegotiations, recordAutoDiscount, refreshLineFloors, withLineFloors,
} from "@/lib/price-controls-server";
import { linkQuotationToLead } from "@/lib/leads"; // Leads (v3): link a new quotation to its lead
import { diffFields } from "@/lib/audit-diff"; // v5 follow-up and control
import { scheduleQuoteFollowUps } from "@/lib/follow-up-cadence";
import { assertQuoteInScope } from "@/lib/record-scope-server";
import { SalespersonError, checkSalesperson, salespersonFromQuote } from "@/lib/salesperson-server";
import { salespersonFromForm } from "@/lib/salesperson";
import { itemPricing, recalcQuotation, refreshLinePrices } from "./_lib/data";
import { quotationEmailHtml } from "./_lib/email-html";

// ---------------------------------------------------------------- helpers
const systemKeys = Object.keys(SYSTEMS) as [string, ...string[]];
const optPhone = z.string().trim().max(30).nullish().refine((v) => !v || isValidPhone(v), PHONE_MESSAGE).transform((v) => (v ? v : null));
const optText = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date");
const optDate = z.union([dateStr, z.literal("")]).nullish().transform((v) => (v ? v : null));
const idSchema = z.coerce.number().int().positive();

function errMsg(e: unknown) {
  if (e instanceof z.ZodError) {
    const i = e.issues[0];
    return i ? `${i.path.length ? i.path.join(".") + ": " : ""}${i.message}` : "Invalid input";
  }
  if (e instanceof SyntaxError) return "Invalid line data";
  return publicError(e, "Something went wrong", [SalespersonError, PartyError]);
}
/** Only same-app relative paths are allowed as redirect targets. */
function safeBack(v: FormDataEntryValue | null, fallback: string) {
  const s = typeof v === "string" ? v : "";
  return /^\/[a-z0-9/_\-?=&%.+]*$/i.test(s) && !s.startsWith("//") ? s : fallback;
}
function withMsg(path: string, key: "ok" | "err", msg: string) {
  const clean = path.replace(/([?&])(ok|err)=[^&]*/g, "$1").replace(/[?&]+$/, "").replace(/\?&/, "?");
  return `${clean}${clean.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`;
}
async function loadQuote(id: number) {
  const db = await getDb();
  const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
  if (!q) throw new Error("Quotation not found");
  await assertQuoteInScope(q); // v5: sales only acts on its own quotations
  return { db, q };
}
function revalidateQuote(id: number) {
  revalidatePath("/quotations");
  revalidatePath(`/quotations/${id}`);
  revalidatePath("/follow-ups");
  revalidatePath("/");
}

// ---------------------------------------------------------------- approval helpers (rule 11)
type PricedLine = { itemId: number | null; qty: number; supplyRate: number; erectionRate: number; costRate: number };

/** Why this quote needs approval right now (empty = it does not), from its saved lines and the current settings (floors included). */
async function approvalReasonsFor(db: Awaited<ReturnType<typeof getDb>>, q: typeof quotations.$inferSelect, pricing?: PricingSettings) {
  return approvalReasonsForQuote(db, q, pricing);
}

/** Throws a friendly error when sending / emailing / winning is blocked by rule 11. Checked on the server, never only in the UI. */
async function assertApprovedToSend(db: Awaited<ReturnType<typeof getDb>>, q: typeof quotations.$inferSelect, what: string) {
  // closed quotes (won / lost / expired) are history: re-emailing a copy is not "sending for approval"
  if (!isEditableStatus(q.status)) return;
  if (techBoqBlocksIssue(q)) throw new Error(`The technical BOQ has specifications to confirm and is not approved by the site engineer yet. You can ${what} once it is approved`);
  const reasons = await approvalReasonsFor(db, q);
  if (!approvalBlocks(reasons.length > 0, q.approvalStatus)) return;
  const st = parseApprovalStatus(q.approvalStatus);
  const why = reasons[0] ? ` (${reasons[0].charAt(0).toLowerCase()}${reasons[0].slice(1)})` : "";
  if (st === "pending") throw new Error(`This quotation is waiting for the owner's approval${why}. You can ${what} once it is approved`);
  if (st === "changes_requested") throw new Error(`The owner asked for changes on this quotation. Update it and use “Send back for approval” before you ${what}`);
  throw new Error(`This quotation needs the owner's approval before you ${what}${why}. Use “Request approval” first`);
}

/** Stable fingerprint of what an approver looked at: priced lines + discount + GST. */
function priceFingerprint(lines: readonly PricedLine[], discountPct: number, gstPct: number) {
  const ls = lines.filter((l) => l.qty > 0).map((l) => [l.itemId ?? 0, l.qty, l.supplyRate, l.erectionRate, l.costRate].join("|")).sort();
  return JSON.stringify([ls, Number(discountPct) || 0, Number(gstPct) || 0]);
}

/** Approval columns for a status change caused by an edit / price refresh. */
function approvalPatch(next: ApprovalStatus, prev: string, userId: number) {
  if (next === prev) return {};
  if (next === "pending") {
    return { approvalStatus: next, approvalRequestedAt: new Date(), approvalRequestedBy: userId, approvedBy: null, approvedAt: null, approvalNote: "Prices changed after approval, needs a fresh approval" };
  }
  if (next === "not_required") return { approvalStatus: next, approvedBy: null, approvedAt: null };
  return { approvalStatus: next };
}

// ---------------------------------------------------------------- step 1: header → step 2 grid
const startSchema = z.object({
  customerId: z.union([idSchema, z.literal("")]).nullish(),
  newName: optText(200),
  newPhone: optPhone,
  newEmail: z.union([z.string().trim().email("Invalid customer email").max(160), z.literal("")]).nullish(),
  newCity: optText(80),
  newGstin: optText(20),
  newAddress: optText(2000),
  projectName: optText(200),
  siteLocation: optText(200),
  templateId: z.union([idSchema, z.literal("")]).nullish(),
  // only buying-cost roles send it; for everyone else the default markup is applied on the server
  markupPct: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().min(0, "Markup cannot be negative").max(500).optional()),
  validityDays: z.coerce.number().int().min(1).max(365),
});

export async function startQuotation(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  let target: string;
  try {
    const p = startSchema.parse(Object.fromEntries(form));
    const db = await getDb();
    // v5: markup is a buying-cost figure; other roles always start at the default markup
    const seeMarkup = canSeeBuyingCost(user.role);
    if (!seeMarkup || p.markupPct === undefined) p.markupPct = (await getPricingSettings(db)).defaultMarkupPct;
    let customerId = typeof p.customerId === "number" ? p.customerId : null;
    if (p.newName) {
      // the same rules as the Customers screen (lib/parties): unique name and GSTIN, GSTIN check, similar names
      // ("Create anyway" sends confirmSimilar=1), owner's default credit limit, audit
      const c = await createCustomerRecord(db, user, {
        name: p.newName, phone: p.newPhone ?? "", email: p.newEmail ?? "", city: p.newCity ?? "", gstin: p.newGstin ?? "", address: p.newAddress ?? "",
        type: "customer", paymentTermsDays: 30, creditLimit: "",
      }, { via: "quotation", confirmSimilar: form.get("confirmSimilar") === "1" });
      customerId = c.id;
      revalidatePath("/customers");
    }
    if (!customerId) throw new Error("Choose a customer or enter a new customer name");
    const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId));
    if (!c) throw new Error("Customer not found");
    // One starting point only: a blank quotation brings in no template and no Master BOQ categories.
    const startMode = String(form.get("startMode") ?? "");
    if (startMode === "blank" || startMode === "categories") p.templateId = undefined;
    if (startMode === "template" && typeof p.templateId !== "number") throw new Error("Choose a sample BOQ template, or start with a blank quotation");
    if (typeof p.templateId === "number") {
      const [t] = await db.select({ id: boqTemplates.id }).from(boqTemplates).where(eq(boqTemplates.id, p.templateId));
      if (!t) throw new Error("BOQ template not found");
    }
    const qs = new URLSearchParams({
      step: "2", customerId: String(customerId), validity: String(p.validityDays),
    });
    // markup is a buying-cost figure: never put it in the address for other roles (step 2 uses the default)
    if (seeMarkup) qs.set("markup", String(p.markupPct));
    if (typeof p.templateId === "number") qs.set("templateId", String(p.templateId));
    const cats = startMode === "blank" || startMode === "template" ? []
      : [...new Set(form.getAll("cat").map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0))].slice(0, 20);
    if (startMode === "categories" && !cats.length) throw new Error("Tick at least one Master BOQ category, or start with a blank quotation");
    if (cats.length) qs.set("cats", cats.join(","));
    if (p.projectName) qs.set("projectName", p.projectName);
    if (p.siteLocation) qs.set("site", p.siteLocation);
    // Leads (v3): carry the optional lead link (hidden leadId on step 1) through to step 2.
    const leadId = Number(form.get("leadId"));
    if (Number.isInteger(leadId) && leadId > 0) qs.set("leadId", String(leadId));
    const projectId = Number(form.get("projectId"));
    if (Number.isInteger(projectId) && projectId > 0) qs.set("projectId", String(projectId));
    target = `/quotations/new?${qs.toString()}`;
  } catch (e) {
    target = `/quotations/new?err=${encodeURIComponent(errMsg(e))}`;
    if (e instanceof SimilarPartyError) {
      // the typed fields come back through FormRestore; keep the lead / project link and offer "Create anyway"
      const back = new URLSearchParams({ similar: "1" });
      for (const k of ["leadId", "projectId"]) { const n = Number(form.get(k)); if (Number.isInteger(n) && n > 0) back.set(k, String(n)); }
      target += `&${back.toString()}`;
    }
  }
  redirect(target);
}

// ---------------------------------------------------------------- save (create / update) from the BOQ grid
const lineSchema = z.object({
  lineId: z.coerce.number().int().positive().nullish(),
  section: optText(120),
  boqRef: optText(20),
  itemId: z.coerce.number().int().positive().nullish().transform((v) => v ?? null),
  description: z.string().trim().min(1, "Every line needs a description").max(4000),
  uom: z.string().trim().min(1).max(20).catch("Nos").transform((u) => normalizeUom(u)),
  qty: z.coerce.number().min(0, "Quantity cannot be negative").max(1e8),
  supplyRate: z.coerce.number().min(0, "Rates cannot be negative").max(1e10),
  erectionRate: z.coerce.number().min(0, "Rates cannot be negative").max(1e10),
  costRate: z.coerce.number().min(0).max(1e10).nullish(),
  remarks: optText(1000),
  /** "Use latest price" was clicked: take a fresh cost snapshot (rule 10) instead of keeping the saved one */
  repriced: z.boolean().nullish(),
  /** v9: HSN/SAC on the line, and the "Also save to the item master" tick */
  hsn: lineHsnField,
  hsnToItem: hsnToItemField,
});

const saveSchema = z.object({
  id: z.union([idSchema, z.literal("")]).nullish(),
  customerId: idSchema,
  templateId: z.union([idSchema, z.literal("")]).nullish(),
  projectName: optText(200),
  siteLocation: optText(200),
  system: z.union([z.enum(systemKeys), z.literal("")]).nullish(),
  quoteDate: dateStr,
  validUntil: optDate,
  nextFollowUpDate: optDate,
  markupPct: z.coerce.number().min(0).max(500),
  discountPct: z.coerce.number().min(0, "Discount cannot be negative").max(100),
  gstPct: z.coerce.number().min(0).max(100),
  terms: optText(8000),
  notes: optText(4000),
});

/** v6: an alternative option group in the editor (a section ticked "Alternative option"). */
const optionSchema = z.object({ section: z.string().trim().min(1).max(120), replacesSection: optText(120) });

export async function saveQuotation(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const rawId = form.get("id");
  let target: string;
  try {
    const h = saveSchema.parse({
      id: form.get("id"), customerId: form.get("customerId"), templateId: form.get("templateId"),
      projectName: form.get("projectName"), siteLocation: form.get("siteLocation"), system: form.get("system"),
      quoteDate: form.get("quoteDate"), validUntil: form.get("validUntil"), nextFollowUpDate: form.get("nextFollowUpDate"), markupPct: form.get("markupPct"),
      discountPct: form.get("discountPct"), gstPct: form.get("gstPct"), terms: form.get("terms"), notes: form.get("notes"),
    });
    const all = z.array(lineSchema).max(2000).parse(JSON.parse(String(form.get("lines") ?? "[]")))
      .map((l) => ({ ...l, qty: lumpSumQty(l.uom, l.qty) })); // a lump-sum (LS) line is always quantity 1
    // v6: sections ticked "Alternative option" are saved apart and never counted in the totals
    const optionDefs = z.array(optionSchema).max(50).parse(JSON.parse(String(form.get("options") ?? "[]")));
    const optionOf = new Map(optionDefs.map((o) => [o.section, o.replacesSection]));
    const isOption = (l: { section: string | null }) => !!l.section && optionOf.has(l.section);
    const lumpSum = form.get("lumpSum") === "on";
    const lumpSumSections = cleanSections(JSON.parse(String(form.get("lumpSumSections") ?? "[]")));
    // Rule 3: lines with qty 0 are never saved.
    const lines = all.filter((l) => l.qty > 0 && !isOption(l));
    const optionLines = all.filter((l) => l.qty > 0 && isOption(l));
    if (!lines.length) throw new Error("Enter a quantity for at least one line. Lines with zero quantity are not saved (alternative options do not count as the main scope)");
    if (h.validUntil && h.validUntil < h.quoteDate) throw new Error("Valid-until date must be on or after the quotation date");
    // the form asks for it; a save without one (older screens, imports) follows up in 2 days
    if (!h.nextFollowUpDate) h.nextFollowUpDate = addDays(todayIST(), await followUpEveryDays(await getDb()));

    const db = await getDb();
    const [cust] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, h.customerId));
    if (!cust) throw new Error("Customer not found");
    const id = typeof h.id === "number" ? h.id : null;
    let existing: (typeof quotations.$inferSelect) | undefined;
    const prevLines = new Map<number, typeof quotationLines.$inferSelect>();
    if (id) {
      [existing] = await db.select().from(quotations).where(eq(quotations.id, id));
      if (!existing) throw new Error("Quotation not found");
      await assertQuoteInScope(existing); // v5: sales edits only its own quotations
      if (!isEditableStatus(existing.status)) throw new Error(`A ${existing.status} quotation can't be edited. Use Revise instead`);
      // v5: a sent / issued quotation is locked; changes go through Revise (new revision, old one kept)
      if (isQuoteLocked(existing)) throw new Error("This quotation has been issued to the customer and is locked. Use Revise to make a new revision");
      const pl = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, id));
      for (const l of pl) prevLines.set(l.id, l);
    }

    // Cost snapshot is always computed server-side (never trusted from the client for item-linked lines).
    const priceMap = await itemPricing(db, [...lines, ...optionLines].map((l) => l.itemId).filter((x): x is number => x != null));
    // v5: only buying-cost roles may type a cost on a manual line or change the markup (enforced here, not only in the UI)
    const showCost = canSeeBuyingCost(user.role);
    if (!showCost) h.markupPct = existing?.markupPct ?? (await getPricingSettings(db)).defaultMarkupPct;
    const today = todayIST();
    const rows = await withLineFloors(db, lines.map((l, i) => { // v5: lineFloor = cost x (1 + floor%)
      const prev = l.lineId ? prevLines.get(l.lineId) : undefined;
      let costRate = 0, costDate: string | null = null, costVendorId: number | null = null, costSource: CostSource = "manual";
      if (l.itemId != null) {
        const it = priceMap.get(l.itemId);
        if (!it) throw new Error(`Item on line ${i + 1} no longer exists`);
        if (prev && prev.itemId === l.itemId && !l.repriced) {
          // keep the snapshot the line was priced with (rule 10)
          costRate = prev.costRate;
          costDate = prev.costDate;
          costVendorId = prev.costVendorId;
          costSource = prev.costSource === "purchase" || prev.costSource === "list" ? prev.costSource : costSnapshot(it).costSource;
        } else {
          const snap = costSnapshot(it);
          costRate = suggestRates(it, h.markupPct).costRate;
          costDate = snap.costDate;
          costVendorId = snap.costVendorId;
          costSource = snap.costSource;
        }
      } else {
        costRate = showCost && l.costRate != null ? round2(l.costRate) : prev?.costRate ?? 0;
        // typed by hand: date it when the figure was entered or changed
        costDate = prev && prev.itemId == null && prev.costRate === costRate && prev.costDate ? prev.costDate : today;
      }
      return {
        sortOrder: i + 1, boqRef: l.boqRef, section: l.section, itemId: l.itemId, description: l.description, qty: l.qty,
        uom: l.uom, costRate, costDate, costVendorId, costSource, supplyRate: round2(l.supplyRate), erectionRate: round2(l.erectionRate), remarks: l.remarks,
        specToConfirm: prev?.specToConfirm ?? false, // v5: kept from the saved line (flagged on the Offer and annexures tab)
        categoryId: prev?.itemId == null && l.itemId == null ? prev?.categoryId ?? null : null,
        hsn: l.hsn ?? null, // v9
      };
    }));
    // v6: option lines take their cost snapshot now (item cost, or the typed cost on a free-text line)
    const optionRows = optionLines.map((l, i) => {
      const it = l.itemId != null ? priceMap.get(l.itemId) : undefined;
      if (l.itemId != null && !it) throw new Error(`Item on option line ${i + 1} no longer exists`);
      const snap = it ? costSnapshot(it) : null;
      return {
        optionGroup: l.section!, replacesSection: optionOf.get(l.section!) ?? null, sortOrder: i + 1, boqRef: l.boqRef, itemId: l.itemId,
        description: l.description, qty: l.qty, uom: l.uom,
        costRate: it ? suggestRates(it, h.markupPct).costRate : showCost && l.costRate != null ? round2(l.costRate) : 0,
        costDate: snap ? snap.costDate : today, costVendorId: snap ? snap.costVendorId : null, costSource: snap ? snap.costSource : "manual",
        supplyRate: round2(l.supplyRate), erectionRate: round2(l.erectionRate), remarks: l.remarks,
      };
    });
    // v5: discount authority. Within the user's own limit it is recorded as an auto negotiation; above it is refused here.
    const autoTier = await checkEditorDiscount(db, user.role, existing ?? null, h.discountPct);
    const t = computeQuoteTotals(rows, h.discountPct, h.gstPct);
    const pricing = await getPricingSettings(db);
    // a refill quotation (from the Refill tracker, ?source=refill) stays a refill quotation: it always needs the owner
    const fromRefill = new URLSearchParams(String(form.get("back") ?? "").split("?")[1] ?? "").get("source") === "refill";
    const system = fromRefill || (existing && isRefillQuote(existing)) ? REFILL_SYSTEM : h.system || null;
    const needs = quoteApprovalReasons(rows, pricing, {
      discountPct: h.discountPct, gstPct: h.gstPct, fixedOverheadAmount: existing?.fixedOverheadAmount ?? pricing.defaultFixedOverhead, targetMarginPct: existing?.targetMarginPct ?? null,
      system,
    }).length > 0;
    // v9: optional salesperson. A screen without the field keeps what the quote has (a new one: the salesperson saving it)
    const salespersonId = form.has("salespersonId")
      ? await checkSalesperson(db, salespersonFromForm(form.get("salespersonId")), existing?.salespersonId)
      : existing ? existing.salespersonId : user.role === "sales" ? user.id : null;
    const header = {
      customerId: h.customerId, projectName: h.projectName, siteLocation: h.siteLocation, system, salespersonId,
      templateId: typeof h.templateId === "number" ? h.templateId : null, quoteDate: h.quoteDate, validUntil: h.validUntil, nextFollowUpDate: h.nextFollowUpDate,
      markupPct: h.markupPct, discountPct: h.discountPct, gstPct: h.gstPct, terms: h.terms, notes: h.notes, lumpSum, lumpSumSections,
      subtotalSupply: t.supply, subtotalErection: t.erection, costTotal: t.cost, taxAmount: t.tax, grandTotal: t.grand,
    };

    let qid: number;
    let approvalNote = "";
    if (id && existing) {
      const ex = existing;
      // Rule 11: editing what was approved sends it back for approval (or clears it when no longer needed).
      const changed = priceFingerprint([...prevLines.values()], ex.discountPct, ex.gstPct) !== priceFingerprint(rows, h.discountPct, h.gstPct);
      const prevStatus = parseApprovalStatus(ex.approvalStatus);
      const nextStatus: ApprovalStatus = changed ? approvalAfterChange(prevStatus, needs) : (!needs && prevStatus === "pending" ? "not_required" : prevStatus);
      const patch = approvalPatch(nextStatus, prevStatus, user.id);
      // v5: changed quantities or descriptions on a flagged technical BOQ go back to the engineer
      const techNext = nextTechBoqStatus(ex.techBoqStatus, [...prevLines.values()], rows);
      const techPatch = techNext !== parseTechBoqStatus(ex.techBoqStatus) ? { techBoqStatus: techNext, techBoqApprovedBy: null, techBoqApprovedAt: null } : {};
      await db.transaction(async (tx) => {
        await tx.update(quotations).set({ ...header, ...patch, ...techPatch }).where(eq(quotations.id, id));
        await tx.delete(quotationLines).where(eq(quotationLines.quotationId, id));
        await tx.insert(quotationLines).values(rows.map((r) => ({ ...r, quotationId: id })));
        await tx.delete(quotationOptionLines).where(eq(quotationOptionLines.quotationId, id));
        if (optionRows.length) await tx.insert(quotationOptionLines).values(optionRows.map((r) => ({ ...r, quotationId: id })));
      });
      qid = id;
      await audit(db, user.id, "update", "quotation", qid, { lines: rows.length, grandTotal: t.grand },
        diffFields(ex, header, ["customerId", "salespersonId", "projectName", "siteLocation", "system", "quoteDate", "validUntil", "markupPct", "discountPct", "gstPct", "terms", "notes", "subtotalSupply", "subtotalErection", "costTotal", "taxAmount", "grandTotal"]));
      if (nextStatus !== prevStatus) {
        await audit(db, user.id, "update", "quotation", qid, { approval: nextStatus, from: prevStatus, reason: "edited" });
        approvalNote = nextStatus === "pending" ? ". Prices changed after approval, so it is back with the admin for approval" : "";
      }
      if (needs && nextStatus === "not_required") approvalNote = ". This quotation needs approval before it can be sent";
      if (nextStatus === "changes_requested") approvalNote = ". When the owner's changes are done, use “Send back for approval”";
    } else {
      // v7: a new quotation goes into the company this session works in
      const company = await getActiveCompany(user);
      const number = await nextNumber(db, "quotation", h.quoteDate, company);
      qid = await db.transaction(async (tx) => {
        const [q] = await tx.insert(quotations).values({ ...header, company, number, revision: 0, status: "draft", preparedBy: user.id, fixedOverheadAmount: pricing.defaultFixedOverhead }).returning({ id: quotations.id });
        await tx.insert(quotationLines).values(rows.map((r) => ({ ...r, quotationId: q.id })));
        if (optionRows.length) await tx.insert(quotationOptionLines).values(optionRows.map((r) => ({ ...r, quotationId: q.id })));
        return q.id;
      });
      await audit(db, user.id, "create", "quotation", qid, { number, lines: rows.length, grandTotal: t.grand });
      // Leads (v3): link the new quotation to the lead it came from. Step 2 has leadId in its hidden "back" URL
      // (built from the page query), so no change to the shared quote editor is needed. Sets leads.quotationId
      // and moves a new or contacted lead to quoted. Never fails the save.
      // v6: an additional quotation for a running project (from the project's "Additional quote" button)
      const projRaw = form.get("projectId") ?? new URLSearchParams(String(form.get("back") ?? "").split("?")[1] ?? "").get("projectId");
      const projId = Number(projRaw);
      if (Number.isInteger(projId) && projId > 0) {
        const [pr] = await db.select({ id: projects.id, customerId: projects.customerId }).from(projects).where(eq(projects.id, projId));
        if (pr && pr.customerId === header.customerId) {
          await db.update(quotations).set({ projectId: pr.id }).where(eq(quotations.id, qid));
          await audit(db, user.id, "update", "quotation", qid, { projectId: pr.id, additional: true });
          revalidatePath(`/projects/${pr.id}`);
        }
      }
      const leadRaw = form.get("leadId") ?? new URLSearchParams(String(form.get("back") ?? "").split("?")[1] ?? "").get("leadId");
      const leadId = Number(leadRaw);
      if (Number.isInteger(leadId) && leadId > 0 && (await linkQuotationToLead(db, leadId, qid, user.id))) {
        revalidatePath("/leads");
        revalidatePath(`/leads/${leadId}`);
      }
    }
    if (!id && needs) approvalNote = ". This quotation needs approval before it can be sent";
    if (autoTier) await recordAutoDiscount(db, user.id, qid, h.discountPct, autoTier, "Discount entered in the quotation editor");
    // v9: the "Also save to the item master" ticks (never fails the quotation that was just saved)
    const hsnSaved = await saveHsnToItems(db, user, lines, { type: "quotation", id: qid }).catch((e) => { console.error("[hsn] item master update failed", e); return 0; });
    if (hsnSaved) { revalidatePath("/items"); approvalNote += `. HSN saved to ${hsnSaved} item${hsnSaved === 1 ? "" : "s"} in the item master`; }
    revalidateQuote(qid);
    const skipped = all.length - lines.length;
    const optNote = optionRows.length ? ` and ${optionRows.length} alternative option line${optionRows.length === 1 ? "" : "s"}` : "";
    target = `/quotations/${qid}?ok=${encodeURIComponent(`Quotation saved with ${rows.length} line${rows.length === 1 ? "" : "s"}${optNote}${skipped ? ` (${skipped} zero-qty lines left out)` : ""}${approvalNote}`)}`;
  } catch (e) {
    const back = rawId ? `/quotations/${rawId}/edit` : safeBack(form.get("back"), "/quotations/new");
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- status transitions
export async function markSent(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = safeBack(form.get("back"), `/quotations/${id}`);
  let target: string;
  try {
    const { db, q } = await loadQuote(id);
    if (q.status !== "draft") throw new Error("Only a draft quotation can be marked as sent");
    await assertApprovedToSend(db, q, "mark it as sent");
    await assertPriceControls(db, q, "mark it as sent"); // v5: floors and discount approval, every role
    const next = q.nextFollowUpDate && q.nextFollowUpDate >= todayIST() ? q.nextFollowUpDate : addDays(todayIST(), await followUpEveryDays(db));
    await db.update(quotations).set({ status: "sent", sentAt: new Date(), nextFollowUpDate: next, issuedAt: q.issuedAt ?? new Date() }).where(eq(quotations.id, id));
    await closeBoqReady(db, id);
    await audit(db, user.id, "update", "quotation", id, { status: "sent", nextFollowUpDate: next });
    await scheduleQuoteFollowUps(db, id, user.id); // v5: coordinator calls on day 1, 5 and 15
    revalidateQuote(id);
    target = withMsg(back, "ok", `Marked as sent. Follow-up scheduled for ${next}`);
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

export async function markNegotiation(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = safeBack(form.get("back"), `/quotations/${id}`);
  let target: string;
  try {
    const { db, q } = await loadQuote(id);
    if (q.status !== "sent") throw new Error("Only a sent quotation can move to negotiation");
    await db.update(quotations).set({ status: "negotiation", nextFollowUpDate: q.nextFollowUpDate ?? addDays(todayIST(), await followUpEveryDays(db)) }).where(eq(quotations.id, id));
    await audit(db, user.id, "update", "quotation", id, { status: "negotiation" });
    revalidateQuote(id);
    target = withMsg(back, "ok", "Moved to negotiation");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

const lostSchema = z.object({
  id: idSchema,
  category: z.enum(LOST_CATEGORIES, { message: "Choose why the quotation was lost" }),
  reason: z.string().trim().max(1000).nullish().transform((v) => v ?? ""),
}).refine((p) => p.category !== "other" || p.reason.length >= 3, { message: "Please describe the reason (Other needs a note)", path: ["reason"] });

export async function markLost(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = safeBack(form.get("back"), `/quotations/${id}`);
  let target: string;
  try {
    const p = lostSchema.parse({ id: form.get("id"), category: form.get("category") || undefined, reason: form.get("reason") });
    const { db, q } = await loadQuote(p.id);
    if (!isEditableStatus(q.status)) throw new Error(`Quotation is already ${q.status}`);
    const reason = p.reason || LOST_CATEGORY_LABEL[p.category];
    await db.update(quotations).set({ status: "lost", lostCategory: p.category, lostReason: reason, closedAt: new Date(), nextFollowUpDate: null,
      lostVerificationStatus: "pending", lostVerifiedBy: null, lostVerifiedAt: null, lostVerificationNote: null }).where(eq(quotations.id, id)); // v5: waits for independent verification
    await audit(db, user.id, "update", "quotation", id, { status: "lost", category: p.category, reason });
    revalidateQuote(id);
    target = withMsg(back, "ok", `${q.number} marked as lost`);
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

const wonSchema = z.object({
  id: idSchema,
  customerPoNumber: optText(80),
  customerPoDate: optDate,
  expectedDelivery: optDate,
  createProject: z.boolean(),
  projectName: optText(200),
  budget: z.union([z.literal(""), z.coerce.number().min(0, "Budget cannot be negative").max(1e11)]).nullish(),
});

/** Won → sales order (+ optional project) + price_history(kind 'quote'). */
export async function markWon(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = safeBack(form.get("back"), `/quotations/${id}`);
  let target: string;
  try {
    const p = wonSchema.parse({
      id: form.get("id"), customerPoNumber: form.get("customerPoNumber"), customerPoDate: form.get("customerPoDate"),
      expectedDelivery: form.get("expectedDelivery"),
      createProject: form.get("createProject") === "on", projectName: form.get("projectName"), budget: form.get("budget"),
    });
    const { db, q } = await loadQuote(p.id);
    if (!isEditableStatus(q.status)) throw new Error(`Quotation is already ${q.status}`);
    // v6: a discount approved after the quotation was issued is not on it yet; the order must carry the agreed price
    const waiting = unappliedDiscount(q, await quoteNegotiations(db, q.id));
    if (waiting != null) {
      throw new Error(`A ${waiting}% discount was approved after this quotation was sent, so its price is not the agreed price yet. Use Revise first (the revision carries the discount), then mark the revision won`);
    }
    await assertApprovedToSend(db, q, "mark it as won");
    await assertPriceControls(db, q, "mark it as won"); // v5
    // v5: an order needs PO evidence
    if (!p.customerPoNumber) throw new Error("Enter the customer's PO number. An order is only created against a customer PO");
    // v10 (client, 31 Dec 2026): the PO date too, and one customer PO is one order
    if (!p.customerPoDate) throw new Error("Enter the customer's PO date");
    if (p.customerPoDate > todayIST(1)) throw new Error("The PO date cannot be in the future");
    const dupPo = await orderWithPo(db, q.customerId, p.customerPoNumber);
    if (dupPo) throw new Error(duplicatePoMessage(p.customerPoNumber, dupPo));
    const lines = (await db.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(asc(quotationLines.sortOrder)))
      .filter((l) => l.qty > 0);
    if (!lines.length) throw new Error("Quotation has no lines");
    const [cust] = await db.select({ name: customers.name, creditLimit: customers.creditLimit }).from(customers).where(eq(customers.id, q.customerId));
    const today = todayIST();
    const t = computeQuoteTotals(lines, q.discountPct, q.gstPct);
    // v5: credit limit (0 = no limit). Over the limit only the owner may confirm, with an explicit tick.
    const credit = await customerCredit(db, q.customerId, cust?.creditLimit ?? 0, t.grand);
    if (credit.over) {
      if (user.role !== "admin") throw new Error("This order takes the customer over their credit limit. Only the owner can confirm it");
      if (form.get("creditOverride") !== "on") throw new Error("This order takes the customer over their credit limit. Tick “Confirm over credit limit” to go ahead");
      await auditChange(db, user.id, "update", "quotation", id, { creditOverride: true, limit: credit.limit, exposure: credit.exposure });
    }
    const factor = 1 - (q.discountPct || 0) / 100;
    const company = parseCompany(q.company); // v7: the order and project stay in the quotation's company
    const soNumber = await nextNumber(db, "sales_order", today, company);
    const wonSalesperson = await salespersonFromQuote(db, id); // v9: the order is credited to the quotation's salesperson
    // v6: an additional quotation joins its project instead of creating a new one
    const [joinProject] = q.projectId ? await db.select({ id: projects.id, status: projects.status }).from(projects).where(eq(projects.id, q.projectId)) : [];
    const projectCode = p.createProject && !joinProject ? await nextNumber(db, "project", today, company) : null;

    const result = await db.transaction(async (tx) => {
      const upd = await tx.update(quotations)
        .set({ status: "won", closedAt: new Date(), nextFollowUpDate: null, sentAt: q.sentAt ?? new Date() })
        .where(and(eq(quotations.id, id), inArray(quotations.status, ["draft", "sent", "negotiation"])))
        .returning({ id: quotations.id });
      if (!upd.length) throw new Error("Quotation was already closed by someone else");
      let projectId: number | null = null;
      if (joinProject) {
        const budgetAdd = round2(t.cost + t.erection * factor);
        await tx.update(projects).set({
          contractValue: sql`${projects.contractValue} + ${t.taxable}`,
          budget: sql`${projects.budget} + ${canSeeBuyingCost(user.role) && typeof p.budget === "number" ? p.budget : budgetAdd}`,
          // extra work reopens a project that was finishing
          ...(joinProject.status === "completed" || joinProject.status === "closed" ? { status: "active" } : {}),
        }).where(eq(projects.id, joinProject.id));
        projectId = joinProject.id;
      } else if (projectCode) {
        // v5: a typed budget is a cost figure, accepted only from buying-cost roles
        const budget = typeof p.budget === "number" && canSeeBuyingCost(user.role) ? p.budget : round2(t.cost + t.erection * factor);
        const [pr] = await tx.insert(projects).values({
          company, code: projectCode,
          name: (p.projectName || suggestProjectName(cust?.name ?? q.projectName ?? "Customer", q.system ? [q.system] : [])).slice(0, 200),
          customerId: q.customerId, quotationId: id, status: "planning", siteAddress: q.siteLocation,
          contractValue: t.taxable, budget, notes: `Created from quotation ${q.number}`,
        }).returning({ id: projects.id });
        projectId = pr.id;
      }
      // Line rate = supply + erection (net of the quotation discount so the order total equals the quoted value excl. GST).
      const soLines = lines.map((l, i) => ({
        sortOrder: i + 1, itemId: l.itemId,
        description: [l.boqRef, l.description].filter(Boolean).join(" ").slice(0, 4000),
        qty: l.qty, uom: l.uom, rate: round2((l.supplyRate + l.erectionRate) * factor), remarks: l.remarks,
      }));
      const total = round2(soLines.reduce((s, l) => s + l.qty * l.rate, 0));
      const [so] = await tx.insert(salesOrders).values({
        company, number: soNumber, customerId: q.customerId, customerPoNumber: p.customerPoNumber, customerPoDate: p.customerPoDate,
        quotationId: id, projectId, status: "open", orderDate: today, expectedDelivery: p.expectedDelivery, total,
        notes: `From quotation ${q.number}`, createdBy: user.id, salespersonId: wonSalesperson, acceptanceRequired: true,
      }).returning({ id: salesOrders.id });
      await tx.insert(salesOrderLines).values(soLines.map((l) => ({ ...l, orderId: so.id })));
      await autoLinkOrderLines(tx as unknown as Db, so.id); // v10: free-text lines that name one item go to What to buy
      const ph = lines.filter((l) => l.itemId != null).map((l) => ({
        itemId: l.itemId!, kind: "quote", rate: l.supplyRate, date: today, customerId: q.customerId,
        refType: "quotation", refId: id, qty: l.qty,
      }));
      if (ph.length) await tx.insert(priceHistory).values(ph);
      return { soId: so.id, projectId };
    });
    await audit(db, user.id, "update", "quotation", id, { status: "won", salesOrderId: result.soId, projectId: result.projectId });
    await audit(db, user.id, "create", "sales_order", result.soId, { number: soNumber, fromQuotation: id });
    await alertOrderPunched(db, result.soId, user.name); // v10: the owner hears about every new order
    if (result.projectId && projectCode) await audit(db, user.id, "create", "project", result.projectId, { code: projectCode, fromQuotation: id });
    if (joinProject) await audit(db, user.id, "update", "project", joinProject.id, { additionalQuotation: id, contractValueAdded: t.taxable });
    revalidateQuote(id);
    revalidatePath("/orders");
    revalidatePath("/projects");
    target = withMsg(`/quotations/${id}`, "ok", `Won! Sales order ${soNumber} created${projectCode ? ` and project ${projectCode}` : ""}`);
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- copy / revise / delete / prices / email
async function copyQuotation(userId: number, srcId: number, mode: "revise" | "duplicate") {
  const db = await getDb();
  const [q] = await db.select().from(quotations).where(eq(quotations.id, srcId));
  if (!q) throw new Error("Quotation not found");
  await assertQuoteInScope(q); // sales revises or copies only its own quotations
  const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, srcId)).orderBy(asc(quotationLines.sortOrder));
  const pricing = await getPricingSettings(db);
  const today = todayIST();
  let number: string, revision: number;
  if (mode === "revise") {
    if (q.status === "draft" && !q.issuedAt) throw new Error("A draft can be edited directly, no revision needed");
    if (q.status === "won") throw new Error("A won quotation cannot be revised");
    const base = q.number.replace(/-R\d+$/, "");
    const fam = await db.select({ revision: quotations.revision }).from(quotations)
      .where(or(eq(quotations.number, base), like(quotations.number, `${base}-R%`)));
    revision = Math.max(q.revision, ...fam.map((f) => f.revision)) + 1;
    number = revisionNumber(base, revision);
  } else {
    number = await nextNumber(db, "quotation", today, parseCompany(q.company));
    revision = 0;
  }
  const newId = await db.transaction(async (tx) => {
    const [n] = await tx.insert(quotations).values({
      company: parseCompany(q.company), number, revision, customerId: q.customerId, projectName: q.projectName, siteLocation: q.siteLocation, system: q.system,
      templateId: q.templateId, status: "draft", quoteDate: today, validUntil: addDays(today, pricing.quoteValidityDays),
      // a copy for another customer or job does not inherit the discount approved on the original: ask again if needed
      preparedBy: userId, salespersonId: q.salespersonId, // v9: a revision or a copy stays with the same salesperson
      markupPct: q.markupPct, discountPct: mode === "duplicate" ? 0 : q.discountPct, gstPct: q.gstPct,
      subtotalSupply: q.subtotalSupply, subtotalErection: q.subtotalErection, costTotal: q.costTotal, taxAmount: q.taxAmount,
      grandTotal: q.grandTotal, terms: q.terms, lumpSum: q.lumpSum, lumpSumSections: cleanSections(q.lumpSumSections),
      // v5 customer documents: same offer template; a revision keeps the engineer decision on the identical technical BOQ
      offerType: q.offerType, brand: q.brand,
      // v6: a revision of an additional quotation stays with its project
      ...(mode === "revise" ? { projectId: q.projectId } : {}),
      ...(mode === "revise"
        ? { techBoqStatus: q.techBoqStatus, techBoqApprovedBy: q.techBoqApprovedBy, techBoqApprovedAt: q.techBoqApprovedAt, techBoqNote: q.techBoqNote }
        : { techBoqStatus: lines.some((l) => l.qty > 0 && l.specToConfirm) ? "pending" : "not_required" }),
      notes: mode === "revise" ? [q.notes, `Revision of ${q.number}`].filter(Boolean).join("\n") : q.notes,
    }).returning({ id: quotations.id });
    if (lines.length) {
      await tx.insert(quotationLines).values(lines.map((l) => ({
        quotationId: n.id, sortOrder: l.sortOrder, boqRef: l.boqRef, section: l.section, itemId: l.itemId, description: l.description,
        qty: l.qty, uom: l.uom, costRate: l.costRate, costDate: l.costDate, costVendorId: l.costVendorId, costSource: l.costSource,
        supplyRate: l.supplyRate, erectionRate: l.erectionRate, remarks: l.remarks, lineFloor: l.lineFloor, categoryId: l.categoryId,
        specToConfirm: l.specToConfirm, hsn: l.hsn,
      })));
    }
    // v6: alternative options travel with the copy
    const optRows = await tx.select().from(quotationOptionLines).where(eq(quotationOptionLines.quotationId, srcId));
    if (optRows.length) await tx.insert(quotationOptionLines).values(optRows.map((o) => ({ ...o, id: undefined, quotationId: n.id })));
    // v5: Annexure B (AMC options) and Annexure C (refill schedule) travel with the copy
    const [amcRows, refillRows] = await Promise.all([
      tx.select().from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, srcId)),
      tx.select().from(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, srcId)),
    ]);
    if (amcRows.length) await tx.insert(quotationAmcOptions).values(amcRows.map((o) => ({ ...o, id: undefined, quotationId: n.id })));
    if (refillRows.length) await tx.insert(quotationRefillSchedule).values(refillRows.map((r) => ({ ...r, id: undefined, quotationId: n.id })));
    if (mode === "revise" && (q.status === "sent" || q.status === "negotiation" || (q.status === "draft" && q.issuedAt))) {
      // superseded: drop the old revision from the open pipeline / follow-up tracker
      await tx.update(quotations).set({
        status: "expired", nextFollowUpDate: null, closedAt: new Date(),
        notes: [q.notes, `Superseded by revision ${number}`].filter(Boolean).join("\n"),
      }).where(eq(quotations.id, srcId));
    }
    return n.id;
  });
  await audit(db, userId, "create", "quotation", newId, { number, [mode === "revise" ? "revisionOf" : "duplicateOf"]: srcId });
  if (mode === "revise") {
    await carryNegotiations(db, srcId, newId); // v5: approved discount reaches the customer via the revision
    // the owner's open change request moves to the revision, where the team makes the changes and sends it back
    if (parseApprovalStatus(q.approvalStatus) === "changes_requested") {
      await db.update(quotations).set({
        approvalStatus: "changes_requested", approvalNote: q.approvalNote, approvalRequestedAt: q.approvalRequestedAt,
        approvalRequestedBy: q.approvalRequestedBy, approvedBy: q.approvedBy, approvedAt: q.approvedAt,
      }).where(eq(quotations.id, newId));
      await audit(db, q.approvedBy ?? userId, "update", "quotation", newId, {
        approval: "changes_requested", from: "changes_requested", note: q.approvalNote, reason: `carried over from ${q.number}`,
        snapshot: (await lastChangeSnapshot(db, srcId)) ?? snapshotOf(q),
      });
      await closeChangeRequests(db, srcId);
      await openChangeRequests(db, newId, [q.approvalRequestedBy, userId].filter((x) => x !== q.approvedBy), {
        title: `Update quotation ${number}: the owner asked for changes`, message: q.approvalNote ?? "The owner asked for changes", link: `/quotations/${newId}`,
      });
    }
  } else {
    await refreshLineFloors(db, newId);
    if (Number(q.discountPct) > 0) await recalcQuotation(db, newId); // totals without the dropped discount
  }
  return { newId, number };
}

export async function reviseQuotation(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const r = await copyQuotation(user.id, id, "revise");
    revalidateQuote(id);
    target = `/quotations/${r.newId}/edit?ok=${encodeURIComponent(`Revision ${r.number} created as draft`)}`;
  } catch (e) {
    target = withMsg(`/quotations/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

export async function duplicateQuotation(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const r = await copyQuotation(user.id, id, "duplicate");
    revalidatePath("/quotations");
    target = `/quotations/${r.newId}/edit?ok=${encodeURIComponent(`Copied to new draft ${r.number}. Use “Refresh prices” for today's costs. Any discount was not copied: add it again and it goes for approval`)}`;
  } catch (e) {
    target = withMsg(`/quotations/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

export async function deleteDraft(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    // v5: no hard delete by sales (or anyone but the owner); others mark the quotation lost instead
    if (user.role !== "admin") throw new Error("Only the owner can delete a quotation. Mark it lost instead");
    const { db, q } = await loadQuote(id);
    if (q.status !== "draft") throw new Error("Only draft quotations can be deleted");
    await db.transaction(async (tx) => {
      await tx.delete(quotationLines).where(eq(quotationLines.quotationId, id));
      await tx.delete(quotationOptionLines).where(eq(quotationOptionLines.quotationId, id));
      await tx.delete(followUps).where(eq(followUps.quotationId, id));
      await tx.delete(quotations).where(and(eq(quotations.id, id), eq(quotations.status, "draft")));
    });
    await audit(db, user.id, "delete", "quotation", id, { number: q.number });
    revalidatePath("/quotations");
    target = `/quotations?ok=${encodeURIComponent(`Draft ${q.number} deleted`)}`;
  } catch (e) {
    target = withMsg(`/quotations/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

export async function refreshPrices(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const { db, q } = await loadQuote(id);
    if (q.status !== "draft" || isQuoteLocked(q)) throw new Error("Prices can only be refreshed on a draft. Use Revise for a sent quotation");
    const changed = await refreshLinePrices(db, id, q.markupPct);
    await refreshLineFloors(db, id); // v5
    const t = await recalcQuotation(db, id);
    await audit(db, user.id, "update", "quotation", id, { refreshPrices: changed, grandTotal: t?.grand });
    let extra = "";
    if (changed) {
      const needs = (await approvalReasonsFor(db, q)).length > 0;
      const prev = parseApprovalStatus(q.approvalStatus);
      const next = approvalAfterChange(prev, needs);
      if (next !== prev) {
        await db.update(quotations).set(approvalPatch(next, prev, user.id)).where(eq(quotations.id, id));
        await audit(db, user.id, "update", "quotation", id, { approval: next, from: prev, reason: "prices refreshed" });
        if (next === "pending") extra = ". It is back with the admin for approval";
      }
    }
    revalidateQuote(id);
    target = withMsg(`/quotations/${id}`, "ok", changed ? `Prices and price dates refreshed on ${changed} line${changed === 1 ? "" : "s"} from the latest costs${extra}` : "All prices were already up to date");
  } catch (e) {
    target = withMsg(`/quotations/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

const emailSchema = z.object({
  id: idSchema,
  to: z.string().trim().email("Enter a valid email address").max(200),
  cc: z.union([z.string().trim().email("Invalid CC address").max(200), z.literal("")]).nullish(),
  message: optText(2000),
});

/** Queues an HTML summary to the customer (no attachment). A draft is marked as sent. */
export async function emailQuotation(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const p = emailSchema.parse({ id: form.get("id"), to: form.get("to"), cc: form.get("cc"), message: form.get("message") });
    const { db, q } = await loadQuote(id);
    await assertApprovedToSend(db, q, "email it");
    await assertPriceControls(db, q, "email it"); // v5
    const [cust] = await db.select().from(customers).where(eq(customers.id, q.customerId));
    const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(asc(quotationLines.sortOrder));
    const company = await getCompanySettings(db, parseCompany(q.company));
    const options = await db.select().from(quotationOptionLines).where(eq(quotationOptionLines.quotationId, id)).orderBy(asc(quotationOptionLines.sortOrder), asc(quotationOptionLines.id));
    const html = quotationEmailHtml({ q, customer: cust, lines, company, message: p.message, senderName: user.name, options });
    await queueEmail(db, {
      to: p.to, cc: p.cc || undefined, subject: `Quotation ${q.number}${q.projectName ? `: ${q.projectName}` : ""} | ${company.name}`.slice(0, 250),
      html, entityType: "quotation", entityId: id,
    });
    let extra = "";
    if (q.status === "draft") {
      const next = addDays(todayIST(), await followUpEveryDays(db));
      await db.update(quotations).set({ status: "sent", sentAt: new Date(), nextFollowUpDate: q.nextFollowUpDate ?? next, issuedAt: q.issuedAt ?? new Date() }).where(eq(quotations.id, id));
      await closeBoqReady(db, id);
      extra = " and marked as sent";
      await scheduleQuoteFollowUps(db, id, user.id); // v5: coordinator calls on day 1, 5 and 15
    }
    await audit(db, user.id, "email", "quotation", id, { to: p.to });
    revalidateQuote(id);
    revalidatePath("/emails");
    target = withMsg(`/quotations/${id}`, "ok", `Quotation emailed to ${p.to}${extra}`);
  } catch (e) {
    target = withMsg(`/quotations/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- approval actions (rule 11)
const requestSchema = z.object({ id: idSchema, note: optText(1000) });
const replySchema = z.string().trim().min(3, "Please say what you changed, so the owner can see it").max(1000);

type Db = Awaited<ReturnType<typeof getDb>>;
type Quote = typeof quotations.$inferSelect;
/** What the owner looked at: kept with a change request so the reply can show what changed. */
type ApprovalSnapshot = { grandTotal: number; taxable: number; discountPct: number };
const snapshotOf = (q: Pick<Quote, "grandTotal" | "subtotalSupply" | "subtotalErection" | "discountPct">): ApprovalSnapshot => ({
  grandTotal: round2(q.grandTotal), taxable: round2((q.subtotalSupply + q.subtotalErection) * (1 - (Number(q.discountPct) || 0) / 100)), discountPct: Number(q.discountPct) || 0,
});

/** The snapshot saved with the owner's latest change request on this quotation (null for older requests). */
async function lastChangeSnapshot(db: Db, quotationId: number): Promise<ApprovalSnapshot | null> {
  const [row] = await db.select({ details: auditLog.details }).from(auditLog)
    .where(and(eq(auditLog.entityType, "quotation"), eq(auditLog.entityId, quotationId), sql`${auditLog.details}->>'approval' in ('changes_requested', 'rejected')`))
    .orderBy(desc(auditLog.at), desc(auditLog.id)).limit(1);
  const snap = (row?.details as Record<string, unknown> | null)?.snapshot as Partial<ApprovalSnapshot> | undefined;
  return snap && typeof snap.grandTotal === "number" ? { grandTotal: snap.grandTotal, taxable: Number(snap.taxable) || 0, discountPct: Number(snap.discountPct) || 0 } : null;
}

/** Plain "what changed" for the owner: totals and discount before and after. */
function changeSummary(before: ApprovalSnapshot | null, after: ApprovalSnapshot): string {
  if (!before) return "";
  const out: string[] = [];
  if (Math.abs(before.grandTotal - after.grandTotal) > 0.5) out.push(`total ${money(before.grandTotal)} to ${money(after.grandTotal)}`);
  if (Math.abs(before.discountPct - after.discountPct) > 1e-9) out.push(`discount ${before.discountPct}% to ${after.discountPct}%`);
  return out.length ? `Changed: ${out.join(", ")}` : "Totals and discount unchanged";
}

/**
 * Sales asks the owner to approve a quotation that needs approval (not_required → pending), or sends it back after the
 * owner requested changes (changes_requested → pending, with a reply saying what changed; the history keeps the totals
 * and discount before and after).
 */
export async function requestApproval(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const p = requestSchema.parse({ id: form.get("id"), note: form.get("note") });
    const { db, q } = await loadQuote(p.id);
    if (!isEditableStatus(q.status)) throw new Error(`A ${q.status} quotation doesn't need approval`);
    const prev = parseApprovalStatus(q.approvalStatus);
    if (prev === "pending") throw new Error("Approval has already been requested");
    if (prev === "approved") throw new Error("This quotation is already approved");
    const resubmit = prev === "changes_requested";
    const reasons = await approvalReasonsFor(db, q);
    if (!reasons.length && !resubmit) throw new Error("This quotation doesn't need approval under the current pricing settings");
    const note = resubmit ? replySchema.parse(form.get("note") ?? "") : p.note;
    const after = snapshotOf(q);
    const before = resubmit ? await lastChangeSnapshot(db, id) : null;
    const changed = resubmit ? changeSummary(before, after) : "";
    const upd = await db.update(quotations).set({
      approvalStatus: "pending", approvalRequestedAt: new Date(), approvalRequestedBy: user.id, approvedBy: null, approvedAt: null, approvalNote: note,
    }).where(and(eq(quotations.id, id), inArray(quotations.approvalStatus, resubmit ? ["changes_requested", "rejected"] : [q.approvalStatus])))
      .returning({ id: quotations.id });
    if (!upd.length) throw new Error("Someone else just changed this quotation's approval. Please reload and try again");
    await audit(db, user.id, "update", "quotation", id, {
      approval: "pending", from: prev, note, reasons,
      ...(resubmit ? { reason: "sent back after changes", before, after, changed } : {}),
    });
    if (resubmit) await closeChangeRequests(db, id);
    // REQ-110: the owner gets a bell notification, not only the dashboard tile, with the estimate to decide on
    const review = await ownerReviewFor(db, q);
    await openOwnerApproval(db, quoteApprovalKey(id), {
      title: resubmit ? `Quotation ${q.number} updated and sent back for approval` : `Quotation ${q.number} waiting for your approval`,
      message: (resubmit
        ? `${user.name} made your changes${q.projectName ? ` (${q.projectName})` : ""}. Reply: ${note}${changed ? `. ${changed}` : ""}. ${reviewLine(review, money)}`
        : `${user.name} asked for price approval${q.projectName ? ` (${q.projectName})` : ""}. ${reasons.join(" ")}${p.note ? ` Note: ${p.note}` : ""} ${reviewLine(review, money)}`).slice(0, 1000),
      link: `/quotations/${id}`, entityType: "quotation", entityId: id,
    });
    revalidateQuote(id);
    target = withMsg(`/quotations/${id}`, "ok", resubmit ? "Sent back to the owner for approval with your reply" : "Approval requested. The owner will review the prices");
  } catch (e) {
    target = withMsg(`/quotations/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

const decideSchema = z.object({ id: idSchema, note: optText(1000) });
const changesSchema = z.object({ id: idSchema, note: z.string().trim().min(3, "Please write what the team should change").max(1000) });

async function requireApprover() {
  const user = await requireWrite("quotations", "quotations");
  if (user.role !== "admin") throw new Error("Only the owner can approve quotations or request changes");
  return user;
}

/** The people who act on a change request: who asked for approval and who prepared the quotation (not the owner). */
const teamOf = (q: Quote, ownerId: number) => [q.approvalRequestedBy, q.preparedBy].filter((x): x is number => x != null && x !== ownerId);

/**
 * The owner approves (pending or changes requested → approved), or approves directly without a request. Any discount
 * and any price is allowed; below floor, below cost, low margin or above the usual discount limit must be confirmed in
 * the popup first, and those warnings are saved in the history.
 */
export async function approveQuotation(form: FormData) {
  const user = await requireApprover();
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const p = decideSchema.parse({ id: form.get("id"), note: form.get("note") });
    const { db, q } = await loadQuote(p.id);
    if (!isEditableStatus(q.status)) throw new Error(`A ${q.status} quotation can't be approved`);
    const prev = parseApprovalStatus(q.approvalStatus);
    if (prev === "approved") throw new Error("This quotation is already approved");
    const reasons = await approvalReasonsFor(db, q);
    if (prev === "not_required" && !reasons.length) throw new Error("This quotation doesn't need approval");
    const warnings = assertOwnerConfirmed((await ownerReviewFor(db, q)).warnings, ownerConfirmed(form));
    const upd = await db.update(quotations).set({
      approvalStatus: "approved", approvedBy: user.id, approvedAt: new Date(),
      approvalNote: p.note ?? q.approvalNote,
      ...(q.approvalRequestedAt ? {} : { approvalRequestedAt: new Date(), approvalRequestedBy: user.id }),
    }).where(and(eq(quotations.id, id), eq(quotations.approvalStatus, q.approvalStatus))).returning({ id: quotations.id });
    if (!upd.length) throw new Error("Someone else just changed this quotation's approval. Please reload and try again");
    await audit(db, user.id, "update", "quotation", id, { approval: "approved", from: prev, note: p.note, ...(warnings.length ? { override: warnings } : {}) });
    await closeOwnerApproval(db, quoteApprovalKey(id));
    await closeChangeRequests(db, id);
    for (const uid of new Set(teamOf(q, user.id))) {
      await notifyRequester(db, uid, quoteApprovalKey(id), {
        title: `Quotation ${q.number} approved`, message: `${user.name} approved the prices. You can send it now.${p.note ? ` Note: ${p.note}` : ""}`,
        link: `/quotations/${id}`, entityType: "quotation", entityId: id,
      });
    }
    revalidateQuote(id);
    target = withMsg(`/quotations/${id}`, "ok", warnings.length ? "Approved anyway. Your decision and the warnings are saved in the history" : "Approved. The quotation can now be sent");
  } catch (e) {
    target = withMsg(`/quotations/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

/**
 * The owner requests changes with a note (pending → changes_requested). The person who asked and the person who
 * prepared it get it at the top of Home and as an alert; the quotation and its editor show the note until it is
 * sent back for approval.
 */
export async function requestQuoteChanges(form: FormData) {
  const user = await requireApprover();
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const p = changesSchema.parse({ id: form.get("id"), note: form.get("note") });
    const { db, q } = await loadQuote(p.id);
    if (!isEditableStatus(q.status)) throw new Error(`A ${q.status} quotation can't be sent back for changes`);
    const prev = parseApprovalStatus(q.approvalStatus);
    if (prev !== "pending") throw new Error("Only a quotation waiting for approval can be sent back for changes");
    const upd = await db.update(quotations).set({ approvalStatus: "changes_requested", approvedBy: user.id, approvedAt: new Date(), approvalNote: p.note })
      .where(and(eq(quotations.id, id), eq(quotations.approvalStatus, "pending"))).returning({ id: quotations.id });
    if (!upd.length) throw new Error("Someone else just changed this quotation's approval. Please reload and try again");
    await audit(db, user.id, "update", "quotation", id, { approval: "changes_requested", from: prev, note: p.note, snapshot: snapshotOf(q) });
    await closeOwnerApproval(db, quoteApprovalKey(id));
    const team = await openChangeRequests(db, id, teamOf(q, user.id), {
      title: `Update quotation ${q.number}: the owner asked for changes`, message: `${user.name}: ${p.note}`.slice(0, 1000), link: `/quotations/${id}`,
    });
    revalidateQuote(id);
    target = withMsg(`/quotations/${id}`, "ok", team.length ? "Changes requested. The team has your note at the top of their Home" : "Changes requested. Your note is on the quotation");
  } catch (e) {
    target = withMsg(`/quotations/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- v6: alternative options (REQ-098)
const useOptionSchema = z.object({ id: idSchema, group: z.string().trim().min(1).max(120) });

/**
 * "Use this option": the option group joins the main scope. When it replaces a section, that section's lines move out
 * as an option named "Original: <section>" (so the swap can be undone the same way). Only on a quotation that can still
 * be edited (a draft not yet issued); a sent quotation is revised first. Prices and approvals are re-checked like an edit.
 */
export async function useQuoteOption(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = `/quotations/${id}`;
  let target: string;
  try {
    const p = useOptionSchema.parse({ id: form.get("id"), group: form.get("group") });
    const { db, q } = await loadQuote(p.id);
    if (!isEditableStatus(q.status) || isQuoteLocked(q)) {
      throw new Error("This quotation has been issued. Use Revise first, then use the option on the new revision");
    }
    const [main, opts] = await Promise.all([
      db.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(asc(quotationLines.sortOrder), asc(quotationLines.id)),
      db.select().from(quotationOptionLines).where(eq(quotationOptionLines.quotationId, id)).orderBy(asc(quotationOptionLines.sortOrder), asc(quotationOptionLines.id)),
    ]);
    const chosen = opts.filter((o) => o.optionGroup.trim() === p.group);
    if (!chosen.length) throw new Error("Option not found");
    const replaces = chosen[0].replacesSection?.trim() || null;
    const outgoing = replaces ? main.filter((l) => (l.section ?? "").trim() === replaces) : [];
    const staying = main.filter((l) => !outgoing.includes(l));
    const section = replaces ?? p.group;
    const nextMain = [
      ...staying.map((l) => ({ ...l, id: undefined })),
      ...chosen.map((o) => ({
        quotationId: id, sortOrder: 0, boqRef: o.boqRef, section, itemId: o.itemId, description: o.description, qty: o.qty, uom: o.uom,
        costRate: o.costRate, costDate: o.costDate, costVendorId: o.costVendorId, costSource: o.costSource,
        supplyRate: o.supplyRate, erectionRate: o.erectionRate, remarks: o.remarks, categoryId: o.categoryId, specToConfirm: false, lineFloor: null,
      })),
    ].map((l, i) => ({ ...l, sortOrder: i + 1 }));
    const outName = replacedGroupName(replaces ?? "");
    const newOptions = outgoing.map((l, i) => ({
      quotationId: id, optionGroup: outName, replacesSection: replaces, sortOrder: i + 1,
      boqRef: l.boqRef, itemId: l.itemId, description: l.description, qty: l.qty, uom: l.uom, costRate: l.costRate, costDate: l.costDate,
      costVendorId: l.costVendorId, costSource: l.costSource, supplyRate: l.supplyRate, erectionRate: l.erectionRate, remarks: l.remarks, categoryId: l.categoryId,
    }));
    const t = computeQuoteTotals(nextMain, q.discountPct, q.gstPct);
    const pricing = await getPricingSettings(db);
    const needs = quoteApprovalReasons(nextMain, pricing, q).length > 0;
    const prevStatus = parseApprovalStatus(q.approvalStatus);
    const nextStatus = approvalAfterChange(prevStatus, needs);
    await db.transaction(async (tx) => {
      await tx.delete(quotationLines).where(eq(quotationLines.quotationId, id));
      await tx.insert(quotationLines).values(nextMain);
      await tx.delete(quotationOptionLines).where(and(eq(quotationOptionLines.quotationId, id), inArray(quotationOptionLines.id, chosen.map((o) => o.id))));
      if (newOptions.length) await tx.insert(quotationOptionLines).values(newOptions);
      await tx.update(quotations).set({
        subtotalSupply: t.supply, subtotalErection: t.erection, costTotal: t.cost, taxAmount: t.tax, grandTotal: t.grand,
        ...approvalPatch(nextStatus, prevStatus, user.id),
      }).where(eq(quotations.id, id));
    });
    await refreshLineFloors(db, id);
    await audit(db, user.id, "update", "quotation", id, { useOption: p.group, replaces, grandTotal: t.grand, ...(nextStatus !== prevStatus ? { approval: nextStatus, from: prevStatus, reason: "option used" } : {}) });
    revalidateQuote(id);
    target = withMsg(back, "ok", `${p.group} is now in the scope${replaces ? ` in place of ${replaces} (kept as an option)` : ""}. New total ${money(t.grand)}${nextStatus === "pending" ? ". It needs a fresh approval" : ""}`);
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- v9 salesperson
/** Changes the salesperson on any quotation (also sent, won or lost ones: it is not a price change). Audited. */
export async function setQuoteSalesperson(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = Number(form.get("id"));
  let target: string;
  try {
    if (!Number.isInteger(id) || id <= 0) throw new Error("Quotation not found");
    const { db, q } = await loadQuote(id);
    const salespersonId = await checkSalesperson(db, salespersonFromForm(form.get("salespersonId")), q.salespersonId);
    const changes = diffFields(q, { salespersonId }, ["salespersonId"]);
    if (Object.keys(changes).length) {
      await db.update(quotations).set({ salespersonId }).where(eq(quotations.id, id));
      await audit(db, user.id, "update", "quotation", id, { salespersonId }, changes);
    }
    revalidateQuote(id);
    target = withMsg(`/quotations/${id}?tab=details`, "ok", "Salesperson saved");
  } catch (e) {
    target = withMsg(`/quotations/${Number.isInteger(id) && id > 0 ? id : ""}`, "err", errMsg(e));
  }
  redirect(target);
}
