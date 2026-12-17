/**
 * v7 two companies: Linga Bhairavi Enterprise (LBE) and Chakraa Fire run as separate legal entities in one CRM.
 * Each document carries a `company` key; numbering, letterhead settings and the Tally company are per company.
 * Masters (customers, vendors, items, BOQ templates, users) are shared. Pure and edge-safe. Maintainer: Sirah Digital.
 */

export const COMPANY_KEYS = ["lbe", "chakraa"] as const;
export type CompanyKey = (typeof COMPANY_KEYS)[number];
export const DEFAULT_COMPANY: CompanyKey = "lbe";

export type CompanyInfo = {
  key: CompanyKey;
  /** full legal name used as the default letterhead name */
  name: string;
  /** short label for the top bar and filters */
  short: string;
  /** document number prefix, e.g. LBE/INV/2026-27/0001 or CF/INV/2026-27/0001 */
  prefix: string;
  /** default logo when the owner has not uploaded one in Settings > Documents */
  logo: string;
};

export const COMPANIES: Record<CompanyKey, CompanyInfo> = {
  lbe: { key: "lbe", name: "Linga Bhairavi Enterprise", short: "Linga Bhairavi", prefix: "LBE", logo: "/brand/lbe-mark.png" },
  chakraa: { key: "chakraa", name: "Chakraa Fire", short: "Chakraa Fire", prefix: "CF", logo: "/brand/chakraa-fire.png" },
};

/** Cookie holding the company picked at sign in (or with the switch in the top bar). Checked against the user on every read. */
export const COMPANY_COOKIE = "lbe_company";

export const isCompanyKey = (v: unknown): v is CompanyKey => typeof v === "string" && (COMPANY_KEYS as readonly string[]).includes(v);

/** Any stored or posted value to a company key; unknown values are Linga Bhairavi (where all older data lives). */
export const parseCompany = (v: unknown): CompanyKey => (isCompanyKey(v) ? v : DEFAULT_COMPANY);

export const companyName = (c: string | null | undefined) => COMPANIES[parseCompany(c)].name;
export const companyShort = (c: string | null | undefined) => COMPANIES[parseCompany(c)].short;

/**
 * Settings key for a per-company value. Linga Bhairavi keeps the original keys ("company", "documentBranding",
 * "tally.import"), so nothing stored before v7 moves; Chakraa Fire's live beside them as "chakraa:company" and so on.
 * (A colon, not a dot: "company.*" keys are read as flat letterhead fields by the agents.)
 */
export function companySettingKey(base: string, company: CompanyKey): string {
  return company === DEFAULT_COMPANY ? base : `${company}:${base}`;
}

/** users.companies to the list a person may use. Empty, missing or broken means both (the default); the owner (admin) always has both. */
export function allowedCompanies(raw: unknown, role?: string): CompanyKey[] {
  if (role === "admin" || !Array.isArray(raw)) return [...COMPANY_KEYS];
  const list = COMPANY_KEYS.filter((k) => raw.includes(k));
  return list.length ? list : [...COMPANY_KEYS];
}

/** The ticks from Settings > Users to what is stored: null when both are ticked (or none, which is not allowed). */
export function companiesToStore(picked: unknown[]): CompanyKey[] | null {
  const list = COMPANY_KEYS.filter((k) => picked.includes(k));
  return list.length === 0 || list.length === COMPANY_KEYS.length ? null : list;
}

/** The company to work in: the requested one when this person may use it, otherwise their first allowed company. */
export function pickCompany(requested: unknown, allowed: readonly CompanyKey[]): CompanyKey {
  if (isCompanyKey(requested) && allowed.includes(requested)) return requested;
  return allowed[0] ?? DEFAULT_COMPANY;
}

/** Document number prefix swap: "LBE/INV" stays for LBE, becomes "CF/INV" for Chakraa Fire. */
export function companyPrefix(lbePrefix: string, company: CompanyKey): string {
  if (company === DEFAULT_COMPANY) return lbePrefix;
  const p = COMPANIES[company].prefix;
  return lbePrefix.startsWith("LBE/") ? `${p}/${lbePrefix.slice(4)}` : `${p}-${lbePrefix}`;
}

/**
 * The company a new document goes into when it is made from another one (an order from a quote, an invoice from
 * an order): always the parent's company, so a chain never splits across the two books.
 */
export const inheritCompany = (parent: { company?: string | null } | null | undefined, fallback: CompanyKey): CompanyKey =>
  parent && isCompanyKey(parent.company) ? parent.company : fallback;
