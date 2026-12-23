/**
 * Tally XML: request builders and a small tolerant response parser.
 * Maintainer: Sirah Digital.
 *
 * Pure module (no database, no "server-only"), unit tested in tests/tally.test.ts.
 *
 * Tally Prime and Tally ERP 9 accept XML ENVELOPEs POSTed to their HTTP server (port 9000 by default):
 *   - Import Data + TALLYMESSAGE: create or alter masters (LEDGER, STOCKITEM) and vouchers (VOUCHER).
 *   - Export + Collection (with an inline TDL collection): read vouchers, ledgers and companies.
 *
 * Sign conventions used everywhere below (Tally XML convention):
 *   - A debit is a NEGATIVE amount with ISDEEMEDPOSITIVE = Yes.
 *   - A credit is a POSITIVE amount with ISDEEMEDPOSITIVE = No.
 *   - Every voucher's ledger (and inventory) amounts add up to exactly zero.
 * Dates are YYYYMMDD. Amounts are written with 2 decimals.
 *
 * Details that must be confirmed against the client's real Tally are listed in docs/TALLY_INTEGRATION.md.
 */

// ================================================================ basics

/** Escapes text for XML element content and attribute values (& < > " '), and drops characters XML 1.0 forbids. */
export function xmlEscape(value: unknown): string {
  const s = value == null ? "" : String(value);
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Round to paise, half away from zero (so -12.345 becomes -12.35), never -0. */
const r2 = (n: number) => {
  const v = Number(n) || 0;
  const x = (v < 0 ? -1 : 1) * (Math.round((Math.abs(v) + Number.EPSILON) * 100) / 100);
  return x === 0 ? 0 : x;
};

/** Amount as Tally expects it: 2 decimals, no thousands separator, never "-0.00". */
export function tallyAmount(n: number): string {
  const v = r2(Number(n) || 0);
  return (Object.is(v, -0) || v === 0 ? 0 : v).toFixed(2);
}

/** "2026-11-15" -> "20261115". Throws on anything that is not a real ISO date. */
export function tallyDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!m) throw new Error(`Invalid date "${iso}"`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) throw new Error(`Invalid date "${iso}"`);
  return `${m[1]}${m[2]}${m[3]}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Tally date ("20261115", "15-Nov-2026", "15-Nov-26", "2026-11-15") -> ISO, or null. */
export function fromTallyDate(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim();
  let y: number, m: number, d: number;
  let x = /^(\d{4})(\d{2})(\d{2})$/.exec(s) ?? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (x) { y = Number(x[1]); m = Number(x[2]); d = Number(x[3]); }
  else if ((x = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(s))) {
    d = Number(x[1]); m = MONTHS.indexOf(x[2].toLowerCase()) + 1; y = Number(x[3]);
    if (y < 100) y += 2000;
  } else return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Tolerant amount parser: "1,180.00", "-1180", "1180.00 Dr" (debit, negative), "(1,180.00)". NaN becomes 0. */
export function parseTallyAmount(raw: string | null | undefined): number {
  let s = String(raw ?? "").trim();
  if (!s) return 0;
  let sign = 1;
  if (/\bDr\.?$/i.test(s)) { sign = -1; s = s.replace(/\s*Dr\.?$/i, ""); }
  else if (/\bCr\.?$/i.test(s)) s = s.replace(/\s*Cr\.?$/i, "");
  if (/^\(.*\)$/.test(s)) { sign = -sign; s = s.slice(1, -1); }
  // Tally can prefix a currency symbol or write "1180.00/Nos" for rates.
  s = s.replace(/[,\s₹]|Rs\.?/gi, "").replace(/\/.*$/, "");
  const v = Number(s);
  return Number.isFinite(v) ? r2(sign * v) : 0;
}

// ================================================================ GST

/** GST state codes (first two digits of a GSTIN) to state / UT names as Tally spells them. */
export const GST_STATE_CODES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
  "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep",
  "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar Islands", "36": "Telangana",
  "37": "Andhra Pradesh", "38": "Ladakh",
};

const GSTIN_RE = /^(\d{2})[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Format check of a GSTIN (15 characters, known state code). Does not verify the check digit online. */
export function isValidGstin(gstin: string | null | undefined): boolean {
  const g = String(gstin ?? "").trim().toUpperCase();
  const m = GSTIN_RE.exec(g);
  return !!m && m[1] in GST_STATE_CODES;
}

export function stateFromGstin(gstin: string | null | undefined): string | null {
  const g = String(gstin ?? "").trim();
  return /^\d{2}/.test(g) ? GST_STATE_CODES[g.slice(0, 2)] ?? null : null;
}

const normState = (s: string | null | undefined) => String(s ?? "").trim().toLowerCase().replace(/\s+and\s+/g, " & ").replace(/\s+/g, " ");

/**
 * Place of supply for a party: the state in its GSTIN wins, then the state typed on the record,
 * then the company state (a party with no state is treated as local).
 */
export function placeOfSupply(party: { gstin?: string | null; state?: string | null }, companyState: string): string {
  return stateFromGstin(party.gstin) ?? (String(party.state ?? "").trim() || companyState);
}

/** True when the party is in another state than the company (IGST), false for CGST + SGST. */
export function isInterState(companyState: string, party: { gstin?: string | null; state?: string | null }): boolean {
  return normState(placeOfSupply(party, companyState)) !== normState(companyState);
}

/** Splits a tax amount: inter state is all IGST; intra state is CGST = half (rounded) and SGST = the rest, so they always add up. */
export function splitGst(taxAmount: number, interState: boolean): { cgst: number; sgst: number; igst: number } {
  const tax = r2(taxAmount);
  if (interState) return { cgst: 0, sgst: 0, igst: tax };
  const cgst = r2(tax / 2);
  return { cgst, sgst: r2(tax - cgst), igst: 0 };
}

// ================================================================ configuration shapes used by the builders

export type TallyLedgerNames = {
  sales: string; purchase: string;
  /** Optional separate ledgers for inter-state (IGST) sales and purchases, e.g. "Igst Sales @18%". Blank = use sales / purchase. */
  salesInterstate: string; purchaseInterstate: string;
  /** Optional ledger for bills of supply (sales without GST), e.g. "Exempt Sales". Blank = use the sales ledgers above. */
  salesNoGst: string;
  cgstOutput: string; sgstOutput: string; igstOutput: string;
  cgstInput: string; sgstInput: string; igstInput: string;
  roundOff: string; cash: string; bank: string;
};

export type TallyVoucherTypes = {
  sales: string; purchase: string; receipt: string; payment: string; creditNote: string; debitNote: string;
};

export const DEFAULT_LEDGERS: TallyLedgerNames = {
  sales: "Sales Account", purchase: "Purchase Account", salesInterstate: "", purchaseInterstate: "", salesNoGst: "",
  cgstOutput: "Output CGST", sgstOutput: "Output SGST", igstOutput: "Output IGST",
  cgstInput: "Input CGST", sgstInput: "Input SGST", igstInput: "Input IGST",
  roundOff: "Round Off", cash: "Cash", bank: "Bank Account",
};

export const DEFAULT_VOUCHER_TYPES: TallyVoucherTypes = {
  sales: "Sales", purchase: "Purchase", receipt: "Receipt", payment: "Payment", creditNote: "Credit Note", debitNote: "Debit Note",
};

export type InvoiceMode = "accounting" | "item";

export type BuildOptions = {
  companyState: string;
  ledgers: TallyLedgerNames;
  voucherTypes: TallyVoucherTypes;
  /** accounting = ledger entries only, items listed in the narration (default). item = inventory entries per stock item. */
  invoiceMode: InvoiceMode;
};

export type TallyAction = "Create" | "Alter";

// ================================================================ masters

export type PartyMaster = {
  kind: "customer" | "vendor";
  /** ledger name in Tally */
  name: string;
  /** name currently in Tally, when the CRM name changed since the last push (used to alter the right ledger) */
  previousName?: string | null;
  gstin?: string | null;
  state?: string | null;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  email?: string | null;
  contactPerson?: string | null;
  creditDays?: number | null;
};

export const PARTY_GROUP: Record<PartyMaster["kind"], string> = { customer: "Sundry Debtors", vendor: "Sundry Creditors" };

const tag = (name: string, value: unknown) => `<${name}>${xmlEscape(value)}</${name}>`;
const opt = (name: string, value: unknown) => (value == null || String(value).trim() === "" ? "" : tag(name, String(value).trim()));
const yesNo = (b: boolean) => (b ? "Yes" : "No");

/** LEDGER master for a customer (Sundry Debtors) or vendor (Sundry Creditors), bill-wise on, with GST details. */
export function ledgerMasterXml(p: PartyMaster, companyState: string, action: TallyAction = "Create"): string {
  const gstin = String(p.gstin ?? "").trim().toUpperCase();
  const registered = gstin !== "";
  const state = placeOfSupply({ gstin, state: p.state }, companyState);
  const addressLines = [p.address, p.city]
    .flatMap((a) => String(a ?? "").split(/\r?\n/))
    .map((a) => a.trim()).filter(Boolean).slice(0, 5);
  const target = action === "Alter" && p.previousName ? p.previousName : p.name;
  return [
    `<LEDGER NAME="${xmlEscape(target)}" ACTION="${action}">`,
    `<NAME.LIST TYPE="String">${tag("NAME", p.name)}</NAME.LIST>`,
    tag("PARENT", PARTY_GROUP[p.kind]),
    tag("ISBILLWISEON", "Yes"),
    tag("AFFECTSSTOCK", "No"),
    addressLines.length ? `<ADDRESS.LIST TYPE="String">${addressLines.map((a) => tag("ADDRESS", a)).join("")}</ADDRESS.LIST>` : "",
    tag("COUNTRYNAME", "India"),
    tag("LEDSTATENAME", state),
    tag("GSTREGISTRATIONTYPE", registered ? "Regular" : "Unregistered"),
    registered ? tag("PARTYGSTIN", gstin) : "",
    opt("LEDGERCONTACT", p.contactPerson),
    opt("LEDGERPHONE", p.phone),
    opt("EMAIL", p.email),
    p.creditDays ? tag("BILLCREDITPERIOD", `${p.creditDays} Days`) : "",
    // Tally Prime 3 and later keep GST registration and address as dated lists. Older releases ignore these.
    `<LEDGSTREGDETAILS.LIST>${tag("APPLICABLEFROM", "20170701")}${tag("GSTREGISTRATIONTYPE", registered ? "Regular" : "Unregistered")}${tag("STATE", state)}${registered ? tag("GSTIN", gstin) : ""}</LEDGSTREGDETAILS.LIST>`,
    `<LEDMAILINGDETAILS.LIST>${addressLines.length ? `<ADDRESS.LIST TYPE="String">${addressLines.map((a) => tag("ADDRESS", a)).join("")}</ADDRESS.LIST>` : ""}${tag("APPLICABLEFROM", "20170701")}${tag("MAILINGNAME", p.name)}${tag("STATE", state)}${tag("COUNTRY", "India")}</LEDMAILINGDETAILS.LIST>`,
    `</LEDGER>`,
  ].join("");
}

export type StockItemMaster = {
  name: string;
  previousName?: string | null;
  uom: string;
  hsn?: string | null;
  gstRate: number;
};

/** STOCKITEM master with base unit, HSN and GST rate (IGST = rate, CGST = SGST = half). The unit must already exist in Tally. */
export function stockItemXml(i: StockItemMaster, action: TallyAction = "Create"): string {
  const rate = Number(i.gstRate) || 0;
  const half = r2(rate / 2);
  const target = action === "Alter" && i.previousName ? i.previousName : i.name;
  const rateRow = (head: string, v: number) => `<RATEDETAILS.LIST>${tag("GSTRATEDUTYHEAD", head)}${tag("GSTRATEVALUATIONTYPE", "Based on Value")}${tag("GSTRATE", v)}</RATEDETAILS.LIST>`;
  return [
    `<STOCKITEM NAME="${xmlEscape(target)}" ACTION="${action}">`,
    `<NAME.LIST TYPE="String">${tag("NAME", i.name)}</NAME.LIST>`,
    tag("BASEUNITS", i.uom || "Nos"),
    tag("GSTAPPLICABLE", "Applicable"),
    `<GSTDETAILS.LIST>`,
    tag("APPLICABLEFROM", "20170701"),
    tag("CALCULATIONTYPE", "On Value"),
    opt("HSNCODE", i.hsn),
    tag("TAXABILITY", rate > 0 ? "Taxable" : "Exempt"),
    `<STATEWISEDETAILS.LIST>${tag("STATENAME", "Any")}${rateRow("Central Tax", half)}${rateRow("State Tax", half)}${rateRow("Integrated Tax", rate)}</STATEWISEDETAILS.LIST>`,
    `</GSTDETAILS.LIST>`,
    `</STOCKITEM>`,
  ].join("");
}

// ================================================================ vouchers

export type BillRef = { name: string; type: "New Ref" | "Agst Ref" | "Advance" | "On Account"; amount: number };

export type VoucherLedgerEntry = {
  ledger: string;
  /** Tally sign: debit negative, credit positive */
  amount: number;
  isParty?: boolean;
  bills?: BillRef[];
};

export type VoucherInventoryEntry = {
  item: string;
  qty: number;
  uom: string;
  rate: number;
  /** Tally sign, same side as the sales / purchase ledger it is allocated to */
  amount: number;
  ledger: string;
};

export type VoucherKind = "sales" | "purchase" | "credit_note" | "debit_note" | "receipt" | "payment";

export type VoucherModel = {
  kind: VoucherKind;
  /** stable id we give Tally so a re-push alters the same voucher */
  remoteId: string;
  typeName: string;
  date: string; // ISO
  number: string;
  party: string;
  partyGstin?: string | null;
  placeOfSupply?: string | null;
  /** supplier bill number (purchase) or original invoice number (notes) */
  reference?: string | null;
  narration: string;
  /** invoice view (sales, purchase, notes) or plain accounting voucher (receipt, payment) */
  isInvoice: boolean;
  ledgerEntries: VoucherLedgerEntry[];
  inventory: VoucherInventoryEntry[];
};

export type DocLine = {
  /** stock item name in Tally (item mode); null for free text lines, which go to the sales or purchase ledger */
  item?: string | null;
  description: string;
  qty: number;
  uom?: string | null;
  rate: number;
  amount: number;
  gstRate: number;
  /** v9: HSN/SAC saved on the line (sales lines); shown in the narration. Tally takes a stock item's HSN from the item master */
  hsn?: string | null;
};

export type TradeDoc = {
  kind: "sales" | "purchase" | "credit_note" | "debit_note";
  remoteId: string;
  number: string;
  date: string;
  partyLedger: string;
  partyGstin?: string | null;
  partyState?: string | null;
  /** purchase: the supplier's bill number; notes: the original invoice number when known */
  reference?: string | null;
  subtotal: number;
  taxAmount: number;
  total: number;
  lines: DocLine[];
  notes?: string | null;
  /** v6: a bill of supply (sales without GST), or a credit note against one: posts to the "sales without GST" ledger when set */
  noGst?: boolean;
};

export type CashDoc = {
  kind: "receipt" | "payment";
  remoteId: string;
  number: string;
  date: string;
  partyLedger: string;
  amount: number;
  /** cash | bank | upi | cheque */
  mode: string;
  reference?: string | null;
  /** bill-wise allocation(s) on the party; amounts are positive here, signs are applied by the builder */
  bills: { name: string; type: BillRef["type"]; amount: number }[];
  narration?: string | null;
};

/** Party side is a debit for sales and debit notes, a credit for purchases and credit notes. */
const PARTY_DEBIT: Record<TradeDoc["kind"], boolean> = { sales: true, debit_note: true, purchase: false, credit_note: false };
const OUTPUT_SIDE: Record<TradeDoc["kind"], boolean> = { sales: true, credit_note: true, purchase: false, debit_note: false };

const fmtQty = (n: number) => String(r2(n));

/** Narration that lists the items, for accounting invoice mode (Tally narrations are kept short). */
export function itemsNarration(lines: DocLine[], max = 900): string {
  const parts = lines.filter((l) => Number(l.qty) !== 0).map((l) =>
    `${fmtQty(l.qty)} ${l.uom || "Nos"} ${l.description.replace(/\s+/g, " ").trim()}${l.hsn ? ` (HSN ${l.hsn})` : ""} @ ${tallyAmount(l.rate)} = ${tallyAmount(l.amount)}`);
  let out = parts.length ? `Items: ${parts.join("; ")}` : "";
  if (out.length > max) out = `${out.slice(0, max - 3).trimEnd()}...`;
  return out;
}

/**
 * Sales, purchase, credit note and debit note vouchers.
 * Party = ∓ total; sales/purchase ledger (or inventory) = ± taxable value; GST ledgers = ± tax split by place of supply;
 * round off = ± (total − taxable − tax). The result always sums to zero.
 */
export function buildTradeVoucher(doc: TradeDoc, o: BuildOptions): VoucherModel {
  const partyDebit = PARTY_DEBIT[doc.kind];
  const output = OUTPUT_SIDE[doc.kind];
  const counter = (x: number) => r2(partyDebit ? x : -x);
  const L = o.ledgers;
  const inter = isInterState(o.companyState, { gstin: doc.partyGstin, state: doc.partyState });
  // Inter-state documents go to the IGST sales/purchase ledger when the company keeps one (e.g. "Igst Sales @18%").
  const mainLedger = output
    ? (doc.noGst && L.salesNoGst ? L.salesNoGst : inter && L.salesInterstate ? L.salesInterstate : L.sales)
    : (inter && L.purchaseInterstate ? L.purchaseInterstate : L.purchase);
  const total = r2(doc.total);
  const tax = r2(doc.taxAmount);
  const lines = doc.lines.filter((l) => Number(l.qty) !== 0 || Number(l.amount) !== 0);

  const inventory: VoucherInventoryEntry[] = [];
  let taxable = r2(doc.subtotal);
  let freeText = 0;
  if (o.invoiceMode === "item") {
    taxable = 0;
    for (const l of lines) {
      if (l.item) {
        inventory.push({ item: l.item, qty: r2(l.qty), uom: l.uom || "Nos", rate: r2(l.rate), amount: counter(l.amount), ledger: mainLedger });
        taxable = r2(taxable + r2(l.amount));
      } else freeText = r2(freeText + r2(l.amount));
    }
  }
  const { cgst, sgst, igst } = splitGst(tax, inter);
  const roundOff = r2(total - (o.invoiceMode === "item" ? taxable + freeText : taxable) - tax);

  const billName = doc.kind === "purchase" ? (doc.reference || doc.number) : doc.number;
  const partyAmount = r2(partyDebit ? -total : total);
  const billType: BillRef["type"] = (doc.kind === "credit_note" || doc.kind === "debit_note") && doc.reference ? "Agst Ref" : "New Ref";
  const entries: VoucherLedgerEntry[] = [
    {
      ledger: doc.partyLedger, amount: partyAmount, isParty: true,
      bills: [{ name: billType === "Agst Ref" ? String(doc.reference) : billName, type: billType, amount: partyAmount }],
    },
  ];
  if (o.invoiceMode === "accounting") entries.push({ ledger: mainLedger, amount: counter(taxable) });
  else if (freeText !== 0) entries.push({ ledger: mainLedger, amount: counter(freeText) });
  if (output) {
    entries.push({ ledger: L.cgstOutput, amount: counter(cgst) }, { ledger: L.sgstOutput, amount: counter(sgst) }, { ledger: L.igstOutput, amount: counter(igst) });
  } else {
    entries.push({ ledger: L.cgstInput, amount: counter(cgst) }, { ledger: L.sgstInput, amount: counter(sgst) }, { ledger: L.igstInput, amount: counter(igst) });
  }
  entries.push({ ledger: L.roundOff, amount: counter(roundOff) });

  const typeName = { sales: o.voucherTypes.sales, purchase: o.voucherTypes.purchase, credit_note: o.voucherTypes.creditNote, debit_note: o.voucherTypes.debitNote }[doc.kind];
  const head = {
    sales: `${doc.noGst ? "Bill of supply" : "Sales invoice"} ${doc.number}`,
    purchase: `Supplier bill ${doc.reference || doc.number}`,
    credit_note: `Credit note ${doc.number}${doc.reference ? ` against ${doc.reference}` : ""}`,
    debit_note: `Debit note ${doc.number}${doc.reference ? ` against ${doc.reference}` : ""}`,
  }[doc.kind];
  const narration = [head, o.invoiceMode === "accounting" ? itemsNarration(lines) : "", String(doc.notes ?? "").trim()]
    .filter(Boolean).join(". ").slice(0, 1000);

  return {
    kind: doc.kind, remoteId: doc.remoteId, typeName, date: doc.date, number: doc.number, party: doc.partyLedger,
    partyGstin: doc.partyGstin ? String(doc.partyGstin).trim().toUpperCase() : null,
    placeOfSupply: placeOfSupply({ gstin: doc.partyGstin, state: doc.partyState }, o.companyState),
    reference: doc.reference ?? null, narration, isInvoice: true,
    ledgerEntries: entries.filter((e) => e.isParty || e.amount !== 0),
    inventory,
  };
}

/** Receipt (money in: party credit, cash or bank debit) and Payment (money out: party debit, cash or bank credit). */
export function buildCashVoucher(doc: CashDoc, o: BuildOptions): VoucherModel {
  const amount = r2(doc.amount);
  const partyAmount = doc.kind === "receipt" ? amount : -amount;
  const cashLedger = doc.mode === "cash" ? o.ledgers.cash : o.ledgers.bank;
  const sign = Math.sign(partyAmount) || 1;
  let bills: BillRef[] = doc.bills.filter((b) => r2(b.amount) > 0).map((b) => ({ name: b.name, type: b.type, amount: r2(sign * Math.abs(b.amount)) }));
  // bill-wise lines must add up to the party amount; anything left over goes On Account
  const billed = r2(bills.reduce((s, b) => s + b.amount, 0));
  const rest = r2(partyAmount - billed);
  if (Math.abs(rest) >= 0.005) bills = [...bills, { name: doc.number, type: "On Account", amount: rest }];
  const what = doc.kind === "receipt" ? "Receipt" : "Payment";
  const narration = [
    `${what} ${doc.number}`,
    doc.bills.length ? `against ${doc.bills.map((b) => b.name).join(", ")}` : "",
    doc.mode ? `by ${doc.mode}` : "",
    doc.reference ? `ref ${doc.reference}` : "",
  ].filter(Boolean).join(" ") + (doc.narration ? `. ${doc.narration}` : "");
  return {
    kind: doc.kind, remoteId: doc.remoteId, typeName: doc.kind === "receipt" ? o.voucherTypes.receipt : o.voucherTypes.payment,
    date: doc.date, number: doc.number, party: doc.partyLedger, reference: doc.reference ?? null,
    narration: narration.slice(0, 1000), isInvoice: false,
    ledgerEntries: [
      { ledger: doc.partyLedger, amount: partyAmount, isParty: true, bills },
      { ledger: cashLedger, amount: -partyAmount },
    ],
    inventory: [],
  };
}

/** Sum of all signed amounts (ledger entries + inventory entries). Zero means the voucher balances. */
export function voucherBalance(v: Pick<VoucherModel, "ledgerEntries" | "inventory">): number {
  return r2(v.ledgerEntries.reduce((s, e) => s + e.amount, 0) + v.inventory.reduce((s, i) => s + i.amount, 0));
}

const deemed = (amount: number) => yesNo(amount < 0);

function billsXml(bills: BillRef[] | undefined): string {
  return (bills ?? []).map((b) => `<BILLALLOCATIONS.LIST>${tag("NAME", b.name)}${tag("BILLTYPE", b.type)}${tag("AMOUNT", tallyAmount(b.amount))}</BILLALLOCATIONS.LIST>`).join("");
}

/** VOUCHER element. `action` Alter re-imports over the voucher with the same REMOTEID / voucher number. */
export function voucherXml(v: VoucherModel, action: TallyAction = "Create"): string {
  const listTag = v.isInvoice ? "LEDGERENTRIES.LIST" : "ALLLEDGERENTRIES.LIST";
  const view = v.isInvoice ? "Invoice Voucher View" : "Accounting Voucher View";
  const date = tallyDate(v.date);
  const alterAttrs = action === "Alter" ? ` DATE="${date}" TAGNAME="Voucher Number" TAGVALUE="${xmlEscape(v.number)}"` : "";
  const ledgers = v.ledgerEntries.map((e) => [
    `<${listTag}>`,
    tag("LEDGERNAME", e.ledger),
    tag("ISDEEMEDPOSITIVE", deemed(e.amount)),
    tag("ISPARTYLEDGER", yesNo(!!e.isParty)),
    tag("AMOUNT", tallyAmount(e.amount)),
    billsXml(e.bills),
    `</${listTag}>`,
  ].join("")).join("");
  const inv = v.inventory.map((i) => [
    `<ALLINVENTORYENTRIES.LIST>`,
    tag("STOCKITEMNAME", i.item),
    tag("ISDEEMEDPOSITIVE", deemed(i.amount)),
    tag("RATE", `${tallyAmount(i.rate)}/${i.uom}`),
    tag("AMOUNT", tallyAmount(i.amount)),
    tag("ACTUALQTY", ` ${fmtQty(i.qty)} ${i.uom}`),
    tag("BILLEDQTY", ` ${fmtQty(i.qty)} ${i.uom}`),
    `<ACCOUNTINGALLOCATIONS.LIST>${tag("LEDGERNAME", i.ledger)}${tag("ISDEEMEDPOSITIVE", deemed(i.amount))}${tag("AMOUNT", tallyAmount(i.amount))}</ACCOUNTINGALLOCATIONS.LIST>`,
    `</ALLINVENTORYENTRIES.LIST>`,
  ].join("")).join("");
  return [
    `<VOUCHER REMOTEID="${xmlEscape(v.remoteId)}" VCHTYPE="${xmlEscape(v.typeName)}" ACTION="${action}" OBJVIEW="${view}"${alterAttrs}>`,
    tag("DATE", date),
    tag("EFFECTIVEDATE", date),
    tag("VOUCHERTYPENAME", v.typeName),
    tag("VOUCHERNUMBER", v.number),
    opt("REFERENCE", v.reference),
    tag("PARTYLEDGERNAME", v.party),
    v.isInvoice ? tag("PARTYNAME", v.party) : "",
    v.isInvoice ? tag("BASICBUYERNAME", v.party) : "",
    opt("PARTYGSTIN", v.partyGstin),
    opt("PLACEOFSUPPLY", v.placeOfSupply),
    opt("STATENAME", v.placeOfSupply),
    v.isInvoice ? tag("COUNTRYOFRESIDENCE", "India") : "",
    tag("NARRATION", v.narration),
    tag("PERSISTEDVIEW", view),
    tag("ISINVOICE", yesNo(v.isInvoice)),
    inv,
    ledgers,
    `</VOUCHER>`,
  ].join("");
}

// ================================================================ envelopes

/** Import Data envelope. `report` is "All Masters" for LEDGER / STOCKITEM and "Vouchers" for VOUCHER. */
export function importEnvelope(report: "All Masters" | "Vouchers", company: string, body: string): string {
  return [
    `<ENVELOPE>`,
    `<HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>`,
    `<BODY><IMPORTDATA>`,
    `<REQUESTDESC>${tag("REPORTNAME", report)}<STATICVARIABLES>${company ? tag("SVCURRENTCOMPANY", company) : ""}</STATICVARIABLES></REQUESTDESC>`,
    `<REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF">${body}</TALLYMESSAGE></REQUESTDATA>`,
    `</IMPORTDATA></BODY>`,
    `</ENVELOPE>`,
  ].join("");
}

function collectionEnvelope(id: string, staticVars: Record<string, string>, collectionBody: string, extraTdl = ""): string {
  return [
    `<ENVELOPE>`,
    `<HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>${xmlEscape(id)}</ID></HEADER>`,
    `<BODY><DESC><STATICVARIABLES>`,
    `<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>`,
    Object.entries(staticVars).filter(([, v]) => v).map(([k, v]) => tag(k, v)).join(""),
    `</STATICVARIABLES>`,
    `<TDL><TDLMESSAGE>`,
    `<COLLECTION NAME="${xmlEscape(id)}" ISMODIFY="No">${collectionBody}</COLLECTION>`,
    extraTdl,
    `</TDLMESSAGE></TDL>`,
    `</DESC></BODY>`,
    `</ENVELOPE>`,
  ].join("");
}

/** Lists the companies open in Tally. Used by "Test connection". */
export function companyListRequest(): string {
  return collectionEnvelope("LBE Company List", {}, `<TYPE>Company</TYPE><FETCH>NAME, STARTINGFROM, BOOKSFROM</FETCH>`);
}

/**
 * A filter formula that keeps vouchers dated fromIso..toIso (inclusive). Tally does not always narrow a Voucher
 * collection by SVFROMDATE/SVTODATE (it sent every voucher for a one-day request, so each request timed out), and in
 * Educational mode it cannot even parse most date literals. Comparing the date as a yyyymmdd number works everywhere.
 */
export function dateRangeFormula(fromIso: string, toIso: string): string {
  const n = (iso: string) => Number(iso.slice(0, 10).replace(/-/g, ""));
  const k = "(($$YearOfDate:$Date * 10000) + ($$MonthOfDate:$Date * 100) + $$DayOfDate:$Date)";
  return `${k} >= ${n(fromIso)} AND ${k} <= ${n(toIso)}`;
}

/** Receipt vouchers between two ISO dates (inclusive), with ledger entries and bill-wise details. */
export function receiptsExportRequest(company: string, fromIso: string, toIso: string): string {
  return collectionEnvelope(
    "LBE Receipts",
    { SVCURRENTCOMPANY: company, SVFROMDATE: tallyDate(fromIso), SVTODATE: tallyDate(toIso) },
    `<TYPE>Voucher</TYPE><FETCH>GUID, MASTERID, DATE, VOUCHERTYPENAME, VOUCHERNUMBER, REFERENCE, PARTYLEDGERNAME, NARRATION, AMOUNT, ISCANCELLED, ALLLEDGERENTRIES.LIST</FETCH><FILTER>LBEIsReceipt</FILTER>`,
    `<SYSTEM TYPE="Formulae" NAME="LBEIsReceipt">$$IsReceipt:$VoucherTypeName AND NOT $IsCancelled AND ${xmlEscape(dateRangeFormula(fromIso, toIso))}</SYSTEM>`,
  );
}

/** Closing balances of every ledger under a group (default Sundry Debtors). */
export function ledgerBalancesExportRequest(company: string, group = "Sundry Debtors", asOfIso?: string): string {
  return collectionEnvelope(
    "LBE Ledger Balances",
    { SVCURRENTCOMPANY: company, SVTODATE: asOfIso ? tallyDate(asOfIso) : "" },
    `<TYPE>Ledger</TYPE><CHILDOF>${xmlEscape(group)}</CHILDOF><BELONGSTO>Yes</BELONGSTO><FETCH>NAME, PARENT, PARTYGSTIN, CLOSINGBALANCE</FETCH>`,
  );
}

// ---------------------------------------------------------------- v6: Tally to CRM import (read only)

/** Every account group with its parent, to tell debtors, creditors, taxes, cash and bank apart. */
export function groupsExportRequest(company: string): string {
  return collectionEnvelope("LBE Import Groups", { SVCURRENTCOMPANY: company }, `<TYPE>Group</TYPE><FETCH>NAME, PARENT</FETCH>`);
}

/** Every ledger with its contact, GST and opening balance details. */
export function ledgersExportRequest(company: string): string {
  return collectionEnvelope(
    "LBE Import Ledgers",
    { SVCURRENTCOMPANY: company },
    `<TYPE>Ledger</TYPE><FETCH>NAME, PARENT, GUID, ALTERID, PARTYGSTIN, LEDGSTREGDETAILS.LIST, LEDMAILINGDETAILS.LIST, ADDRESS.LIST, LEDSTATENAME, PINCODE, LEDGERPHONE, LEDGERMOBILE, EMAIL, LEDGERCONTACT, BILLCREDITPERIOD, OPENINGBALANCE</FETCH>`,
  );
}

/** Every stock item with unit, HSN and GST rate. */
export function stockItemsExportRequest(company: string): string {
  return collectionEnvelope(
    "LBE Import Stock Items",
    { SVCURRENTCOMPANY: company },
    `<TYPE>StockItem</TYPE><FETCH>NAME, PARENT, GUID, ALTERID, BASEUNITS, PARTNO, DESCRIPTION, GSTDETAILS.LIST, CLOSINGBALANCE, CLOSINGRATE</FETCH>`,
  );
}

/** Voucher types with their parent, so custom types ("GST Sales") map to Sales, Purchase and so on. */
export function voucherTypesExportRequest(company: string): string {
  return collectionEnvelope("LBE Import Voucher Types", { SVCURRENTCOMPANY: company }, `<TYPE>VoucherType</TYPE><FETCH>NAME, PARENT</FETCH>`);
}

/** All accounting vouchers between two ISO dates (inclusive), cancelled ones too (so a cancellation can be copied). */
export function vouchersExportRequest(company: string, fromIso: string, toIso: string): string {
  return collectionEnvelope(
    "LBE Import Vouchers",
    { SVCURRENTCOMPANY: company, SVFROMDATE: tallyDate(fromIso), SVTODATE: tallyDate(toIso) },
    `<TYPE>Voucher</TYPE><FETCH>GUID, ALTERID, REMOTEID, DATE, VOUCHERTYPENAME, VOUCHERNUMBER, REFERENCE, PARTYLEDGERNAME, NARRATION, ISCANCELLED, ISOPTIONAL, ALLLEDGERENTRIES.LIST, LEDGERENTRIES.LIST, ALLINVENTORYENTRIES.LIST, INVENTORYENTRIES.LIST</FETCH><FILTER>LBENotOptional</FILTER>`,
    `<SYSTEM TYPE="Formulae" NAME="LBENotOptional">NOT $IsOptional AND ${xmlEscape(dateRangeFormula(fromIso, toIso))}</SYSTEM>`,
  );
}

// ================================================================ tolerant parser

export type XNode = { name: string; attrs: Record<string, string>; children: XNode[]; text: string };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Decodes the 5 named entities and numeric references. Control characters (Tally uses &#4;) are dropped. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, e: string) => {
    if (e[0] !== "#") return ENTITIES[e];
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    if (!Number.isFinite(code) || code > 0x10ffff || (code < 32 && code !== 9 && code !== 10 && code !== 13)) return "";
    return String.fromCodePoint(code);
  });
}

const ATTR_RE = /([^\s=/>]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

/**
 * Small tolerant XML parser. Element and attribute names are upper-cased. Unknown closing tags are ignored,
 * unclosed elements are closed at the end, comments / processing instructions / DOCTYPE are skipped, CDATA is kept as text.
 * Never throws.
 */
export function parseXml(input: string): XNode {
  const root: XNode = { name: "#document", attrs: {}, children: [], text: "" };
  const stack: XNode[] = [root];
  const s = String(input ?? "").replace(/^﻿/, "");
  const n = s.length;
  let i = 0;
  const top = () => stack[stack.length - 1];
  while (i < n) {
    const lt = s.indexOf("<", i);
    if (lt < 0) { top().text += decodeEntities(s.slice(i)); break; }
    if (lt > i) top().text += decodeEntities(s.slice(i, lt));
    if (s.startsWith("<!--", lt)) { const e = s.indexOf("-->", lt + 4); i = e < 0 ? n : e + 3; continue; }
    if (s.startsWith("<![CDATA[", lt)) { const e = s.indexOf("]]>", lt + 9); top().text += s.slice(lt + 9, e < 0 ? n : e); i = e < 0 ? n : e + 3; continue; }
    if (s.startsWith("<?", lt)) { const e = s.indexOf("?>", lt + 2); i = e < 0 ? n : e + 2; continue; }
    if (s.startsWith("<!", lt)) { const e = s.indexOf(">", lt + 2); i = e < 0 ? n : e + 1; continue; }
    // find the end of the tag, skipping quoted attribute values
    let j = lt + 1, quote = "";
    while (j < n) {
      const c = s[j];
      if (quote) { if (c === quote) quote = ""; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === ">") break;
      j++;
    }
    const inner = s.slice(lt + 1, j);
    i = j + 1;
    if (inner.startsWith("/")) {
      const name = inner.slice(1).trim().toUpperCase();
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) { stack.length = k; break; }
      }
      continue;
    }
    const selfClosing = inner.endsWith("/");
    const body = selfClosing ? inner.slice(0, -1) : inner;
    const nameMatch = /^\s*([^\s/>]+)/.exec(body);
    if (!nameMatch) continue;
    const node: XNode = { name: nameMatch[1].toUpperCase(), attrs: {}, children: [], text: "" };
    const rest = body.slice(nameMatch[0].length);
    for (const m of rest.matchAll(ATTR_RE)) node.attrs[m[1].toUpperCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
    top().children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root;
}

/** All descendants named `name` (depth first, document order). */
export function findAll(node: XNode, name: string): XNode[] {
  const want = name.toUpperCase();
  const out: XNode[] = [];
  const walk = (x: XNode) => { for (const c of x.children) { if (c.name === want) out.push(c); walk(c); } };
  walk(node);
  return out;
}
export function findFirst(node: XNode, name: string): XNode | undefined {
  return findAll(node, name)[0];
}
/** Direct children named `name`. */
export function childrenNamed(node: XNode, name: string): XNode[] {
  const want = name.toUpperCase();
  return node.children.filter((c) => c.name === want);
}
/** Trimmed text of the first direct child named `name`, or "". */
export function childText(node: XNode, name: string): string {
  return childrenNamed(node, name)[0]?.text.trim() ?? "";
}

// ================================================================ responses

export type ImportResult = {
  created: number; altered: number; deleted: number; combined: number; ignored: number;
  errors: number; cancelled: number; exceptions: number;
  lastVchId: string | null;
  /** LINEERROR texts and any plain-text error from Tally */
  messages: string[];
  ok: boolean;
};

const countOf = (root: XNode, name: string) => findAll(root, name).reduce((s, x) => s + (Number(x.text.trim()) || 0), 0);

/** Reads Tally's import response (RESPONSE or IMPORTRESULT, Tally Prime or ERP 9). */
export function parseImportResponse(xml: string): ImportResult {
  const root = parseXml(xml);
  const res: ImportResult = {
    created: countOf(root, "CREATED"), altered: countOf(root, "ALTERED"), deleted: countOf(root, "DELETED"),
    combined: countOf(root, "COMBINED"), ignored: countOf(root, "IGNORED"), errors: countOf(root, "ERRORS"),
    cancelled: countOf(root, "CANCELLED"), exceptions: countOf(root, "EXCEPTIONS"),
    lastVchId: findFirst(root, "LASTVCHID")?.text.trim() || null,
    messages: findAll(root, "LINEERROR").map((x) => x.text.trim()).filter(Boolean),
    ok: false,
  };
  const hasCounts = ["CREATED", "ALTERED", "ERRORS", "COMBINED", "IGNORED"].some((t) => findFirst(root, t));
  if (!hasCounts) {
    const plain = (findFirst(root, "RESPONSE")?.text ?? root.text).trim();
    if (plain && !res.messages.includes(plain)) res.messages.push(plain.slice(0, 300));
    if (!res.messages.length) res.messages.push(xml.trim() ? "Tally sent a reply we could not read" : "Tally sent an empty reply");
  }
  const status = findFirst(root, "STATUS")?.text.trim();
  if (status === "0" && !res.messages.length) res.messages.push("Tally refused the request");
  if (res.exceptions > 0 && !res.messages.length) res.messages.push("Tally reported an exception. Check that every ledger, voucher type and stock item named here exists in Tally");
  res.ok = hasCounts && res.errors === 0 && res.exceptions === 0 && res.messages.length === 0 && status !== "0";
  return res;
}

export type TallyBill = { name: string; type: string; amount: number };
export type TallyReceipt = {
  guid: string;
  number: string;
  date: string | null;
  party: string;
  /** money received, positive */
  amount: number;
  narration: string;
  reference: string;
  /** bill-wise lines on the party, amounts positive */
  bills: TallyBill[];
};

const ledgerEntryLists = (v: XNode) => [...childrenNamed(v, "ALLLEDGERENTRIES.LIST"), ...childrenNamed(v, "LEDGERENTRIES.LIST")];

/** Receipt vouchers from a collection export. Cancelled vouchers are dropped. */
export function parseReceipts(xml: string): TallyReceipt[] {
  const root = parseXml(xml);
  const out: TallyReceipt[] = [];
  for (const v of findAll(root, "VOUCHER")) {
    if (/^yes$/i.test(childText(v, "ISCANCELLED"))) continue;
    out.push(receiptFromNode(v));
  }
  return out;
}

/** One receipt (or payment) voucher node read as money moving against a party. */
export function receiptFromNode(v: XNode): TallyReceipt {
  {
    const entries = ledgerEntryLists(v).map((e) => ({
      ledger: childText(e, "LEDGERNAME"),
      amount: parseTallyAmount(childText(e, "AMOUNT")),
      isParty: /^yes$/i.test(childText(e, "ISPARTYLEDGER")),
      bills: childrenNamed(e, "BILLALLOCATIONS.LIST").map((b) => ({
        name: childText(b, "NAME"), type: childText(b, "BILLTYPE"), amount: Math.abs(parseTallyAmount(childText(b, "AMOUNT"))),
      })).filter((b) => b.name || b.amount),
    }));
    let party = childText(v, "PARTYLEDGERNAME");
    let partyEntry = party ? entries.find((e) => e.ledger.toLowerCase() === party.toLowerCase()) : undefined;
    partyEntry ??= entries.find((e) => e.isParty) ?? entries.find((e) => e.amount > 0);
    if (!party && partyEntry) party = partyEntry.ledger;
    const amount = partyEntry ? Math.abs(partyEntry.amount) : Math.abs(parseTallyAmount(childText(v, "AMOUNT")));
    const guid = childText(v, "GUID") || v.attrs.REMOTEID || "";
    const number = childText(v, "VOUCHERNUMBER");
    const date = fromTallyDate(childText(v, "DATE") || v.attrs.DATE);
    return {
      guid: guid || `${number}|${date ?? ""}|${party}`,
      number, date, party, amount: r2(amount),
      narration: childText(v, "NARRATION"), reference: childText(v, "REFERENCE"),
      bills: partyEntry?.bills ?? [],
    };
  }
}

export type TallyLedgerBalance = { name: string; parent: string; gstin: string; closing: number };

/** Ledger closing balances (Tally sign: a debtor who owes us has a negative, debit balance). */
export function parseLedgerBalances(xml: string): TallyLedgerBalance[] {
  const root = parseXml(xml);
  return findAll(root, "LEDGER").map((l) => ({
    name: l.attrs.NAME || childText(l, "NAME") || findFirst(l, "NAME")?.text.trim() || "",
    parent: childText(l, "PARENT"),
    gstin: childText(l, "PARTYGSTIN"),
    closing: parseTallyAmount(childText(l, "CLOSINGBALANCE")),
  })).filter((l) => l.name);
}

// ---------------------------------------------------------------- v6: import parsers

export type TallyCompanyInfo = { name: string; booksFrom: string | null; startingFrom: string | null };

/** Company names with their books-from date (the first day there is data). */
export function parseCompanyInfo(xml: string): TallyCompanyInfo[] {
  const root = parseXml(xml);
  return findAll(root, "COMPANY").map((c) => ({
    name: c.attrs.NAME || childText(c, "NAME"),
    booksFrom: fromTallyDate(childText(c, "BOOKSFROM")),
    startingFrom: fromTallyDate(childText(c, "STARTINGFROM")),
  })).filter((c) => c.name);
}

export type TallyNamedParent = { name: string; parent: string };

/** Groups or voucher types: name and parent. */
export function parseNamedParents(xml: string, element: "GROUP" | "VOUCHERTYPE"): TallyNamedParent[] {
  const root = parseXml(xml);
  return findAll(root, element).map((g) => ({ name: (g.attrs.NAME || childText(g, "NAME")).trim(), parent: childText(g, "PARENT") })).filter((g) => g.name);
}

/** Text of the first descendant named `name` (Tally Prime nests address and GST details in sub-lists). */
const deepText = (node: XNode, name: string) => findFirst(node, name)?.text.trim() ?? "";

export type TallyLedgerMaster = {
  name: string; parent: string; guid: string; alterId: number;
  gstin: string; address: string; state: string; pincode: string; phone: string; email: string; contact: string;
  creditDays: number | null;
  /** at books beginning, Tally sign (debit negative) */
  opening: number;
};

export function parseLedgerMasters(xml: string): TallyLedgerMaster[] {
  const root = parseXml(xml);
  return findAll(root, "LEDGER").map((l) => {
    const addr = findAll(l, "ADDRESS").map((a) => a.text.trim()).filter(Boolean);
    const credit = /(\d+)/.exec(childText(l, "BILLCREDITPERIOD"));
    return {
      name: (l.attrs.NAME || childText(l, "NAME")).trim(),
      parent: childText(l, "PARENT"),
      guid: childText(l, "GUID"),
      alterId: Number(childText(l, "ALTERID")) || 0,
      gstin: (childText(l, "PARTYGSTIN") || deepText(l, "GSTIN")).toUpperCase(),
      address: [...new Set(addr)].join("\n"),
      state: childText(l, "LEDSTATENAME") || deepText(l, "STATE") || deepText(l, "STATENAME"),
      pincode: childText(l, "PINCODE") || deepText(l, "PINCODE"),
      phone: childText(l, "LEDGERMOBILE") || childText(l, "LEDGERPHONE"),
      email: childText(l, "EMAIL"),
      contact: childText(l, "LEDGERCONTACT"),
      creditDays: credit ? Number(credit[1]) : null,
      opening: parseTallyAmount(childText(l, "OPENINGBALANCE")),
    };
  }).filter((l) => l.name);
}

export type TallyStockItem = { name: string; parent: string; guid: string; alterId: number; uom: string; partNo: string; description: string; hsn: string; gstRate: number | null };

export function parseStockItems(xml: string): TallyStockItem[] {
  const root = parseXml(xml);
  return findAll(root, "STOCKITEM").map((s) => {
    // the last GST details entry is the one in force
    const gst = childrenNamed(s, "GSTDETAILS.LIST").at(-1);
    let rate: number | null = null;
    if (gst) {
      for (const r of findAll(gst, "RATEDETAILS.LIST")) {
        const head = childText(r, "GSTRATEDUTYHEAD").toLowerCase();
        if (head === "igst" || head.startsWith("integrated")) { const n = Number(childText(r, "GSTRATE")); if (Number.isFinite(n)) rate = n; }
      }
    }
    return {
      name: (s.attrs.NAME || childText(s, "NAME")).trim(),
      parent: childText(s, "PARENT"),
      guid: childText(s, "GUID"),
      alterId: Number(childText(s, "ALTERID")) || 0,
      uom: childText(s, "BASEUNITS"),
      partNo: childText(s, "PARTNO"),
      description: childText(s, "DESCRIPTION"),
      hsn: gst ? deepText(gst, "HSNCODE") : "",
      gstRate: rate,
    };
  }).filter((s) => s.name);
}

export type TallyEntry = { ledger: string; amount: number; isParty: boolean; bills: TallyBill[] };
export type TallyInventoryLine = { item: string; qty: number; uom: string; rate: number; amount: number };
export type TallyVoucher = {
  guid: string; alterId: number; remoteId: string; date: string | null; type: string; number: string; reference: string;
  party: string; narration: string; cancelled: boolean;
  /** Tally sign: debit negative, credit positive */
  entries: TallyEntry[];
  inventory: TallyInventoryLine[];
  node: XNode;
};

/** Leading number of a Tally quantity or rate such as " 5 Nos" or "1,200.00/Nos". */
export function leadingNumber(raw: string): { n: number; unit: string } {
  const m = /^\s*(-?[\d,]*\.?\d+)\s*(?:\/)?\s*(.*)$/.exec(raw ?? "");
  if (!m) return { n: 0, unit: "" };
  return { n: Number(m[1].replace(/,/g, "")) || 0, unit: m[2].replace(/^\//, "").trim() };
}

export function parseVouchers(xml: string): TallyVoucher[] {
  const root = parseXml(xml);
  return findAll(root, "VOUCHER").map((v) => {
    const entries = ledgerEntryLists(v).map((e) => ({
      ledger: childText(e, "LEDGERNAME"),
      amount: parseTallyAmount(childText(e, "AMOUNT")),
      isParty: /^yes$/i.test(childText(e, "ISPARTYLEDGER")),
      bills: childrenNamed(e, "BILLALLOCATIONS.LIST").map((b) => ({
        name: childText(b, "NAME"), type: childText(b, "BILLTYPE"), amount: Math.abs(parseTallyAmount(childText(b, "AMOUNT"))),
      })).filter((b) => b.name || b.amount),
    })).filter((e) => e.ledger);
    const inventory = [...childrenNamed(v, "ALLINVENTORYENTRIES.LIST"), ...childrenNamed(v, "INVENTORYENTRIES.LIST")].map((i) => {
      const q = leadingNumber(childText(i, "BILLEDQTY") || childText(i, "ACTUALQTY"));
      const rate = leadingNumber(childText(i, "RATE"));
      const amount = Math.abs(parseTallyAmount(childText(i, "AMOUNT")));
      return { item: childText(i, "STOCKITEMNAME"), qty: Math.abs(q.n), uom: q.unit || rate.unit, rate: Math.abs(rate.n) || (q.n ? r2(amount / Math.abs(q.n)) : amount), amount: r2(amount) };
    }).filter((i) => i.item);
    return {
      guid: childText(v, "GUID"),
      alterId: Number(childText(v, "ALTERID")) || 0,
      remoteId: v.attrs.REMOTEID || childText(v, "REMOTEID"),
      date: fromTallyDate(childText(v, "DATE") || v.attrs.DATE),
      type: childText(v, "VOUCHERTYPENAME") || v.attrs.VCHTYPE || "",
      number: childText(v, "VOUCHERNUMBER"),
      reference: childText(v, "REFERENCE"),
      party: childText(v, "PARTYLEDGERNAME"),
      narration: childText(v, "NARRATION"),
      cancelled: /^yes$/i.test(childText(v, "ISCANCELLED")),
      entries, inventory, node: v,
    };
  });
}

/** Company names from the company list export. */
export function parseCompanies(xml: string): string[] {
  const root = parseXml(xml);
  return [...new Set(findAll(root, "COMPANY").map((c) => c.attrs.NAME || childText(c, "NAME")).filter(Boolean))];
}

/** First error text in an export reply (LINEERROR, STATUS 0 or a plain RESPONSE), or null when it looks fine. */
export function exportError(xml: string): string | null {
  if (!xml.trim()) return "Tally sent an empty reply";
  const root = parseXml(xml);
  const line = findFirst(root, "LINEERROR")?.text.trim();
  if (line) return line;
  const resp = findFirst(root, "RESPONSE");
  if (resp && !resp.children.length && resp.text.trim()) return resp.text.trim().slice(0, 300);
  if (findFirst(root, "STATUS")?.text.trim() === "0") return "Tally refused the request";
  return null;
}

// ================================================================ matching receipts to CRM invoices

export type OpenInvoiceRef = { id: number; number: string; outstanding: number; partyNames: string[] };
export type ReceiptAllocation = { invoiceId: number; number: string; amount: number; via: "bill" | "narration" };

const normNo = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");

/**
 * Decides which CRM invoices a Tally receipt pays.
 * 1. Bill-wise lines whose name is a CRM invoice number (amount = that line).
 * 2. Otherwise invoice numbers found in the narration or reference (amount spread oldest first).
 * Never above an invoice's outstanding. Invoices of another party are ignored (the party must match).
 */
export function matchReceipt(receipt: TallyReceipt, invoices: OpenInvoiceRef[]): { allocations: ReceiptAllocation[]; unallocated: number; partyMismatch: string[] } {
  const byNo = new Map(invoices.map((i) => [normNo(i.number), i]));
  const party = receipt.party.trim().toLowerCase();
  const partyOk = (inv: OpenInvoiceRef) => !party || inv.partyNames.some((p) => p.trim().toLowerCase() === party);
  const allocations: ReceiptAllocation[] = [];
  const partyMismatch: string[] = [];
  const left = new Map(invoices.map((i) => [i.id, r2(i.outstanding)]));
  let remaining = r2(receipt.amount);
  const take = (inv: OpenInvoiceRef, want: number, via: ReceiptAllocation["via"]) => {
    if (!partyOk(inv)) { if (!partyMismatch.includes(inv.number)) partyMismatch.push(inv.number); return; }
    const amt = r2(Math.min(want, left.get(inv.id) ?? 0, remaining));
    if (amt <= 0) return;
    allocations.push({ invoiceId: inv.id, number: inv.number, amount: amt, via });
    left.set(inv.id, r2((left.get(inv.id) ?? 0) - amt));
    remaining = r2(remaining - amt);
  };
  for (const b of receipt.bills) {
    const inv = byNo.get(normNo(b.name));
    if (inv) take(inv, b.amount || remaining, "bill");
  }
  if (!allocations.length && !partyMismatch.length) {
    const hay = `${receipt.narration} ${receipt.reference}`.toUpperCase();
    // whole-number match: "LBE/INV/2026-27/001" must not match inside "LBE/INV/2026-27/0012"
    const mentioned = (no: string) => {
      const k = no.trim().toUpperCase();
      if (!k) return false;
      const esc = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(?<![A-Z0-9])${esc}(?![0-9A-Z])`).test(hay);
    };
    for (const inv of invoices) if (mentioned(inv.number)) take(inv, remaining, "narration");
  }
  return { allocations, unallocated: r2(remaining), partyMismatch };
}

// ================================================================ validation (used by the simulator and tests)

export type MessageCheck = { kind: string; name: string; action: string; errors: string[] };

/** Request kind from the HEADER: "import", "export" or "unknown". */
export function requestKind(xml: string): { kind: "import" | "export" | "unknown"; root: XNode } {
  const root = parseXml(xml);
  const req = (findFirst(root, "TALLYREQUEST")?.text ?? "").trim().toLowerCase();
  return { kind: req.startsWith("import") ? "import" : req.startsWith("export") ? "export" : "unknown", root };
}

/**
 * Checks every master and voucher inside the TALLYMESSAGE of an import request the way Tally would reject it:
 * names present, dates valid, GSTIN format, ISDEEMEDPOSITIVE matching the sign, bill-wise lines adding up and
 * every voucher balancing to zero.
 */
export function validateImport(xml: string): MessageCheck[] {
  const { root } = requestKind(xml);
  const out: MessageCheck[] = [];
  for (const msg of findAll(root, "TALLYMESSAGE")) {
    for (const el of msg.children) {
      const errors: string[] = [];
      const action = el.attrs.ACTION || "Create";
      const listName = childrenNamed(el, "NAME.LIST")[0];
      const name = (listName ? childText(listName, "NAME") : "") || el.attrs.NAME || childText(el, "NAME") || childText(el, "VOUCHERNUMBER");
      const gstin = childText(el, "PARTYGSTIN");
      if (gstin && !isValidGstin(gstin)) errors.push(`GSTIN "${gstin}" is not valid`);
      if (el.name === "LEDGER") {
        if (!name) errors.push("Ledger has no name");
        if (!childText(el, "PARENT")) errors.push(`Ledger "${name}" has no group (PARENT)`);
      } else if (el.name === "STOCKITEM") {
        if (!name) errors.push("Stock item has no name");
        if (!childText(el, "BASEUNITS")) errors.push(`Stock item "${name}" has no unit`);
      } else if (el.name === "VOUCHER") {
        const date = childText(el, "DATE");
        if (!/^\d{8}$/.test(date) || !fromTallyDate(date)) errors.push(`Voucher date "${date}" is not valid`);
        if (!childText(el, "VOUCHERTYPENAME")) errors.push("Voucher type is missing");
        if (!childText(el, "VOUCHERNUMBER")) errors.push("Voucher number is missing");
        const entries = ledgerEntryLists(el);
        const inventory = childrenNamed(el, "ALLINVENTORYENTRIES.LIST");
        if (entries.length + inventory.length < 2) errors.push("Voucher needs at least two entries");
        let sum = 0;
        const checkSign = (node: XNode, label: string) => {
          const amount = parseTallyAmount(childText(node, "AMOUNT"));
          const dp = childText(node, "ISDEEMEDPOSITIVE");
          if (amount !== 0 && dp && /^yes$/i.test(dp) !== amount < 0) errors.push(`${label}: ISDEEMEDPOSITIVE does not match the sign of ${tallyAmount(amount)}`);
          return amount;
        };
        for (const e of entries) {
          const ledger = childText(e, "LEDGERNAME");
          if (!ledger) errors.push("A ledger entry has no ledger name");
          const amount = checkSign(e, `Ledger "${ledger}"`);
          sum += amount;
          const bills = childrenNamed(e, "BILLALLOCATIONS.LIST");
          if (bills.length) {
            const billSum = r2(bills.reduce((s, b) => s + parseTallyAmount(childText(b, "AMOUNT")), 0));
            if (Math.abs(billSum - amount) > 0.005) errors.push(`Bill-wise details of "${ledger}" add up to ${tallyAmount(billSum)}, not ${tallyAmount(amount)}`);
          }
        }
        for (const inv of inventory) {
          const item = childText(inv, "STOCKITEMNAME");
          if (!item) errors.push("An inventory entry has no stock item");
          sum += checkSign(inv, `Item "${item}"`);
        }
        if (Math.abs(r2(sum)) > 0.005) errors.push(`Voucher does not balance: debit and credit differ by ${tallyAmount(Math.abs(sum))}`);
      } else {
        errors.push(`Unknown object ${el.name}`);
      }
      out.push({ kind: el.name, name, action, errors });
    }
  }
  return out;
}
