/**
 * Reading Tally vouchers for the one-way pull: one request builder and one tolerant parser shared by the sales,
 * purchase, note and payment modules. Maintainer: Sirah Digital.
 *
 * Tally sign convention in exports: a DEBIT ledger amount is negative, a CREDIT is positive (ISDEEMEDPOSITIVE=Yes
 * marks the debit side). So on a sales invoice the party line is negative (debit) and the sales and tax lines are
 * positive (credit); on a purchase bill it is the other way round.
 */
import { childText, childrenNamed, collectionEnvelope, findAll, fromTallyDate, parseTallyAmount, parseXml, tallyDate, xmlEscape, type XNode } from "../xml";

export type VoucherBill = { name: string; type: string; amount: number; creditDays: number | null };

export type VoucherLedgerLine = {
  ledger: string;
  /** Tally sign: debit negative, credit positive */
  amount: number;
  isParty: boolean;
  bills: VoucherBill[];
};

export type VoucherItemLine = {
  item: string;
  qty: number;
  uom: string;
  rate: number;
  /** absolute line value before tax */
  amount: number;
  /** sales / purchase ledger the line is booked to (accounting allocation), if present */
  ledger: string;
  hsn: string;
  gstRate: number | null;
};

export type TallyVoucher = {
  guid: string;
  /** changes on every edit in Tally; 0 when Tally did not send it */
  alterId: number;
  masterId: string;
  date: string | null;
  /** the voucher type name as configured in Tally, e.g. "Sales" or "GST Sales" */
  type: string;
  number: string;
  /** supplier's invoice number on purchases, customer PO / reference on sales */
  reference: string;
  referenceDate: string | null;
  party: string;
  partyGstin: string;
  /** state of the party / place of supply as Tally holds it */
  partyState: string;
  narration: string;
  cancelled: boolean;
  /** absolute voucher total (the party line) */
  total: number;
  ledgers: VoucherLedgerLine[];
  items: VoucherItemLine[];
};

const yes = (s: string) => /^yes$/i.test(s.trim());

/** "10 Nos" / " 2.5 Kg" -> 2.5 (absolute). */
export function parseQty(raw: string): { qty: number; uom: string } {
  const m = String(raw ?? "").trim().match(/^(-?[\d,]*\.?\d+)\s*(.*)$/);
  if (!m) return { qty: 0, uom: "" };
  return { qty: Math.abs(Number(m[1].replace(/,/g, "")) || 0), uom: m[2].replace(/^=.*$/, "").trim() };
}

/** "125.50/Nos" -> 125.5 */
export function parseRate(raw: string): number {
  const m = String(raw ?? "").trim().match(/^(-?[\d,]*\.?\d+)/);
  return m ? Math.abs(Number(m[1].replace(/,/g, "")) || 0) : 0;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * True for a GST / tax ledger name (Output CGST @9%, IGST Payable, Input Sgst@9%...). A sales, purchase or return
 * ledger named after its rate ("Igst Sales @18%", "Local Purchase GST 18%") is NOT a tax ledger unless it also says
 * output, input, payable, receivable or "tax on" ("Output CGST on Sales").
 */
export const isTaxLedger = (name: string) =>
  /\b[csiu]?gst\b|\btax\b|\bcess\b/i.test(name)
  && (!/\b(sales?|purchases?|returns?)\b/i.test(name) || /\b(output|input|payable|receivable)\b|\btax on\b/i.test(name));
/** True for a round-off ledger name. */
export const isRoundOffLedger = (name: string) => /round/i.test(name);

function ledgerLines(v: XNode): VoucherLedgerLine[] {
  return [...childrenNamed(v, "ALLLEDGERENTRIES.LIST"), ...childrenNamed(v, "LEDGERENTRIES.LIST")].map((e) => ({
    ledger: childText(e, "LEDGERNAME"),
    amount: parseTallyAmount(childText(e, "AMOUNT")),
    isParty: yes(childText(e, "ISPARTYLEDGER")),
    bills: childrenNamed(e, "BILLALLOCATIONS.LIST").map((b) => {
      const cp = childText(b, "BILLCREDITPERIOD").match(/(\d+)/);
      return { name: childText(b, "NAME"), type: childText(b, "BILLTYPE"), amount: Math.abs(parseTallyAmount(childText(b, "AMOUNT"))), creditDays: cp ? Number(cp[1]) : null };
    }).filter((b) => b.name || b.amount),
  })).filter((l) => l.ledger);
}

function itemLines(v: XNode): VoucherItemLine[] {
  return [...childrenNamed(v, "ALLINVENTORYENTRIES.LIST"), ...childrenNamed(v, "INVENTORYENTRIES.LIST")].map((e) => {
    const billed = childText(e, "BILLEDQTY") || childText(e, "ACTUALQTY");
    const { qty, uom } = parseQty(billed);
    const amount = Math.abs(parseTallyAmount(childText(e, "AMOUNT")));
    const rate = parseRate(childText(e, "RATE")) || (qty ? r2(amount / qty) : 0);
    const alloc = childrenNamed(e, "ACCOUNTINGALLOCATIONS.LIST")[0];
    const gst = childText(e, "GSTRATE") || childText(e, "IGSTRATE");
    return {
      item: childText(e, "STOCKITEMNAME"), qty, uom, rate, amount,
      ledger: alloc ? childText(alloc, "LEDGERNAME") : "",
      hsn: childText(e, "GSTHSNNAME") || childText(e, "HSNCODE"),
      gstRate: gst ? Math.abs(parseTallyAmount(gst)) : null,
    };
  }).filter((l) => l.item);
}

/**
 * Parses every VOUCHER in a collection export. Cancelled vouchers are KEPT (cancelled: true) so the CRM copy can be
 * cancelled too. The party is PARTYLEDGERNAME, else the ledger line flagged ISPARTYLEDGER.
 */
export function parseVouchers(xml: string | XNode): TallyVoucher[] {
  const root = typeof xml === "string" ? parseXml(xml) : xml;
  const out: TallyVoucher[] = [];
  for (const v of findAll(root, "VOUCHER")) {
    const ledgers = ledgerLines(v);
    let party = childText(v, "PARTYLEDGERNAME") || childText(v, "PARTYNAME");
    const partyLine = (party && ledgers.find((l) => l.ledger.toLowerCase() === party.toLowerCase())) || ledgers.find((l) => l.isParty);
    if (!party && partyLine) party = partyLine.ledger;
    const number = childText(v, "VOUCHERNUMBER");
    const date = fromTallyDate(childText(v, "DATE") || v.attrs.DATE);
    const guid = childText(v, "GUID") || v.attrs.REMOTEID || `${childText(v, "VOUCHERTYPENAME")}|${number}|${date ?? ""}|${party}`;
    const total = partyLine ? Math.abs(partyLine.amount) : Math.abs(parseTallyAmount(childText(v, "AMOUNT")));
    out.push({
      guid,
      alterId: Number(childText(v, "ALTERID")) || 0,
      masterId: childText(v, "MASTERID"),
      date,
      type: childText(v, "VOUCHERTYPENAME") || v.attrs.VCHTYPE || "",
      number,
      reference: childText(v, "REFERENCE"),
      referenceDate: fromTallyDate(childText(v, "REFERENCEDATE")),
      party,
      partyGstin: childText(v, "PARTYGSTIN") || childText(v, "GSTREGISTRATIONNUMBER"),
      partyState: childText(v, "STATENAME") || childText(v, "PLACEOFSUPPLY"),
      narration: childText(v, "NARRATION"),
      cancelled: yes(childText(v, "ISCANCELLED")) || yes(childText(v, "ISDELETED")),
      total: r2(total),
      ledgers,
      items: itemLines(v),
    });
  }
  return out;
}

/** Which base voucher type a collection reads (Tally functions that also match renamed types like "GST Sales"). */
export type VoucherFamily = "sales" | "purchase" | "credit_note" | "debit_note" | "receipt" | "payment";
const FAMILY_FN: Record<VoucherFamily, string> = {
  sales: "$$IsSales", purchase: "$$IsPurchase", credit_note: "$$IsCreditNote", debit_note: "$$IsDebitNote", receipt: "$$IsReceipt", payment: "$$IsPayment",
};

/** Fields every voucher pull asks for. */
export const VOUCHER_FETCH = [
  "GUID", "MASTERID", "ALTERID", "DATE", "VOUCHERTYPENAME", "VOUCHERNUMBER", "REFERENCE", "REFERENCEDATE", "PARTYLEDGERNAME",
  "PARTYGSTIN", "STATENAME", "PLACEOFSUPPLY", "NARRATION", "AMOUNT", "ISCANCELLED", "ALLLEDGERENTRIES.LIST", "ALLINVENTORYENTRIES.LIST",
].join(", ");

/**
 * Export request for one voucher family between two dates. Cancelled vouchers are included. With alterIdAbove > 0
 * only vouchers created or edited after that ALTERID are returned ("changes" scope).
 * `collectionId` must be unique per module (the simulator routes on it), e.g. "LBE Pull Sales".
 */
export function voucherExportRequest(o: { company: string; collectionId: string; family: VoucherFamily; fromIso: string; toIso: string; alterIdAbove?: number }): string {
  const filter = `LBEPull${o.family.replace(/_/g, "")}`;
  const cond = `${FAMILY_FN[o.family]}:$VoucherTypeName${o.alterIdAbove && o.alterIdAbove > 0 ? ` AND $AlterID > ${Math.floor(o.alterIdAbove)}` : ""}`;
  return collectionEnvelope(
    o.collectionId,
    { SVCURRENTCOMPANY: o.company, SVFROMDATE: tallyDate(o.fromIso), SVTODATE: tallyDate(o.toIso) },
    `<TYPE>Voucher</TYPE><FETCH>${VOUCHER_FETCH}</FETCH><FILTER>${filter}</FILTER>`,
    `<SYSTEM TYPE="Formulae" NAME="${xmlEscape(filter)}">${xmlEscape(cond)}</SYSTEM>`,
  );
}

/** The from-date for a voucher pull: the configured start date. */
export const pullFromDate = (startDate: string) => startDate;
