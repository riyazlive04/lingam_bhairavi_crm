import "server-only";
import { COMPANIES, type CompanyKey } from "@/lib/companies";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { settings } from "@/db/schema";
import { parseApprovalMode, type ApprovalMode } from "@/lib/pricing";

/**
 * settings key "company". `bank` is structured; `bankDetails` is the same info pre-formatted as text
 * (quotation/invoice printouts read `bankDetails`). Unknown keys already in the row are preserved on save.
 */
export type CompanyForm = {
  name: string;
  tagline: string;
  address: string;
  gstin: string;
  phone: string;
  /** second phone, printed beside the first on the quotation letterhead and invoice */
  phone2: string;
  email2: string;
  email: string;
  website: string;
  /** UPI ID for the "Scan to pay" QR on invoices and quotations (blank = no QR) */
  upiId: string;
  /** declaration printed on tax invoices */
  declaration: string;
  /** default terms printed on purchase orders and delivery challans */
  poTerms: string;
  dcTerms: string;
  bank: { accountName: string; bankName: string; accountNo: string; ifsc: string; branch: string };
  quoteTerms: string;
  /** v5: brand printed on offers (blank = "Chakraa Fire") and the central office contact printed on customer documents */
  brand: string;
  centralContact: string;
};

export type PricingForm = {
  defaultMarkupPct: number; minMarginPct: number; gstPct: number; quoteValidityDays: number; approvalMode: ApprovalMode; noApprovalBelow: number;
  /** quotation estimate (topic 11): our labour cost as % of erection charged, overheads as % of quoted value */
  labourCostPctOfErection: number; overheadPct: number;
};
export const PRICING_DEFAULTS: PricingForm = {
  defaultMarkupPct: 40, minMarginPct: 15, gstPct: 18, quoteValidityDays: 30, approvalMode: "below_margin", noApprovalBelow: 0, labourCostPctOfErection: 60, overheadPct: 3,
};

const s = (v: unknown) => (typeof v === "string" ? v : Array.isArray(v) ? v.map(String).join("\n") : "");
const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : d);

export async function readSetting(db: DB, key: string): Promise<Record<string, unknown>> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).limit(1);
  return row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? (row.value as Record<string, unknown>) : {};
}

export function toCompanyForm(o: Record<string, unknown>, company: CompanyKey = "lbe"): CompanyForm {
  const b = o.bank && typeof o.bank === "object" ? (o.bank as Record<string, unknown>) : {};
  return {
    name: s(o.name) || COMPANIES[company].name,
    tagline: s(o.tagline),
    address: s(o.address),
    gstin: s(o.gstin),
    phone: s(o.phone),
    phone2: s(o.phone2),
    email2: s(o.email2),
    email: s(o.email),
    website: s(o.website),
    upiId: s(o.upiId),
    declaration: s(o.declaration),
    poTerms: s(o.poTerms),
    dcTerms: s(o.dcTerms),
    bank: { accountName: s(b.accountName), bankName: s(b.bankName), accountNo: s(b.accountNo), ifsc: s(b.ifsc), branch: s(b.branch) },
    quoteTerms: s(o.quoteTerms ?? o.terms),
    brand: s(o.brand),
    centralContact: s(o.centralContact),
  };
}

export function toPricingForm(o: Record<string, unknown>): PricingForm {
  return {
    defaultMarkupPct: n(o.defaultMarkupPct, PRICING_DEFAULTS.defaultMarkupPct),
    minMarginPct: n(o.minMarginPct, PRICING_DEFAULTS.minMarginPct),
    gstPct: n(o.gstPct, PRICING_DEFAULTS.gstPct),
    quoteValidityDays: n(o.quoteValidityDays, PRICING_DEFAULTS.quoteValidityDays),
    approvalMode: parseApprovalMode(o.approvalMode),
    noApprovalBelow: n(o.noApprovalBelow, 0),
    labourCostPctOfErection: n(o.labourCostPctOfErection, PRICING_DEFAULTS.labourCostPctOfErection),
    overheadPct: n(o.overheadPct, PRICING_DEFAULTS.overheadPct),
  };
}

export function formatBankDetails(b: CompanyForm["bank"]) {
  return [
    b.accountName && `A/c name: ${b.accountName}`,
    b.bankName && `Bank: ${b.bankName}`,
    b.accountNo && `A/c no: ${b.accountNo}`,
    b.ifsc && `IFSC: ${b.ifsc}`,
    b.branch && `Branch: ${b.branch}`,
  ].filter(Boolean).join("\n");
}

/** Upserts one settings row (JSON value). Server code only; actions call it after requireWrite("settings"). */
export async function writeSetting(db: DB, key: string, value: Record<string, unknown>) {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}
