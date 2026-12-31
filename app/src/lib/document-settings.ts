/**
 * Owner-editable document settings, stored as JSON in the `settings` key/value table (no schema change):
 *   - "documentBranding": logo, authorised signatory name and designation, signature and stamp images, print toggle
 *   - "form3": default Form 3 division and the list of divisions offered
 *   - "customerDefaults": default credit limit for new customers
 * Missing or unreadable values fall back to the old hard-coded defaults, so existing databases need no data step.
 * Pure parsers plus small readers (relational query API, type-only DB import), safe to unit-test. Maintainer: Sirah Digital.
 */
import type { DB } from "@/db";
import { sniffFile } from "./attachments";
import { DEFAULT_DIVISION } from "./form3";
import { COMPANIES, companySettingKey, type CompanyKey } from "./companies";

// ---------------------------------------------------------------- images (logo, signature, stamp)
/** Each stored image is a small data URL inside the settings JSON. */
export const BRAND_IMAGE_MAX_BYTES = 300 * 1024;
export const BRAND_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";
export const BRAND_IMAGE_KEYS = ["logo", "signature", "stamp", "wordmark", "partners"] as const;
export type BrandImageKey = (typeof BRAND_IMAGE_KEYS)[number];
export type BrandImageMime = "image/png" | "image/jpeg" | "image/webp";
const IMAGE_MIMES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];

/** A message safe to show the user. */
export class BrandImageError extends Error {}

/**
 * Bytes → data URL. Only PNG, JPEG or WebP, decided by the file's first bytes (never the name or the browser's
 * type), so SVG (script inside an image) and anything renamed is refused.
 */
export function imageToDataUrl(bytes: Uint8Array): string {
  if (bytes.length === 0) throw new BrandImageError("The image is empty.");
  if (bytes.length > BRAND_IMAGE_MAX_BYTES) throw new BrandImageError("The image is over 300 KB. Save a smaller PNG or JPEG and try again.");
  const mime = sniffFile(bytes);
  if (!mime || !IMAGE_MIMES.includes(mime)) throw new BrandImageError("Only PNG, JPEG or WebP images can be used (not SVG or PDF).");
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;
/** A stored data URL is used only if it is still a valid PNG/JPEG/WebP within the size limit; anything else reads as none. */
export function safeImageDataUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > BRAND_IMAGE_MAX_BYTES * 1.4 + 64) return null;
  const m = DATA_URL.exec(v);
  if (!m) return null;
  const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  if (!bytes.length || bytes.length > BRAND_IMAGE_MAX_BYTES || sniffFile(bytes) !== m[1]) return null;
  return v;
}

// ---------------------------------------------------------------- document branding
export type DocBranding = {
  signatoryName: string;
  signatoryDesignation: string;
  logo: string | null;
  signature: string | null;
  stamp: string | null;
  /** logo at the top left of purchase orders and delivery challans (blank: the Chakraa Fire wordmark) */
  wordmark: string | null;
  /** optional strip of partner brand logos at the top right of the quotation letterhead */
  partners: string | null;
  /** print the signature and stamp images on documents (default off) */
  printSignature: boolean;
};
export const DOC_BRANDING_DEFAULTS: DocBranding = { signatoryName: "", signatoryDesignation: "", logo: null, signature: null, stamp: null, wordmark: null, partners: null, printSignature: false };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function parseDocBranding(raw: unknown): DocBranding {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    signatoryName: str(o.signatoryName, 120),
    signatoryDesignation: str(o.signatoryDesignation, 120),
    logo: safeImageDataUrl(o.logo),
    signature: safeImageDataUrl(o.signature),
    stamp: safeImageDataUrl(o.stamp),
    wordmark: safeImageDataUrl(o.wordmark),
    partners: safeImageDataUrl(o.partners),
    printSignature: o.printSignature === true,
  };
}

/** What DocSignature prints: name and designation always; signature and stamp images only with the toggle on. */
export type DocSignatory = { name?: string; designation?: string; signature?: string | null; stamp?: string | null };
export function docSignatory(b: DocBranding): DocSignatory {
  return {
    name: b.signatoryName || undefined,
    designation: b.signatoryDesignation || undefined,
    signature: b.printSignature ? b.signature : null,
    stamp: b.printSignature ? b.stamp : null,
  };
}

async function readJson(db: DB, key: string): Promise<unknown> {
  try {
    const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, key) });
    return row?.value;
  } catch {
    return undefined;
  }
}

/** v7: per company ("documentBranding" for Linga Bhairavi, "chakraa:documentBranding" for Chakraa Fire). */
export async function getDocBranding(db: DB, company: CompanyKey = "lbe"): Promise<DocBranding> {
  return parseDocBranding(await readJson(db, companySettingKey("documentBranding", company)));
}

/**
 * Letterhead logo and signature block for a DocumentSheet in one read. Chakraa Fire prints its own wordmark
 * until the owner uploads a logo for it (Linga Bhairavi keeps printing no logo until one is uploaded, as before).
 */
export async function getDocPrintBranding(db: DB, company: CompanyKey = "lbe"): Promise<{ logo: string | null; signatory: DocSignatory }> {
  const b = await getDocBranding(db, company);
  // every print carries a logo: the uploaded one, else the company's own default (LBE's red logo, Chakraa's mark)
  return { logo: printLogos(b, company).letterhead, signatory: docSignatory(b) };
}

/**
 * Logos for the client-format prints:
 *   - letterhead: the quotation's large logo box (uploaded logo, else the company's own default mark)
 *   - wordmark: top left of purchase orders and challans (uploaded wordmark, else Chakraa Fire's logo, else the
 *     Chakraa Fire wordmark, as on the client's own forms)
 *   - partners: partner brand strip at the top right of the quotation: the uploaded one, else for Linga Bhairavi the
 *     strip from its own letterhead (Chakraa Fire, 3M, Kirloskar, Honeywell; client, 26 Dec 2026; Kanex and Glyptic added
 *     at the client's request, 30 Dec 2026)
 */
export function printLogos(b: DocBranding, company: CompanyKey = "lbe"): { letterhead: string; wordmark: string; partners: string | null } {
  return {
    // owner 17 Dec 2026: the Linga Bhairavi logo at the top of every print; the Chakraa Fire logo is in the footer of every page
    letterhead: b.logo ?? (company === "lbe" ? "/brand/lbe-logo.png" : COMPANIES[company].logo),
    wordmark: b.wordmark ?? (company === "lbe" ? null : b.logo) ?? COMPANIES.chakraa.logo,
    partners: b.partners ?? (company === "lbe" ? "/brand/lbe-partners.png" : null),
  };
}

/** Everything the client-format prints need from document branding in one read. */
export async function getFormatBranding(db: DB, company: CompanyKey = "lbe") {
  const b = await getDocBranding(db, company);
  return { ...printLogos(b, company), signatory: docSignatory(b) };
}

// ---------------------------------------------------------------- Form 3 divisions
export const FORM3_MAX_DIVISIONS = 40;
export type Form3Settings = { defaultDivision: string; divisions: string[] };

export function parseForm3Settings(raw: unknown): Form3Settings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const defaultDivision = str(o.defaultDivision, 200) || DEFAULT_DIVISION;
  const list = Array.isArray(o.divisions) ? o.divisions : typeof o.divisions === "string" ? o.divisions.split(/\r?\n/) : [];
  const seen = new Set<string>();
  const divisions: string[] = [];
  for (const d of [defaultDivision, ...list.map((x) => str(x, 200))]) {
    if (!d || seen.has(d.toLowerCase())) continue;
    seen.add(d.toLowerCase());
    divisions.push(d);
    if (divisions.length >= FORM3_MAX_DIVISIONS) break;
  }
  return { defaultDivision, divisions };
}

export async function getForm3Settings(db: DB): Promise<Form3Settings> {
  return parseForm3Settings(await readJson(db, "form3"));
}

// ---------------------------------------------------------------- customer defaults
export type CustomerDefaults = { creditLimit: number };
export const CUSTOMER_DEFAULTS: CustomerDefaults = { creditLimit: 0 };

export function parseCustomerDefaults(raw: unknown): CustomerDefaults {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const n = Number(o.creditLimit);
  return { creditLimit: o.creditLimit != null && o.creditLimit !== "" && Number.isFinite(n) && n >= 0 ? n : CUSTOMER_DEFAULTS.creditLimit };
}

export async function getCustomerDefaults(db: DB): Promise<CustomerDefaults> {
  return parseCustomerDefaults(await readJson(db, "customerDefaults"));
}
