/**
 * Data for customer documents (quotation / techno-commercial offer print and the technical BOQ).
 * Everything returned here is customer-safe by construction: lines are copied field by field
 * (CUSTOMER_LINE_FIELDS), totals carry no cost or margin, and the contact is the central office,
 * never the salesperson. Maintainer: Sirah Digital.
 */
import { parseCompany, type CompanyKey } from "@/lib/companies";
import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, quotationAmcOptions, quotationLines, quotationOptionLines, quotationRefillSchedule, quotations } from "@/db/schema";
import { computeQuoteTotals } from "@/lib/pricing";
import { getCompanySettings } from "@/lib/quotations";
import { cleanSections } from "@/lib/quote-options";
import { lineHsn } from "@/lib/hsn";
import {
  customerContactLine, getOfferTemplateOverrides, offerTemplate, parseOfferType, parseTechBoqStatus, refillTotals, resolveBrand,
  resolveOfferTerms, toCustomerLine, type CustomerLine, type OfferTemplate, type OfferType, type TechBoqStatus,
} from "@/lib/offer-templates";

export type CustomerTotals = { supply: number; erection: number; gross: number; discount: number; taxable: number; tax: number; grand: number; lineCount: number };

export type OfferDocument = {
  /** v7: the company the quotation belongs to (its letterhead, logo and signatory) */
  companyKey: CompanyKey;
  quote: {
    id: number; number: string; revision: number; status: string; quoteDate: string; validUntil: string | null;
    projectName: string | null; siteLocation: string | null; system: string | null; discountPct: number; gstPct: number;
    techBoqStatus: TechBoqStatus; techBoqNote: string | null; techBoqApprovedAt: Date | null; techBoqApprovedBy: number | null; issuedAt: Date | null;
    /** user id only (record scope check); the salesperson's contact details are never loaded */
    preparedBy: number | null;
    salespersonId: number | null;
    /** v6: print the whole quotation / these sections as one lump-sum amount */
    lumpSum: boolean;
    lumpSumSections: string[];
  };
  customer: { name: string; contactPerson: string | null; phone: string | null; address: string | null; city: string | null; state: string | null; gstin: string | null } | null;
  offerType: OfferType;
  brand: string;
  template: OfferTemplate;
  terms: string[];
  /** customer fields plus the linked item's HSN/SAC and its code (printed as "Part No.": the same code in the BOQ, the order and stock) */
  lines: (CustomerLine & { hsn: string | null; itemCode: string | null })[];
  totals: CustomerTotals;
  /** v6: alternative options (customer fields only), printed apart from the scope and never in the totals */
  options: CustomerOptionLine[];
  amcOptions: { id: number; termYears: number; annualFee: number; total: number; visitsPerYear: number; reports: boolean; qrRegister: boolean; staffDemo: boolean; prioritySupport: boolean; selected: boolean }[];
  refillRows: { id: number; extinguisherType: string; capacity: string | null; qty: number; refillRate: number; hptRate: number; frequencyMonths: number; nextDue: string | null; remarks: string | null }[];
  refillTotals: ReturnType<typeof refillTotals>;
  company: { name: string; tagline: string; address: string; gstin: string; phone: string; email: string; website: string; bankDetails: string };
  /** central office contact for verification and negotiation (settings company.centralContact) */
  contact: string;
};

export type CustomerOptionLine = {
  id: number; optionGroup: string; replacesSection: string | null; boqRef: string | null; description: string; qty: number; uom: string;
  supplyRate: number; erectionRate: number; remarks: string | null;
};

export async function loadOfferDocument(db: DB, id: number): Promise<OfferDocument | null> {
  const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
  if (!q) return null;
  const [[cust], rawLines, amc, refill, company, overrides, rawOptions] = await Promise.all([
    db.select().from(customers).where(eq(customers.id, q.customerId)),
    db.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(asc(quotationLines.sortOrder), asc(quotationLines.id)),
    db.select().from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, id)).orderBy(asc(quotationAmcOptions.sortOrder), asc(quotationAmcOptions.termYears), asc(quotationAmcOptions.id)),
    db.select().from(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, id)).orderBy(asc(quotationRefillSchedule.sortOrder), asc(quotationRefillSchedule.id)),
    getCompanySettings(db, parseCompany(q.company)),
    getOfferTemplateOverrides(db),
    db.select().from(quotationOptionLines).where(eq(quotationOptionLines.quotationId, id)).orderBy(asc(quotationOptionLines.sortOrder), asc(quotationOptionLines.id)),
  ]);
  const offerType = parseOfferType(q.offerType);
  const template = offerTemplate(offerType, overrides);
  const itemIds = [...new Set(rawLines.map((l) => l.itemId).filter((v): v is number => v != null))];
  const itemOf = new Map((itemIds.length ? await db.select({ id: items.id, hsn: items.hsn, code: items.code }).from(items).where(inArray(items.id, itemIds)) : []).map((r) => [r.id, r]));
  // v9: the line's HSN, else the item's; v10: the item code as the part number (owner, 31 Dec 2026)
  const lines = rawLines.filter((l) => l.qty > 0).map((l) => {
    const it = l.itemId != null ? itemOf.get(l.itemId) : undefined;
    return { ...toCustomerLine(l), hsn: lineHsn(l.hsn, it?.hsn) || null, itemCode: it?.code || null };
  });
  const t = computeQuoteTotals(lines, q.discountPct, q.gstPct);
  const refillRows = refill.map((r) => ({
    id: r.id, extinguisherType: r.extinguisherType, capacity: r.capacity, qty: r.qty, refillRate: r.refillRate, hptRate: r.hptRate,
    frequencyMonths: r.frequencyMonths, nextDue: r.nextDue, remarks: r.remarks,
  }));
  return {
    companyKey: parseCompany(q.company),
    quote: {
      id: q.id, number: q.number, revision: q.revision, status: q.status, quoteDate: q.quoteDate, validUntil: q.validUntil,
      projectName: q.projectName, siteLocation: q.siteLocation, system: q.system, discountPct: q.discountPct, gstPct: q.gstPct,
      techBoqStatus: parseTechBoqStatus(q.techBoqStatus), techBoqNote: q.techBoqNote, techBoqApprovedAt: q.techBoqApprovedAt, techBoqApprovedBy: q.techBoqApprovedBy, issuedAt: q.issuedAt, preparedBy: q.preparedBy, salespersonId: q.salespersonId,
      lumpSum: q.lumpSum, lumpSumSections: cleanSections(q.lumpSumSections),
    },
    customer: cust ? {
      name: cust.name, contactPerson: cust.contactPerson, phone: cust.phone, address: cust.address, city: cust.city, state: cust.state, gstin: cust.gstin,
    } : null,
    offerType,
    brand: resolveBrand(q.brand, company),
    template,
    terms: resolveOfferTerms({ offerType, quoteTerms: q.terms, companyTerms: company.quoteTerms, template }),
    lines,
    options: rawOptions.filter((o) => o.qty > 0).map((o) => ({
      id: o.id, optionGroup: o.optionGroup, replacesSection: o.replacesSection, boqRef: o.boqRef, description: o.description, qty: o.qty, uom: o.uom,
      supplyRate: o.supplyRate, erectionRate: o.erectionRate, remarks: o.remarks,
    })),
    totals: { supply: t.supply, erection: t.erection, gross: t.gross, discount: t.discount, taxable: t.taxable, tax: t.tax, grand: t.grand, lineCount: t.lineCount },
    amcOptions: amc.map((o) => ({
      id: o.id, termYears: o.termYears, annualFee: o.annualFee, total: o.total, visitsPerYear: o.visitsPerYear,
      reports: o.reports, qrRegister: o.qrRegister, staffDemo: o.staffDemo, prioritySupport: o.prioritySupport, selected: o.selected,
    })),
    refillRows,
    refillTotals: refillTotals(refillRows),
    company: {
      name: company.name, tagline: company.tagline, address: company.address, gstin: company.gstin, phone: company.phone,
      email: company.email, website: company.website, bankDetails: company.bankDetails,
    },
    contact: customerContactLine(company),
  };
}
