/**
 * Company details for the client-format prints (Tally-style tax invoice, purchase order, delivery challan,
 * quotation letterhead). Read from the document's own company profile (settings "company" or "chakraa:company"),
 * never hard-coded. Pure parsers plus one reader; safe to unit-test. Maintainer: Sirah Digital.
 */
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { settings } from "@/db/schema";
import { COMPANIES, companySettingKey, type CompanyKey } from "./companies";
import { GST_STATE_CODES } from "./tally/xml";

export type PrintBank = { accountName: string; bankName: string; accountNo: string; ifsc: string; branch: string };

export type PrintCompany = {
  key: CompanyKey;
  name: string;
  address: string;
  gstin: string;
  /** PAN, typed or derived from the GSTIN */
  pan: string;
  /** state name, from the GSTIN first, else the profile */
  state: string;
  /** two digit GST state code ("33"), blank when unknown */
  stateCode: string;
  phone: string;
  phone2: string;
  email: string;
  email2: string;
  website: string;
  bank: PrintBank;
  /** UPI ID (VPA) for the "Scan to pay" QR; blank = no QR */
  upiId: string;
  /** invoice declaration text */
  declaration: string;
  poTerms: string;
  dcTerms: string;
};

export const DEFAULT_DECLARATION = "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.";
export const DEFAULT_DC_TERMS = "This DC Raised as per Quotation";
export const DEFAULT_PO_PRINT_TERMS = "Thanks for doing business with us!";

const s = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : Array.isArray(v) ? v.map(String).join("\n").trim() : "");

/**
 * An address on as few printed lines as possible: the typed lines (or comma parts) joined with ", ", blanks and
 * exact repeats dropped, and the city added when the address does not already name it.
 */
export function compactAddress(address: string | null | undefined, city?: string | null): string {
  const parts: string[] = [];
  for (const raw of String(address ?? "").split(/\r?\n|,/)) {
    const p = raw.trim().replace(/\s+/g, " ");
    if (p && !parts.some((q) => q.toLowerCase() === p.toLowerCase())) parts.push(p);
  }
  const c = String(city ?? "").trim();
  if (c && !parts.join(" ").toLowerCase().includes(c.toLowerCase())) parts.push(c);
  return parts.join(", ");
}

/** PAN is characters 3 to 12 of a GSTIN. */
export function panFromGstin(gstin: string | null | undefined): string {
  const g = String(gstin ?? "").trim().toUpperCase();
  return /^\d{2}[A-Z]{5}\d{4}[A-Z]/.test(g) ? g.slice(2, 12) : "";
}

const normState = (v: string) => v.trim().toLowerCase().replace(/\s+and\s+/g, " & ").replace(/\s+/g, " ");

/** GST state code and name for a party: GSTIN first, else the typed state name. */
export function gstState(gstin: string | null | undefined, state?: string | null): { code: string; name: string } {
  const g = String(gstin ?? "").trim();
  if (/^\d{2}/.test(g) && GST_STATE_CODES[g.slice(0, 2)]) return { code: g.slice(0, 2), name: GST_STATE_CODES[g.slice(0, 2)] };
  const name = String(state ?? "").trim();
  if (!name) return { code: "", name: "" };
  const hit = Object.entries(GST_STATE_CODES).find(([, n]) => normState(n) === normState(name));
  return { code: hit?.[0] ?? "", name: hit?.[1] ?? name };
}

/** "33-Tamil Nadu" (or just the name when the code is unknown). */
export const stateLabel = (st: { code: string; name: string }) => (st.code && st.name ? `${st.code}-${st.name}` : st.name);

export function parsePrintCompany(raw: unknown, key: CompanyKey = "lbe"): PrintCompany {
  const v = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const b = v.bank && typeof v.bank === "object" && !Array.isArray(v.bank) ? (v.bank as Record<string, unknown>) : {};
  const gstin = s(v.gstin).toUpperCase();
  const st = gstState(gstin, s(v.state) || "Tamil Nadu");
  return {
    key,
    name: s(v.name) || COMPANIES[key].name,
    address: s(v.address) || [s(v.addressLine1), s(v.addressLine2), s(v.city)].filter(Boolean).join(", "),
    gstin,
    pan: s(v.pan).toUpperCase() || panFromGstin(gstin),
    state: st.name,
    stateCode: st.code,
    phone: s(v.phone),
    phone2: s(v.phone2),
    email: s(v.email),
    email2: s(v.email2),
    website: s(v.website),
    bank: {
      accountName: s(b.accountName) || s(v.bankAccountName),
      bankName: s(b.bankName ?? b.name) || s(v.bankName),
      accountNo: s(b.accountNo ?? b.account ?? b.accountNumber) || s(v.bankAccount ?? v.accountNo),
      ifsc: (s(b.ifsc) || s(v.ifsc)).toUpperCase(),
      branch: s(b.branch) || s(v.bankBranch),
    },
    upiId: s(v.upiId),
    declaration: s(v.declaration) || DEFAULT_DECLARATION,
    poTerms: s(v.poTerms),
    dcTerms: s(v.dcTerms) || DEFAULT_DC_TERMS,
  };
}

/** Reads the document company's profile ("company" for Linga Bhairavi, "chakraa:company" for Chakraa Fire). */
export async function getPrintCompany(db: DB, key: CompanyKey = "lbe"): Promise<PrintCompany> {
  try {
    const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, companySettingKey("company", key)));
    return parsePrintCompany(row?.value, key);
  } catch {
    return parsePrintCompany({}, key);
  }
}

/** Both phones as one line ("+91 98949 10094, +91 72006 61980"). */
export const phones = (c: Pick<PrintCompany, "phone" | "phone2">) => [c.phone, c.phone2].filter(Boolean).join(", ");
/** "a@x.com, b@y.com": the profile email and the second email, as printed on documents */
export const emails = (c: { email?: string | null; email2?: string | null }) => [c.email, c.email2].filter(Boolean).join(", ");

/** UPI deep link for a payment QR, or null when no UPI ID is set. */
export function upiPayUrl(upiId: string, payee: string, amount?: number): string | null {
  const pa = upiId.trim();
  if (!/^[\w.-]{2,256}@[A-Za-z0-9]{2,64}$/.test(pa)) return null;
  const parts = [`pa=${encodeURIComponent(pa)}`, `pn=${encodeURIComponent(payee)}`];
  if (amount != null && Number.isFinite(amount) && amount > 0) parts.push(`am=${(Math.round(amount * 100) / 100).toFixed(2)}`);
  parts.push("cu=INR");
  return `upi://pay?${parts.join("&")}`;
}

/** "Rupees X Only" from amountInWords to the Tally style "INR X Only". */
export const inrWords = (words: string) => words.replace(/^Rupees\s+/, "INR ");

/** "Rupees X Only" to "X Rupees only" (the purchase order and challan format). */
export const rupeesWordsAfter = (words: string) => {
  const m = /^Rupees\s+(.+?)(?:\s+and\s+(.+?)\s+Paise)?\s+Only$/.exec(words);
  if (!m) return words;
  return `${m[1]} Rupees${m[2] ? ` and ${m[2]} Paise` : ""} only`;
};

/** "3. Payment: 100% advance" to "100% advance" (the payment term shown under Quote details). */
export function paymentTerm(terms: string[]): string {
  for (const t of terms) {
    const m = /^\s*(?:\d+[.)]\s*)?payment(?:\s+terms?)?\s*[:-]\s*(.+)$/i.exec(t);
    if (m) return m[1].trim();
  }
  return "";
}
