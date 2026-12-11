/**
 * v5 customer documents: techno-commercial offer templates (standard / fire alarm / extinguisher),
 * Annexure B (AMC options), Annexure C (refill rate schedule), standard terms and the technical BOQ
 * approval rule. Structure and wording follow the LBE FA and FE techno-commercial offers and the
 * Quotation Reference Pack. Pure functions plus one settings reader (relational query API, no runtime
 * schema imports), so it is safe to unit-test. Maintainer: Sirah Digital.
 *
 * Customer documents never carry cost, markup or margin: see `CUSTOMER_LINE_FIELDS`.
 */
import type { DB } from "@/db";

// ---------------------------------------------------------------- offer types
export const OFFER_TYPES = ["standard", "fire_alarm", "extinguisher"] as const;
export type OfferType = (typeof OFFER_TYPES)[number];
export const OFFER_TYPE_LABEL: Record<OfferType, string> = {
  standard: "Standard quotation",
  fire_alarm: "Fire alarm offer",
  extinguisher: "Fire extinguisher offer",
};
export function parseOfferType(v: unknown): OfferType {
  return (OFFER_TYPES as readonly string[]).includes(String(v)) ? (v as OfferType) : "standard";
}

/** Brand printed on the offer: the quotation's own brand, else settings company.brand, else the company name. */
export function resolveBrand(quoteBrand: string | null | undefined, company: { brand?: string | null; name: string }): string {
  return quoteBrand?.trim() || company.brand?.trim() || company.name;
}

// ---------------------------------------------------------------- templates
export type OfferTemplate = {
  /** printed as the document title, e.g. "Fire Alarm | Techno-commercial offer" */
  title: string;
  /** opening paragraph of the covering letter */
  intro: string;
  /** "Annexure A - New supply / project BOQ" lead-in */
  boqIntro: string;
  /** note under the BOQ */
  boqNote: string;
  /** technical scope of the service contract (Annexure B) */
  technicalScope: string;
  /** coverage and exclusions (Annexure B) */
  coverage: string;
  /** standard commercial terms (payment, delivery, warranty, validity, GST, exclusions) */
  terms: string[];
};

const COMMON_TERMS = [
  "Prices: all amounts are in INR and exclusive of GST, which is charged extra at the applicable rate.",
  "Payment (new supply): 50% advance with purchase order, balance as agreed before dispatch or handover.",
  "Payment (service contract): annual fee payable in advance.",
  "Delivery: 2 to 4 weeks from the date of confirmed purchase order and advance, subject to stock of the approved make.",
  "Warranty: as per the manufacturer's warranty against manufacturing defects; service dates and response times as agreed in the contract.",
  "Validity: this offer is valid for 30 days from the date above.",
  "Additional work and variations require written approval before execution.",
  "No reduction of mandatory safety scope during negotiation.",
];

export const DEFAULT_OFFER_TEMPLATES: Record<OfferType, OfferTemplate> = {
  standard: {
    title: "Quotation",
    intro: "With reference to your enquiry, we are pleased to submit our offer for the following scope of work.",
    boqIntro: "We propose the following equipment and services, subject to site survey and approved technical specifications.",
    boqNote: "",
    technicalScope: "Inspect and test the installed fire protection equipment as per the agreed asset inventory; record status and report defects.",
    coverage: "Replacement parts, consumables, civil and electrical works and major modifications are excluded unless agreed.",
    terms: [
      ...COMMON_TERMS,
      "Exclusions: civil works, power supply, scaffolding and electrical infrastructure at site are in the client's scope unless expressly included.",
      "Quantities are as per BOQ; actuals will be billed as per site measurement.",
    ],
  },
  fire_alarm: {
    title: "Fire Alarm | Techno-commercial offer",
    intro: "With reference to your enquiry, we are pleased to submit our techno-commercial offer for the supply, installation, testing and commissioning of the fire alarm system, with service contract options.",
    boqIntro: "We propose the following equipment and services, subject to site survey and approved technical specifications. All amounts are in INR, excluding GST.",
    boqNote: "Confirm approved make, model, rating, applicable standards, quantities and warranty before issue. New supply is separate from the maintenance agreement.",
    technicalScope: "Inspect panel faults, batteries, detectors, call points and sounders; perform agreed functional tests and record device status.",
    coverage: "Replacement devices, batteries, cable repairs, software licences and major modifications excluded unless agreed; confirm device compatibility and cause-and-effect matrix.",
    terms: [
      ...COMMON_TERMS,
      "Exclusions: replacement devices, batteries, cable repairs, software licences, civil and electrical works and major modifications unless expressly included.",
    ],
  },
  extinguisher: {
    title: "Extinguisher | Techno-commercial offer",
    intro: "With reference to your enquiry, we are pleased to submit our techno-commercial offer for the supply of fire extinguishers, with service contract options and a refilling rate schedule.",
    boqIntro: "We propose the following equipment and services, subject to site survey and approved technical specifications. All amounts are in INR, excluding GST.",
    boqNote: "Confirm approved make, model, rating, applicable standards, quantities and warranty before issue. New supply is separate from the maintenance agreement.",
    technicalScope: "Inspect cylinders, gauges, seals, hoses and accessibility; maintain asset register. Refill only when due or discharged, using approved media and qualified servicing.",
    coverage: "Refilling allowance: one full-fleet equivalent per contract year for the agreed fleet; unused allowance does not carry forward. Hydrotesting, spares and condemned cylinders excluded unless agreed.",
    terms: [
      ...COMMON_TERMS,
      "Exclusions: hydrotesting, spares, condemned cylinders and wall mounting accessories unless expressly included.",
    ],
  },
};

/** Footnote under Annexure B, and the refill schedule note under Annexure C (template wording). */
export const AMC_INTRO = "Choose a contract term for the agreed asset inventory. Annual fees are fixed for the selected term, subject to the defined scope and asset count.";
export const AMC_FOOTNOTE = "*Illustrative contractor visit frequency; all packages must meet applicable mandatory inspection and testing requirements. Site staff routine checks remain required.";
export const REFILL_NOTE = "Standalone refilling estimate; do not add this again when covered by the selected contract. Actual refilling is based on inspection, applicable requirements and agreed allowance.";
/** Pack page 2: printed on every customer copy. */
export const OFFICIAL_CHANNEL_NOTE = "All revisions, discounts and purchase orders must be confirmed through official company channels. Payments only to the verified company bank account. Contact the central office for quotation verification or negotiation.";

// ---------------------------------------------------------------- settings overrides (settings key "offerTemplates", JSON, no schema change)
/** What each AMC package includes (Annexure B), per contract term (index 0 = 1 year). */
export type AmcInclusion = { visitsPerYear: number; reports: boolean; qrRegister: boolean; staffDemo: boolean; prioritySupport: boolean };
export type AmcInclusions = [AmcInclusion, AmcInclusion, AmcInclusion];

export type OfferTemplateOverrides = Partial<Record<OfferType, { terms?: string[]; amcAnnualFees?: [number, number, number]; amcInclusions?: AmcInclusions }>>;

const lines = (v: unknown): string[] | undefined => {
  const arr = Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/\r?\n/) : null;
  if (!arr) return undefined;
  const out = arr.map((s) => s.trim().replace(/^\d+[.)]\s*/, "")).filter(Boolean);
  return out.length ? out : undefined;
};
const fees = (v: unknown): [number, number, number] | undefined => {
  if (!Array.isArray(v) || v.length !== 3) return undefined;
  const n = v.map(Number);
  return n.every((x) => Number.isFinite(x) && x >= 0) ? [n[0], n[1], n[2]] : undefined;
};

const bool = (v: unknown) => v === true || v === "true" || v === "on" || v === 1;
const inclusion = (v: unknown): AmcInclusion | undefined => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const e = v as Record<string, unknown>;
  const visits = Number(e.visitsPerYear);
  if (e.visitsPerYear == null || e.visitsPerYear === "" || !Number.isInteger(visits) || visits < 0 || visits > 52) return undefined;
  return { visitsPerYear: visits, reports: bool(e.reports), qrRegister: bool(e.qrRegister), staffDemo: bool(e.staffDemo), prioritySupport: bool(e.prioritySupport) };
};
const inclusions = (v: unknown): AmcInclusions | undefined => {
  if (!Array.isArray(v) || v.length !== 3) return undefined;
  const r = v.map(inclusion);
  return r.every((x): x is AmcInclusion => !!x) ? [r[0]!, r[1]!, r[2]!] : undefined;
};

export function parseOfferTemplateOverrides(raw: unknown): OfferTemplateOverrides {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: OfferTemplateOverrides = {};
  for (const t of OFFER_TYPES) {
    const e = o[t] && typeof o[t] === "object" ? (o[t] as Record<string, unknown>) : null;
    if (!e) continue;
    const terms = lines(e.terms);
    const amcAnnualFees = fees(e.amcAnnualFees);
    const amcInclusions = inclusions(e.amcInclusions);
    if (terms || amcAnnualFees || amcInclusions) {
      out[t] = { ...(terms ? { terms } : {}), ...(amcAnnualFees ? { amcAnnualFees } : {}), ...(amcInclusions ? { amcInclusions } : {}) };
    }
  }
  return out;
}

/** Template for an offer type with the admin's overrides applied. */
export function offerTemplate(type: OfferType, overrides: OfferTemplateOverrides = {}): OfferTemplate {
  const base = DEFAULT_OFFER_TEMPLATES[type];
  const o = overrides[type];
  return o?.terms ? { ...base, terms: o.terms } : base;
}

export async function getOfferTemplateOverrides(db: DB): Promise<OfferTemplateOverrides> {
  try {
    const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, "offerTemplates") });
    return parseOfferTemplateOverrides(row?.value);
  } catch {
    return {};
  }
}

/**
 * Terms printed on the customer copy. A quotation whose terms were edited keeps them; a fire alarm or
 * extinguisher offer still carrying the company default (or blank) prints the template's standard terms.
 */
export function resolveOfferTerms(o: { offerType: OfferType; quoteTerms: string | null | undefined; companyTerms: string; template: OfferTemplate }): string[] {
  const split = (s: string) => s.split(/\r?\n/).map((t) => t.trim().replace(/^\d+[.)]\s*/, "")).filter(Boolean);
  const own = (o.quoteTerms ?? "").trim();
  const isDefault = !own || own.replace(/\s+/g, " ") === o.companyTerms.trim().replace(/\s+/g, " ");
  if (o.offerType === "standard") return split(own || o.companyTerms);
  return isDefault ? o.template.terms : split(own);
}

// ---------------------------------------------------------------- Annexure B: AMC options
export type AmcOptionInput = {
  termYears: number; annualFee: number; visitsPerYear: number;
  reports: boolean; qrRegister: boolean; staffDemo: boolean; prioritySupport: boolean;
};
export type AmcOptionRow = AmcOptionInput & { id?: number; total: number; selected: boolean; sortOrder: number };

export const AMC_TIER_LABEL: Record<number, string> = { 1: "Basic / 1 yr", 2: "Professional / 2 yrs", 3: "Premium / 3 yrs" };
export const amcTierLabel = (years: number) => AMC_TIER_LABEL[years] ?? `${years} yrs`;
export const amcTotal = (annualFee: number, termYears: number) => Math.round(annualFee * termYears * 100) / 100;

/** Template fees: fire alarm 48,000 / 46,000 / 44,000; extinguisher 90,000 / 87,000 / 84,000 per year. */
export const DEFAULT_AMC_FEES: Record<OfferType, [number, number, number]> = {
  standard: [48000, 46000, 44000],
  fire_alarm: [48000, 46000, 44000],
  extinguisher: [90000, 87000, 84000],
};

/** Template package inclusions (Basic / Professional / Premium), the same for every offer type. */
export const DEFAULT_AMC_INCLUSIONS: AmcInclusions = [
  { visitsPerYear: 2, reports: true, qrRegister: false, staffDemo: false, prioritySupport: false },
  { visitsPerYear: 4, reports: true, qrRegister: true, staffDemo: true, prioritySupport: false },
  { visitsPerYear: 12, reports: true, qrRegister: true, staffDemo: true, prioritySupport: true },
];
/** Inclusions for an offer type: the admin's settings, else the template. */
export const amcInclusionsFor = (type: OfferType, overrides: OfferTemplateOverrides = {}): AmcInclusions =>
  overrides[type]?.amcInclusions ?? DEFAULT_AMC_INCLUSIONS;

/** The three template packages (Basic / Professional / Premium), with admin fee and inclusion overrides from settings. */
export function defaultAmcOptions(type: OfferType, overrides: OfferTemplateOverrides = {}): AmcOptionRow[] {
  const f = overrides[type]?.amcAnnualFees ?? DEFAULT_AMC_FEES[type];
  return amcInclusionsFor(type, overrides).map((t, i) => ({
    termYears: i + 1, ...t, annualFee: f[i], total: amcTotal(f[i], i + 1), selected: false, sortOrder: i + 1,
  }));
}

/** Single-selected rule: choosing `id` clears every other option; choosing the selected one again clears it. */
export function applySelection<T extends { id: number; selected: boolean }>(options: T[], id: number): T[] {
  const wasSelected = options.find((o) => o.id === id)?.selected ?? false;
  return options.map((o) => ({ ...o, selected: o.id === id ? !wasSelected : false }));
}

/** Comparison table rows for the print (feature x package), worded as in the template. */
export function amcComparisonRows(options: Pick<AmcOptionRow, "annualFee" | "total" | "visitsPerYear" | "reports" | "qrRegister" | "staffDemo" | "prioritySupport">[]): { feature: string; values: (string | number)[]; money?: boolean }[] {
  return [
    { feature: "Annual fee", values: options.map((o) => o.annualFee), money: true },
    { feature: "Total contract", values: options.map((o) => o.total), money: true },
    { feature: "Scheduled visits", values: options.map((o) => `${o.visitsPerYear}/year*`) },
    { feature: "Service reports", values: options.map((o) => (o.reports ? "Included" : "Optional")) },
    { feature: "QR asset register", values: options.map((o) => (o.qrRegister ? "Included" : "Optional")) },
    { feature: "Staff demonstration", values: options.map((o) => (o.staffDemo ? "Annual" : "Optional")) },
    { feature: "Priority support", values: options.map((o) => (o.prioritySupport ? "Priority" : "Standard")) },
  ];
}

// ---------------------------------------------------------------- Annexure C: refill rate schedule (never in the BOQ totals)
export type RefillRow = {
  extinguisherType: string; capacity: string | null; qty: number; refillRate: number; hptRate: number;
  frequencyMonths: number; nextDue: string | null; remarks: string | null;
};

/** Typical refill rates from the FE template (qty 1 each: the customer's fleet count is entered per quote). */
export const STANDARD_REFILL_ROWS: RefillRow[] = [
  ["ABC", "2 kg", 300], ["ABC", "4 kg", 500], ["ABC", "6 kg", 700], ["CO2", "2 kg", 450],
  ["CO2", "4.5 kg", 850], ["Foam", "9 L", 750], ["Water", "9 L", 400], ["Clean agent", "4 kg", 3500],
].map(([type, cap, rate]) => ({
  extinguisherType: String(type), capacity: String(cap), qty: 1, refillRate: Number(rate), hptRate: 0,
  frequencyMonths: 12, nextDue: null, remarks: null,
}));

/** One row of the admin's refill rate card (settings key "refillRateCard", JSON `{ rows: [...] }`). */
export type RefillRateRow = Pick<RefillRow, "extinguisherType" | "capacity" | "refillRate" | "hptRate" | "frequencyMonths">;
export const REFILL_CARD_MAX_ROWS = 60;

/** The saved rate card, or null when none is saved (or it is empty or unreadable): callers then use the standard rows. */
export function parseRefillRateCard(raw: unknown): RefillRateRow[] | null {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  if (!Array.isArray(o.rows)) return null;
  const out: RefillRateRow[] = [];
  for (const r of o.rows.slice(0, REFILL_CARD_MAX_ROWS)) {
    if (!r || typeof r !== "object") continue;
    const e = r as Record<string, unknown>;
    const type = typeof e.extinguisherType === "string" ? e.extinguisherType.trim().slice(0, 80) : "";
    const refill = Number(e.refillRate), hpt = Number(e.hptRate ?? 0), freq = Number(e.frequencyMonths ?? 12);
    if (!type || e.refillRate == null || e.refillRate === "" || !Number.isFinite(refill) || refill < 0 || !Number.isFinite(hpt) || hpt < 0) continue;
    const cap = typeof e.capacity === "string" ? e.capacity.trim().slice(0, 40) : "";
    out.push({
      extinguisherType: type, capacity: cap || null, refillRate: refill, hptRate: hpt,
      frequencyMonths: Number.isInteger(freq) && freq >= 1 && freq <= 120 ? freq : 12,
    });
  }
  return out.length ? out : null;
}

/** Rows "Add standard refill rows" puts on a quote: the saved rate card, else STANDARD_REFILL_ROWS. Qty 1 each. */
export function standardRefillRows(card: RefillRateRow[] | null | undefined): RefillRow[] {
  if (!card?.length) return STANDARD_REFILL_ROWS;
  return card.map((r) => ({ ...r, qty: 1, nextDue: null, remarks: null }));
}

export async function getRefillRateCard(db: DB): Promise<RefillRateRow[] | null> {
  try {
    const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, "refillRateCard") });
    return parseRefillRateCard(row?.value);
  } catch {
    return null;
  }
}

export function refillRowAmount(r: Pick<RefillRow, "qty" | "refillRate" | "hptRate">): number {
  return Math.round(r.qty * (r.refillRate + r.hptRate) * 100) / 100;
}
export function refillTotals(rows: Pick<RefillRow, "qty" | "refillRate" | "hptRate">[]) {
  const qty = rows.reduce((s, r) => s + r.qty, 0);
  const refill = rows.reduce((s, r) => s + r.qty * r.refillRate, 0);
  const hpt = rows.reduce((s, r) => s + r.qty * r.hptRate, 0);
  return { qty, refill: Math.round(refill * 100) / 100, hpt: Math.round(hpt * 100) / 100, total: Math.round((refill + hpt) * 100) / 100 };
}
export const refillLabel = (r: Pick<RefillRow, "extinguisherType" | "capacity">) => [r.extinguisherType, r.capacity].filter(Boolean).join(" ");

// ---------------------------------------------------------------- technical BOQ (spec to confirm + engineer approval)
export const TECH_BOQ_STATUSES = ["not_required", "pending", "approved", "rejected"] as const;
export type TechBoqStatus = (typeof TECH_BOQ_STATUSES)[number];
export const TECH_BOQ_STATUS_LABEL: Record<TechBoqStatus, string> = {
  not_required: "Not needed", pending: "Awaiting engineer", approved: "Engineer approved", rejected: "Engineer rejected",
};
export function parseTechBoqStatus(v: unknown): TechBoqStatus {
  return (TECH_BOQ_STATUSES as readonly string[]).includes(String(v)) ? (v as TechBoqStatus) : "not_required";
}

/** True while the technical BOQ waits for, or failed, engineering approval: the customer copy must not be issued. */
export function techBoqBlocksIssue(q: { techBoqStatus: string | null | undefined }): boolean {
  const s = parseTechBoqStatus(q.techBoqStatus);
  return s === "pending" || s === "rejected";
}

type TechLine = { description: string; qty: number; uom: string; specToConfirm: boolean; remarks?: string | null };

/** What the engineer approved: quantities, descriptions and which lines carry a spec to confirm. */
export function techBoqFingerprint(ls: readonly TechLine[]): string {
  return JSON.stringify(ls.filter((l) => l.qty > 0)
    .map((l) => [l.description.trim(), l.qty, l.uom, l.specToConfirm ? 1 : 0, (l.remarks ?? "").trim()].join("|")).sort());
}

/**
 * Status after the lines change. No flagged line → not_required. Flagged lines that changed since the
 * engineer's decision (or a first flag) → pending. Unchanged → keep the decision.
 */
export function nextTechBoqStatus(prev: string | null | undefined, prevLines: readonly TechLine[], nextLines: readonly TechLine[]): TechBoqStatus {
  const p = parseTechBoqStatus(prev);
  if (!nextLines.some((l) => l.qty > 0 && l.specToConfirm)) return "not_required";
  if (p === "not_required") return "pending";
  return techBoqFingerprint(prevLines) === techBoqFingerprint(nextLines) ? p : "pending";
}

// ---------------------------------------------------------------- customer-safe data
/** The only quotation line fields a customer document may carry. Cost, cost date, vendor, floor and category never leave. */
export const CUSTOMER_LINE_FIELDS = ["id", "sortOrder", "section", "boqRef", "description", "qty", "uom", "supplyRate", "erectionRate", "remarks", "specToConfirm"] as const;
export type CustomerLine = {
  id: number; sortOrder: number; section: string | null; boqRef: string | null; description: string; qty: number; uom: string;
  supplyRate: number; erectionRate: number; remarks: string | null; specToConfirm: boolean;
};
/** Copies only the customer fields (a DB row with cost fields can be passed in; they are dropped). */
export function toCustomerLine(l: CustomerLine): CustomerLine {
  return {
    id: l.id, sortOrder: l.sortOrder, section: l.section, boqRef: l.boqRef, description: l.description, qty: l.qty, uom: l.uom,
    supplyRate: l.supplyRate, erectionRate: l.erectionRate, remarks: l.remarks, specToConfirm: !!l.specToConfirm,
  };
}

/** Contact printed on customer documents: the central office, never the salesperson. */
export function customerContactLine(company: { centralContact: string; phone: string; email: string }): string {
  const c = company.centralContact.trim();
  if (c) return c;
  return [company.phone && `Phone ${company.phone}`, company.email].filter(Boolean).join(" · ");
}
