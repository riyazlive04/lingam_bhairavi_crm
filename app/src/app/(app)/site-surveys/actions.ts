"use server";
/**
 * Site survey and NBC rule table actions. Maintainer: Sirah Digital.
 * Survey: save (create / edit), send for owner approval, approve (as is or changed), reopen, recalculate,
 * create a draft quotation. Rule table and settings: admin only (checked here, not only in the UI).
 */
import { getActiveCompany } from "@/lib/active-company";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { PHONE_MESSAGE, isValidPhone } from "@/lib/phone";
import { getDb, type DB } from "@/db";
import { boqTemplateLines, boqTemplates, customers, leads, nbcRules, quotationLines, quotations, settings, siteSurveys } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getCustomerDefaults } from "@/lib/document-settings";
import { publicError } from "@/lib/errors";
import { addDays, round2, todayIST } from "@/lib/format";
import { computeQuoteTotals, costSnapshot, getPricingSettings, suggestRates, type CostSource } from "@/lib/pricing";
import { getCompanySettings } from "@/lib/quotations";
import { canWrite } from "@/lib/rbac";
import { nextNumber } from "@/lib/sequence";
import {
  HOME_STATE, INDIAN_STATES, NBC_FIGURE_KEYS, NBC_GROUPS, NBC_SYSTEM_KEYS, TEMPLATE_KEYS, TEMPLATE_KEY_LABEL, figureText, finalDecision, fullyDecided,
  groupByCode, noteNumbers, notesText, parseRecommendation, parseSurveyStatus, quotationPlan, recommend, type Cell, type NbcSystemKey, type Requirements, type SurveyFacts,
  type TemplateKey,
} from "@/lib/nbc";
import { itemPricing } from "../quotations/_lib/data";
import { SETTING_SETBACK, SETTING_TEMPLATES, getNbcSettings, loadRules } from "./_lib/data";
import { addSurveyFile, deleteSurveyFile } from "./_lib/files";
import { cleanMapLink, mapsLinkFor, parseLatLng } from "@/lib/site-visits";
import { linkVisitSurvey } from "../site-visits/_lib/visits";
import { AttachmentError } from "@/lib/attachments";
import { aiReviewConfigured, reviewSurveyWithAI, surveyExtras } from "@/lib/ai-review";
import { closeSurveyApprovalAlert, notifySurveyAwaitingApproval } from "./_lib/approval-alert";
import { FORM3_KEYS, FORM3_MAX, onlyForm3, type Form3Key } from "@/lib/form3";
import { saveForm3Details } from "./_lib/form3";

// ---------------------------------------------------------------- helpers
const idSchema = z.coerce.number().int().positive();
const optId = z.union([idSchema, z.literal("")]).nullish().transform((v) => (typeof v === "number" ? v : null));
const optPhone = z.string().trim().max(30).nullish().refine((v) => !v || isValidPhone(v), PHONE_MESSAGE).transform((v) => (v ? v : null));
const optText = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));
const optNum = (max: number, label: string) => z.union([z.literal(""), z.coerce.number().min(0, `${label} cannot be negative`).max(max, `${label} looks too large`)])
  .nullish().transform((v) => (v === "" || v == null ? null : round2(v)));
const optInt = (max: number, label: string) => z.union([z.literal(""), z.coerce.number().int(`${label} must be a whole number`).min(0, `${label} cannot be negative`).max(max, `${label} looks too large`)])
  .nullish().transform((v) => (v === "" || v == null ? null : v));

function errMsg(e: unknown) {
  return publicError(e, "Something went wrong. Please try again.");
}
function withMsg(path: string, key: "ok" | "err", msg: string) {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`;
}
function revalidateSurvey(id?: number) {
  revalidatePath("/site-surveys");
  if (id) revalidatePath(`/site-surveys/${id}`);
}
async function requireAdmin() {
  const user = await requireWrite("surveys", "surveys");
  if (user.role !== "admin") throw new Error("Only the owner (admin) can do this");
  return user;
}
async function loadSurvey(db: DB, id: number) {
  const [s] = await db.select().from(siteSurveys).where(eq(siteSurveys.id, id));
  if (!s) throw new Error("Site survey not found");
  return s;
}
function factsOf(s: typeof siteSurveys.$inferSelect): SurveyFacts {
  return {
    groupCode: s.groupCode, subdivision: s.subdivision, heightM: s.heightM, floorsAbove: s.floorsAbove, basements: s.basements,
    plotAreaSqm: s.plotAreaSqm, builtUpAreaSqm: s.builtUpAreaSqm, rooms: s.rooms, setbacks: s.setbacks, supply: s.supply, state: s.state ?? HOME_STATE,
  };
}
async function computeFor(db: DB, facts: SurveyFacts) {
  const [rules, cfg] = await Promise.all([loadRules(db, { activeOnly: true }), getNbcSettings(db)]);
  return recommend(facts, rules, { setbackCheckM: cfg.setbackCheckM });
}

// ---------------------------------------------------------------- survey: create / edit
const GROUP_CODES = NBC_GROUPS.map((g) => g.code) as [string, ...string[]];

const surveySchema = z.object({
  id: optId,
  customerId: optId,
  newCustomerName: optText(200),
  newCustomerPhone: optPhone,
  newCustomerCity: optText(80),
  leadId: optId,
  projectName: z.string({ message: "Enter the project name" }).trim().min(1, "Enter the project name").max(200),
  siteAddress: optText(2000),
  state: z.enum(INDIAN_STATES, { message: "Pick the state of the site" }).default(HOME_STATE),
  groupCode: z.enum(GROUP_CODES, { message: "Pick the occupancy group" }),
  subdivision: optText(20),
  heightM: optNum(1000, "Height"),
  floorsAbove: optInt(300, "Floors"),
  basements: optInt(20, "Basements"),
  plotAreaSqm: optNum(1e8, "Plot area"),
  builtUpAreaSqm: optNum(1e8, "Built-up area"),
  rooms: optInt(100000, "Rooms"),
  setbackFront: optNum(1000, "Setback"),
  setbackRear: optNum(1000, "Setback"),
  setbackLeft: optNum(1000, "Setback"),
  setbackRight: optNum(1000, "Setback"),
  approachRoadM: optNum(1000, "Approach road width"),
  supply: z.union([z.enum(["LT", "HT"]), z.literal("")]).nullish().transform((v) => (v ? v : null)),
  notes: optText(4000),
  areaAsTold: optText(120),
  // v6 (REQ-095): site location
  geoLat: optText(20),
  geoLng: optText(20),
  mapLink: optText(500),
  // v6 (REQ-092): survey started from a site visit
  visitId: optId,
});

export async function saveSurvey(form: FormData) {
  const user = await requireWrite("surveys", "surveys");
  const rawId = Number(form.get("id")) || null;
  let target: string;
  try {
    const p = surveySchema.parse(Object.fromEntries(form));
    const group = groupByCode(p.groupCode)!;
    const subdivision = p.subdivision && group.subdivisions.some((s) => s.code === p.subdivision) ? p.subdivision : null;
    const db = await getDb();

    let lead: typeof leads.$inferSelect | undefined;
    if (p.leadId) {
      [lead] = await db.select().from(leads).where(eq(leads.id, p.leadId));
      if (!lead) throw new Error("Lead not found");
    }
    let customerId = p.customerId;
    if (p.newCustomerName) {
      const [c] = await db.insert(customers).values({ name: p.newCustomerName, phone: p.newCustomerPhone, city: p.newCustomerCity, type: "customer", creditLimit: (await getCustomerDefaults(db)).creditLimit })
        .returning({ id: customers.id });
      customerId = c.id;
      await audit(db, user.id, "create", "customer", c.id, { name: p.newCustomerName, via: "site survey" });
      revalidatePath("/customers");
    } else if (customerId) {
      const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId));
      if (!c) throw new Error("Customer not found");
    } else if (lead?.customerId) {
      customerId = lead.customerId;
    }

    const setbacks: Record<string, number> = {};
    if (p.setbackFront != null) setbacks.front = p.setbackFront;
    if (p.setbackRear != null) setbacks.rear = p.setbackRear;
    if (p.setbackLeft != null) setbacks.left = p.setbackLeft;
    if (p.setbackRight != null) setbacks.right = p.setbackRight;
    const facts: SurveyFacts = {
      groupCode: p.groupCode, subdivision, heightM: p.heightM, floorsAbove: p.floorsAbove, basements: p.basements ?? 0,
      plotAreaSqm: p.plotAreaSqm, builtUpAreaSqm: p.builtUpAreaSqm, rooms: p.rooms, setbacks, supply: p.supply, state: p.state,
    };
    const answers: Record<string, string | number> = {};
    if (p.approachRoadM != null) answers.approachRoadM = p.approachRoadM;
    if (p.notes) answers.notes = p.notes;
    if (p.areaAsTold) answers.areaAsTold = p.areaAsTold;
    const result = await computeFor(db, facts);
    const geo = parseLatLng(p.geoLat, p.geoLng);
    const mapLink = cleanMapLink(p.mapLink) ?? (geo ? mapsLinkFor(geo.lat, geo.lng) : null);
    const values = {
      customerId, leadId: p.leadId, projectName: p.projectName, siteAddress: p.siteAddress, state: p.state,
      geoLat: geo?.lat ?? null, geoLng: geo?.lng ?? null, mapLink,
      groupCode: p.groupCode, subdivision, heightM: p.heightM, floorsAbove: p.floorsAbove, basements: p.basements ?? 0,
      plotAreaSqm: p.plotAreaSqm, builtUpAreaSqm: p.builtUpAreaSqm, rooms: p.rooms, setbacks, supply: p.supply, answers,
      result, matchedRuleId: result.ruleIds[0] ?? null,
    };

    let id: number;
    if (p.id) {
      const s = await loadSurvey(db, p.id);
      const st = parseSurveyStatus(s.status);
      if (st === "approved" || st === "quoted") throw new Error("An approved survey can't be edited. Ask the owner to reopen it");
      // Form 3 rows typed on the fire licence page live in the same answers; keep them
      await db.update(siteSurveys).set({ ...values, answers: { ...onlyForm3(s.answers), ...answers } }).where(eq(siteSurveys.id, s.id));
      id = s.id;
      await audit(db, user.id, "update", "site_survey", id, { group: p.groupCode, subdivision, heightM: p.heightM, rule: result.ruleIds[0] ?? null });
    } else {
      const number = await nextNumber(db, "site_survey");
      const [row] = await db.insert(siteSurveys).values({ ...values, number, status: "draft", createdBy: user.id }).returning({ id: siteSurveys.id });
      id = row.id;
      await audit(db, user.id, "create", "site_survey", id, { number, group: p.groupCode, subdivision, rule: result.ruleIds[0] ?? null });
    }
    if (p.visitId && !p.id) await linkVisitSurvey(db, user.id, p.visitId, id);
    if (lead) {
      await db.update(leads).set({ siteSurveyId: id, ...(customerId && !lead.customerId ? { customerId } : {}) }).where(eq(leads.id, lead.id));
      revalidatePath("/leads");
      revalidatePath(`/leads/${lead.id}`);
    }
    revalidateSurvey(id);
    const msg = result.confidence === "clear" ? "Survey saved. The NBC check gives a clear answer" : "Survey saved. Some points need the owner's review";
    target = withMsg(`/site-surveys/${id}`, "ok", msg);
  } catch (e) {
    // keep the lead link on a new survey so the retry still belongs to the enquiry
    const leadId = Number(form.get("leadId")) || 0;
    const visitId = Number(form.get("visitId")) || 0;
    target = withMsg(rawId ? `/site-surveys/${rawId}/edit` : visitId > 0 ? `/site-surveys/new?visitId=${visitId}` : leadId > 0 ? `/site-surveys/new?leadId=${leadId}` : "/site-surveys/new", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- survey: fire licence application (Form 3)
const form3Schema = z.object(Object.fromEntries(
  FORM3_KEYS.map((k) => [k, z.string().max(FORM3_MAX, `Keep each answer under ${FORM3_MAX} characters`).optional()]),
) as Record<Form3Key, z.ZodOptional<z.ZodString>>);

/** Saves the hand-typed rows of Form 3. Allowed at any survey status: it does not change the recommendation. */
export async function saveForm3(form: FormData) {
  const user = await requireWrite("surveys", "surveys");
  const id = Number(form.get("id")) || 0;
  let target: string;
  try {
    if (!Number.isInteger(id) || id <= 0) throw new Error("Site survey not found");
    const submitted = form3Schema.parse(Object.fromEntries(FORM3_KEYS.map((k) => [k, form.get(k) ?? undefined])));
    const db = await getDb();
    const kept = await saveForm3Details(db, id, submitted);
    await audit(db, user.id, "update", "site_survey", id, { form3: kept.map((k) => k.slice("form3.".length)) });
    revalidatePath(`/site-surveys/${id}/form3`);
    target = withMsg(`/site-surveys/${id}/form3`, "ok", "Form 3 details saved");
  } catch (e) {
    target = withMsg(id > 0 ? `/site-surveys/${id}/form3/edit` : "/site-surveys", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- survey: drawings and photos
/** Called from the browser once per file (photos already resized), so each request stays under Vercel's 4.5 MB cap. */
export async function uploadSurveyFile(form: FormData): Promise<{ error?: string }> {
  try {
    const user = await requireWrite("surveys", "surveys");
    const id = idSchema.parse(form.get("id"));
    const file = form.get("file");
    if (!(file instanceof File)) throw new AttachmentError("Choose a file to add.");
    const db = await getDb();
    await addSurveyFile(db, user.id, id, file.name, new Uint8Array(await file.arrayBuffer()));
    revalidatePath(`/site-surveys/${id}`);
    return {};
  } catch (e) {
    return { error: publicError(e, "The file could not be saved. Please try again.", [AttachmentError]) };
  }
}

export async function removeSurveyFile(form: FormData) {
  const user = await requireWrite("surveys", "surveys");
  const id = idSchema.parse(form.get("id"));
  const fileId = idSchema.parse(form.get("fileId"));
  let target: string;
  try {
    const db = await getDb();
    await deleteSurveyFile(db, user, id, fileId);
    revalidatePath(`/site-surveys/${id}`);
    target = withMsg(`/site-surveys/${id}`, "ok", "File removed");
  } catch (e) {
    target = withMsg(`/site-surveys/${id}`, "err", publicError(e, "Something went wrong. Please try again.", [AttachmentError]));
  }
  redirect(target);
}

// ---------------------------------------------------------------- survey: workflow
export async function sendForApproval(form: FormData) {
  const user = await requireWrite("surveys", "surveys");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const db = await getDb();
    const s = await loadSurvey(db, id);
    if (parseSurveyStatus(s.status) !== "draft") throw new Error("This survey is not a draft");
    await db.update(siteSurveys).set({ status: "recommended" }).where(eq(siteSurveys.id, id));
    await audit(db, user.id, "update", "site_survey", id, { status: "recommended" });
    // tell the owner; the survey is already sent, so a failed notice must not undo it
    let told = "";
    try {
      const n = await notifySurveyAwaitingApproval(db, s, user.name);
      told = n.emails ? ". The owner has an alert and an email" : ". The owner has an alert";
    } catch (e) {
      console.error("[site-surveys] owner notice failed", e);
    }
    revalidateSurvey(id);
    revalidatePath("/alerts");
    target = withMsg(`/site-surveys/${id}`, "ok", `Sent to the owner for approval${told}`);
  } catch (e) {
    target = withMsg(`/site-surveys/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

const approveSchema = z.object({ id: idSchema, mode: z.enum(["as_is", "change"]), note: optText(2000) });

export async function approveSurvey(form: FormData) {
  const user = await requireAdmin();
  const id = idSchema.parse(form.get("surveyId"));
  let target: string;
  try {
    const p = approveSchema.parse({ id: form.get("surveyId"), mode: form.get("mode"), note: form.get("note") });
    const db = await getDb();
    const s = await loadSurvey(db, id);
    const st = parseSurveyStatus(s.status);
    if (st !== "draft" && st !== "recommended") throw new Error("This survey is already approved");
    const rec = parseRecommendation(s.result) ?? await computeFor(db, factsOf(s));
    const overrides: Partial<Record<NbcSystemKey, Cell>> = {};
    if (p.mode === "change") {
      for (const k of NBC_SYSTEM_KEYS) {
        const v = form.get(`sys_${k}`);
        if (v === "R" || v === "NR") overrides[k] = v;
      }
    } else if (!fullyDecided(rec)) {
      throw new Error("Some systems are not decided by the rule table, or NBC and the state rules differ. Use Change and approve to decide them");
    }
    const final = finalDecision(rec, overrides);
    if (final.changed.length && !p.note) throw new Error("Add a short note on what you changed and why");
    await db.update(siteSurveys).set({
      status: "approved", result: { ...rec, final }, reviewNote: p.note, approvedBy: user.id, approvedAt: new Date(),
    }).where(eq(siteSurveys.id, id));
    await audit(db, user.id, "update", "site_survey", id, { status: "approved", changed: final.changed, note: p.note });
    await closeSurveyApprovalAlert(db, id);
    revalidateSurvey(id);
    revalidatePath("/alerts");
    target = withMsg(`/site-surveys/${id}`, "ok", final.changed.length ? `Approved with ${final.changed.length} change${final.changed.length === 1 ? "" : "s"}` : "Approved as recommended");
  } catch (e) {
    target = withMsg(`/site-surveys/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

export async function reopenSurvey(form: FormData) {
  const user = await requireAdmin();
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const db = await getDb();
    const s = await loadSurvey(db, id);
    if (parseSurveyStatus(s.status) !== "approved") throw new Error("Only an approved survey can be reopened");
    const rec = parseRecommendation(s.result);
    const rest = rec ? { ...rec, final: undefined } : s.result;
    await db.update(siteSurveys).set({ status: "recommended", result: rest, approvedBy: null, approvedAt: null }).where(eq(siteSurveys.id, id));
    await audit(db, user.id, "update", "site_survey", id, { status: "recommended", reopened: true });
    revalidateSurvey(id);
    target = withMsg(`/site-surveys/${id}`, "ok", "Reopened. It can be edited and approved again");
  } catch (e) {
    target = withMsg(`/site-surveys/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

export async function recalculateSurvey(form: FormData) {
  const user = await requireWrite("surveys", "surveys");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    const db = await getDb();
    const s = await loadSurvey(db, id);
    const st = parseSurveyStatus(s.status);
    if (st !== "draft" && st !== "recommended") throw new Error("An approved survey keeps the recommendation the owner approved");
    const result = await computeFor(db, factsOf(s));
    await db.update(siteSurveys).set({ result, matchedRuleId: result.ruleIds[0] ?? null }).where(eq(siteSurveys.id, id));
    await audit(db, user.id, "update", "site_survey", id, { recalculated: true, rule: result.ruleIds[0] ?? null });
    revalidateSurvey(id);
    target = withMsg(`/site-surveys/${id}`, "ok", "Recommendation updated with the current rule table");
  } catch (e) {
    target = withMsg(`/site-surveys/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

/** AI second opinion: advisory text stored in ai_review. Never touches result, matchedRuleId or the owner's decision. */
export async function generateAiReview(form: FormData) {
  const user = await requireWrite("surveys", "surveys");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    if (!aiReviewConfigured()) throw new Error("AI review is not set up. Ask the administrator to set ANTHROPIC_API_KEY");
    const db = await getDb();
    const s = await loadSurvey(db, id);
    const facts = factsOf(s);
    const rec = parseRecommendation(s.result) ?? await computeFor(db, facts);
    const review = await reviewSurveyWithAI(facts, rec, surveyExtras(s));
    if (!review) throw new Error("The AI review could not be written right now. Try again in a minute");
    await db.update(siteSurveys).set({ aiReview: review }).where(eq(siteSurveys.id, id));
    await audit(db, user.id, "update", "site_survey", id, { aiReview: true, model: review.model, points: review.pointsToCheck.length });
    revalidateSurvey(id);
    target = withMsg(`/site-surveys/${id}`, "ok", "AI second opinion added");
  } catch (e) {
    target = withMsg(`/site-surveys/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- survey: draft quotation
type QuoteRow = {
  sortOrder: number; boqRef: string | null; section: string; itemId: number | null; description: string; qty: number; uom: string;
  costRate: number; costDate: string | null; costVendorId: number | null; costSource: CostSource; supplyRate: number; erectionRate: number; remarks: string | null;
};
const SECTION_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export async function createQuotationFromSurvey(form: FormData) {
  const user = await requireWrite("surveys", "surveys");
  const id = idSchema.parse(form.get("id"));
  let target: string;
  try {
    // v6: the site engineer can start the BOQ too; Sales prices it later
    const isEngineer = user.role === "engineer";
    if (!canWrite(user, "quotations") && !isEngineer) throw new Error("You do not have permission to create quotations");
    const db = await getDb();
    const s = await loadSurvey(db, id);
    const st = parseSurveyStatus(s.status);
    if (st === "quoted" && s.quotationId) throw new Error("A quotation was already created from this survey");
    if (st !== "approved") throw new Error("The owner must approve the recommendation before a quotation is made");
    const rec = parseRecommendation(s.result);
    if (!rec?.final) throw new Error("The owner's decision is missing. Ask the owner to approve again");

    // customer: the survey's, else the lead's, else a new customer from the lead
    let customerId = s.customerId;
    const [lead] = s.leadId ? await db.select().from(leads).where(eq(leads.id, s.leadId)) : [];
    if (!customerId && lead) {
      customerId = lead.customerId;
      if (!customerId) {
        const [c] = await db.insert(customers).values({ name: lead.company || lead.name, contactPerson: lead.company ? lead.name : null, phone: lead.phone, email: lead.email, city: lead.city, type: "customer", creditLimit: (await getCustomerDefaults(db)).creditLimit })
          .returning({ id: customers.id });
        customerId = c.id;
        await db.update(leads).set({ customerId }).where(eq(leads.id, lead.id));
        await audit(db, user.id, "create", "customer", c.id, { name: lead.company || lead.name, via: "site survey lead" });
      }
    }
    if (!customerId) throw new Error("Choose the customer on the survey first (Edit survey)");

    // what to quote: the systems the owner approved, plus the fire pumps when the table lists them
    const required: TemplateKey[] = NBC_SYSTEM_KEYS.filter((k) => rec.final!.systems[k] === "R");
    const pumpFigures = rec.figures.filter((f) => (f.key === "pumpUgLpm" || f.key === "pumpTerraceLpm") && (f.status === "value" || f.status === "see_note"));
    if (pumpFigures.length) required.push("pumps");
    if (!required.length) throw new Error("No fire protection system is required for this building, so there is nothing to quote");

    const co = await getActiveCompany(user); // v7: the quotation goes into the company this session works in
    const [cfg, pricing, company] = await Promise.all([getNbcSettings(db), getPricingSettings(db), getCompanySettings(db, co)]);
    const markup = pricing.defaultMarkupPct;
    const plan = quotationPlan(required, cfg.templates);
    const tplIds = plan.map((p) => p.templateId).filter((x): x is number => x != null);
    const [tpls, tplLines] = tplIds.length
      ? await Promise.all([
        db.select({ id: boqTemplates.id, active: boqTemplates.active }).from(boqTemplates).where(inArray(boqTemplates.id, tplIds)),
        db.select().from(boqTemplateLines).where(inArray(boqTemplateLines.templateId, tplIds)).orderBy(asc(boqTemplateLines.sortOrder), asc(boqTemplateLines.id)),
      ])
      : [[], []];
    const priceMap = await itemPricing(db, tplLines.map((l) => l.itemId).filter((x): x is number => x != null));
    const sysNote = (k: TemplateKey) => {
      const x = rec.systems.find((y) => y.key === k);
      return x && x.status === "required_note" && rec.final!.systems[x.key] === "R" ? `Subject to NBC ${notesText(x.notes)}` : null;
    };
    const freeText = (k: TemplateKey) => k === "pumps"
      ? `Fire pump set as per NBC 2016 (${pumpFigures.map((f) => `${f.label.toLowerCase()}: ${figureText(f)}`).join("; ")}): quantities to be measured`
      : `${TEMPLATE_KEY_LABEL[k]} as per NBC 2016: quantities to be measured`;

    const rows: QuoteRow[] = [];
    let placeholders = 0;
    const today = todayIST();
    plan.forEach((p, gi) => {
      const title = p.keys.map((k, i) => (i === 0 ? TEMPLATE_KEY_LABEL[k] : TEMPLATE_KEY_LABEL[k].charAt(0).toLowerCase() + TEMPLATE_KEY_LABEL[k].slice(1))).join(" and ");
      const section = `${SECTION_LETTERS[gi] ?? String(gi + 1)} - ${title}`.slice(0, 120);
      const noteRemark = p.keys.map(sysNote).filter(Boolean).join("; ") || null;
      const tplOk = p.templateId != null && tpls.some((t) => t.id === p.templateId && t.active);
      const lines = tplOk ? tplLines.filter((l) => l.templateId === p.templateId) : [];
      for (const l of lines) {
        const it = l.itemId != null ? priceMap.get(l.itemId) : undefined;
        let costRate = 0, supplyRate = 0, erectionRate = 0, costDate: string | null = today, costVendorId: number | null = null, costSource: CostSource = "manual";
        if (it) {
          ({ costRate, supplyRate, erectionRate } = suggestRates(it, markup));
          ({ costDate, costVendorId, costSource } = costSnapshot(it)); // rule 10: cost with its date and supplier
        }
        // Rule 3: a line is never saved with qty 0, so a template line without a default quantity is kept at 1 to be measured.
        const def = Number(l.defaultQty) || 0;
        if (def <= 0) placeholders++;
        const remarks = [def > 0 ? null : "Quantity to be measured", noteRemark].filter(Boolean).join("; ") || null;
        rows.push({
          sortOrder: rows.length + 1, boqRef: l.boqRef, section, itemId: it ? l.itemId : null, description: l.description, qty: def > 0 ? def : 1, uom: l.uom,
          costRate, costDate, costVendorId, costSource, supplyRate: round2(supplyRate), erectionRate: round2(erectionRate), remarks,
        });
      }
      if (!lines.length) {
        for (const k of p.keys) {
          placeholders++;
          rows.push({
            sortOrder: rows.length + 1, boqRef: null, section, itemId: null, description: freeText(k), qty: 1, uom: "Lot",
            costRate: 0, costDate: today, costVendorId: null, costSource: "manual", supplyRate: 0, erectionRate: 0, remarks: sysNote(k),
          });
        }
      }
    });

    const water = rec.figures.filter((f) => (f.key === "ugTankL" || f.key === "terraceTankL") && f.status !== "not_required");
    // state figures are not merged into NBC's (owner's choice); they go in the notes so the quote is sized against both
    const stateFigs = rec.state?.rec.figures.filter((f) => f.status === "value" || f.status === "see_note") ?? [];
    const notes = [
      `Prepared from site survey ${s.number}${rec.rule?.sourceRef ? ` (${rec.rule.sourceRef})` : ""}.`,
      water.length ? `Water storage as per NBC 2016: ${water.map((f) => `${f.label.toLowerCase()} ${figureText(f)}`).join("; ")}.` : "",
      stateFigs.length ? `As per ${rec.state!.label}: ${stateFigs.map((f) => `${f.label.toLowerCase()} ${figureText(f, rec.state!.label)}`).join("; ")}.` : "",
      "Final design subject to the fire department's approval.",
    ].filter(Boolean).join("\n");
    const t = computeQuoteTotals(rows, 0, pricing.gstPct);
    const hydrantKeys: TemplateKey[] = ["hoseReel", "wetRiser", "downComer", "yardHydrant", "sprinkler"];
    const system = required.some((k) => hydrantKeys.includes(k)) ? "hydrant_sprinkler"
      : required.some((k) => k === "manualAlarm" || k === "autoDetection") ? "fire_alarm"
      : required.includes("extinguisher") ? "extinguisher_new" : "general";
    const number = await nextNumber(db, "quotation", today, co);
    const qid = await db.transaction(async (tx) => {
      const [q] = await tx.insert(quotations).values({
        company: co, number, revision: 0, status: "draft", customerId: customerId!, projectName: s.projectName, siteLocation: s.siteAddress?.slice(0, 200) ?? null,
        system, quoteDate: today, validUntil: addDays(today, pricing.quoteValidityDays), preparedBy: isEngineer ? (lead?.ownerId ?? null) : user.id, markupPct: markup, discountPct: 0,
        salespersonId: user.role === "sales" ? user.id : (lead?.ownerId ?? null), // v9: the salesperson quoting, else the lead's owner
        gstPct: pricing.gstPct, terms: company.quoteTerms, notes,
        subtotalSupply: t.supply, subtotalErection: t.erection, costTotal: t.cost, taxAmount: t.tax, grandTotal: t.grand,
      }).returning({ id: quotations.id });
      await tx.insert(quotationLines).values(rows.map((r) => ({ ...r, quotationId: q.id })));
      await tx.update(siteSurveys).set({ status: "quoted", quotationId: q.id, customerId }).where(eq(siteSurveys.id, id));
      if (lead) await tx.update(leads).set({ quotationId: q.id }).where(and(eq(leads.id, lead.id), isNull(leads.quotationId)));
      return q.id;
    });
    await audit(db, user.id, "create", "quotation", qid, { number, lines: rows.length, grandTotal: t.grand, fromSurvey: s.number });
    await audit(db, user.id, "update", "site_survey", id, { status: "quoted", quotationId: qid });
    revalidateSurvey(id);
    revalidatePath("/quotations");
    revalidatePath("/");
    if (lead) revalidatePath(`/leads/${lead.id}`);
    const extra = placeholders ? `. ${placeholders} line${placeholders === 1 ? " has" : "s have"} quantity 1 to be measured` : "";
    if (isEngineer) revalidatePath("/tech-boq");
    target = isEngineer
      ? withMsg(`/tech-boq/${qid}`, "ok", `BOQ ${number} created from ${s.number} with ${rows.length} line${rows.length === 1 ? "" : "s"}${extra}. Check the quantities, add or remove lines, then approve it`)
      : withMsg(`/quotations/${qid}`, "ok", `Draft quotation created from ${s.number} with ${rows.length} line${rows.length === 1 ? "" : "s"}${extra}. Check quantities and prices before sending`);
  } catch (e) {
    target = withMsg(`/site-surveys/${id}`, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- rule table (admin only)
const cellSchema = z.enum(["R", "NR"]).catch("NR");
/** "4 and 9", "Note 4, 9" → "4, 9" */
const notesField = z.string().trim().max(40).nullish().transform((v) => noteNumbers(v).join(", "));
const ruleSchema = z.object({
  id: optId,
  groupCode: z.enum(GROUP_CODES, { message: "Pick the occupancy group" }),
  subdivision: z.string().trim().min(1, "Enter the sub-division, for example A-1 or A-3/A-4").max(20).regex(/^[A-J](-\d{1,2})?(\s*\/\s*[A-J](-\d{1,2})?)*$/, "Sub-division looks like A-1, or A-3/A-4 for a shared row"),
  occupancy: z.string().trim().min(1, "Enter the occupancy").max(160),
  condition: z.string().trim().min(1, "Enter the condition as printed").max(200),
  minHeightM: optNum(1000, "Height"),
  minInclusive: z.string().nullish().transform((v) => v === "on" || v === "1"),
  maxHeightM: optNum(1000, "Height"),
  maxInclusive: z.string().nullish().transform((v) => v === "on" || v === "1"),
  minRooms: optInt(100000, "Rooms"),
  maxRooms: optInt(100000, "Rooms"),
  minAreaSqm: optNum(1e8, "Area"),
  maxAreaSqm: optNum(1e8, "Area"),
  sourceRef: optText(120),
  sortOrder: z.coerce.number().int().min(0).max(100000).catch(0),
  occupancyNote: notesField,
  /** "" = national NBC row */
  state: z.union([z.literal(""), z.enum(INDIAN_STATES, { message: "Pick a state from the list" })]).nullish().transform((v) => v || null),
  edition: z.string().trim().max(20, "Source name is too long (20 characters)").nullish().transform((v) => v || null),
});

export async function saveRule(form: FormData) {
  const user = await requireAdmin();
  const rawId = Number(form.get("id")) || null;
  let target: string;
  try {
    const p = ruleSchema.parse(Object.fromEntries(form));
    if (p.minHeightM != null && p.maxHeightM != null && p.minHeightM >= p.maxHeightM) throw new Error("The lower height must be below the upper height");
    if (p.minRooms != null && p.maxRooms != null && p.minRooms >= p.maxRooms) throw new Error("\"More than\" rooms must be below \"up to\" rooms");
    if (p.minAreaSqm != null && p.maxAreaSqm != null && p.minAreaSqm >= p.maxAreaSqm) throw new Error("\"More than\" area must be below \"up to\" area");
    const edition = p.edition ?? (p.state ? null : "NBC 2016");
    if (p.state && (!edition || /^nbc\b/i.test(edition))) throw new Error("Name the source of a state rule, for example TN Fire Act");
    const notes: Record<string, string> = {};
    const printed: Record<string, string> = {};
    const conds: Record<string, string> = {};
    if (p.occupancyNote) notes.occupancy = p.occupancyNote;
    const req = { notes, printed, conds } as Requirements;
    for (const k of NBC_SYSTEM_KEYS) {
      req[k] = cellSchema.parse(form.get(`cell_${k}`));
      const n = notesField.parse(form.get(`note_${k}`));
      if (n) notes[k] = n;
      const c = optText(120).parse(form.get(`cond_${k}`));
      if (c) conds[k] = c;
    }
    for (const k of NBC_FIGURE_KEYS) {
      req[k] = optNum(1e9, "Figure").parse(form.get(`fig_${k}`));
      const n = notesField.parse(form.get(`note_${k}`));
      if (n) notes[k] = n;
      const pr = optText(120).parse(form.get(`printed_${k}`));
      if (pr) printed[k] = pr;
      const c = optText(120).parse(form.get(`cond_${k}`));
      if (c) conds[k] = c;
    }
    const subdivision = p.subdivision.replace(/\s+/g, "");
    const values = {
      groupCode: p.groupCode, subdivision, occupancy: p.occupancy, condition: p.condition,
      minHeightM: p.minHeightM, minInclusive: p.minHeightM != null && p.minInclusive, maxHeightM: p.maxHeightM, maxInclusive: p.maxHeightM == null || p.maxInclusive,
      minRooms: p.minRooms, maxRooms: p.maxRooms, minAreaSqm: p.minAreaSqm, maxAreaSqm: p.maxAreaSqm,
      requirements: req, sourceRef: p.sourceRef, sortOrder: p.sortOrder, state: p.state, edition: edition!, updatedAt: new Date(),
    };
    const db = await getDb();
    let id: number;
    if (p.id) {
      const [r] = await db.select({ id: nbcRules.id }).from(nbcRules).where(eq(nbcRules.id, p.id));
      if (!r) throw new Error("Rule not found");
      await db.update(nbcRules).set(values).where(eq(nbcRules.id, p.id));
      id = p.id;
      await audit(db, user.id, "update", "nbc_rule", id, { subdivision, condition: p.condition, state: p.state, edition, requirements: req });
    } else {
      const [r] = await db.insert(nbcRules).values({ ...values, active: true }).returning({ id: nbcRules.id });
      id = r.id;
      await audit(db, user.id, "create", "nbc_rule", id, { subdivision, condition: p.condition, state: p.state, edition });
    }
    revalidatePath("/site-surveys/rules");
    target = withMsg("/site-surveys/rules", "ok", `Rule saved: ${subdivision}, ${p.condition} (row ${id})`);
  } catch (e) {
    target = withMsg(rawId ? `/site-surveys/rules/${rawId}` : "/site-surveys/rules/new", "err", errMsg(e));
  }
  redirect(target);
}

export async function setRuleActive(form: FormData) {
  const user = await requireAdmin();
  let target: string;
  try {
    const id = idSchema.parse(form.get("id"));
    const active = form.get("active") === "1";
    const db = await getDb();
    const [r] = await db.update(nbcRules).set({ active, updatedAt: new Date() }).where(eq(nbcRules.id, id)).returning({ subdivision: nbcRules.subdivision, condition: nbcRules.condition });
    if (!r) throw new Error("Rule not found");
    await audit(db, user.id, "update", "nbc_rule", id, { active });
    revalidatePath("/site-surveys/rules");
    target = withMsg("/site-surveys/rules", "ok", `${active ? "Turned on" : "Turned off"}: ${r.subdivision}, ${r.condition}`);
  } catch (e) {
    target = withMsg("/site-surveys/rules", "err", errMsg(e));
  }
  redirect(target);
}

export async function saveNbcSettings(form: FormData) {
  const user = await requireAdmin();
  let target: string;
  try {
    const db = await getDb();
    const map: Partial<Record<TemplateKey, number>> = {};
    for (const k of TEMPLATE_KEYS) {
      const v = optId.parse(form.get(`tpl_${k}`));
      if (v) map[k] = v;
    }
    const ids = [...new Set(Object.values(map))];
    if (ids.length) {
      const found = await db.select({ id: boqTemplates.id }).from(boqTemplates).where(inArray(boqTemplates.id, ids));
      if (found.length !== ids.length) throw new Error("One of the BOQ templates no longer exists");
    }
    const setback = optNum(100, "Setback check level").parse(form.get("setbackCheckM"));
    await db.insert(settings).values({ key: SETTING_TEMPLATES, value: map }).onConflictDoUpdate({ target: settings.key, set: { value: map } });
    const setbackValue = { value: setback };
    await db.insert(settings).values({ key: SETTING_SETBACK, value: setbackValue }).onConflictDoUpdate({ target: settings.key, set: { value: setbackValue } });
    await audit(db, user.id, "update", "settings", null, { key: SETTING_TEMPLATES, value: map, setbackCheckM: setback });
    revalidatePath("/site-surveys/rules");
    target = withMsg("/site-surveys/rules", "ok", "Quotation settings saved");
  } catch (e) {
    target = withMsg("/site-surveys/rules", "err", errMsg(e));
  }
  redirect(target);
}
