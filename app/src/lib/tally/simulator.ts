/**
 * Simulated Tally server for demo mode. Maintainer: Sirah Digital.
 *
 * Accepts the same XML the live sync sends, checks it the way Tally would (validateImport) and answers
 * in Tally's own reply format. Nothing is stored except a small in-memory log of recent requests.
 * Export requests are answered from the CRM database:
 *   - company list: the company name from the settings
 *   - receipts: 1 or 2 sample receipts against the oldest open invoices (stable GUIDs, so pulling twice changes nothing)
 *   - ledger balances: each customer's CRM outstanding as a Tally debit balance, with one deliberate difference
 *     and one Tally-only ledger, so the reconciliation table has something to show
 *   - v6 import: account groups, ledgers (every CRM customer plus one Tally-only customer with an opening balance and one
 *     Tally-only supplier), one stock item, voucher types, and vouchers by date: one sales bill and one purchase bill from
 *     those Tally-only parties, a payment against the purchase, and the sample receipts above (dated today)
 */
import "server-only";
import { and, asc, eq, inArray, lte } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, salesInvoices, tallyLinks, vendors } from "@/db/schema";
import { customerOutstanding } from "@/lib/billing";
import { addDays, round2, todayIST } from "@/lib/format";
import { loadTallyConfig } from "./config";
import {
  childText, findAll, findFirst, fromTallyDate, requestKind, tallyAmount, tallyDate, validateImport, xmlEscape, type XNode,
} from "./xml";

type LogEntry = { at: string; kind: string; ok: boolean; note: string };
const g = globalThis as unknown as { __lbeTallySimLog?: LogEntry[] };

function log(kind: string, ok: boolean, note: string) {
  const l = (g.__lbeTallySimLog ??= []);
  l.unshift({ at: new Date().toISOString(), kind, ok, note: note.slice(0, 200) });
  if (l.length > 50) l.length = 50;
}
export function simulatorLog(): LogEntry[] {
  return [...(g.__lbeTallySimLog ?? [])];
}

const wrap = (inner: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC></DESC><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;

function importReply(xml: string): string {
  const checks = validateImport(xml);
  let created = 0, altered = 0, errors = 0;
  const lineErrors: string[] = [];
  for (const c of checks) {
    if (c.errors.length) { errors++; lineErrors.push(...c.errors.map((e) => `${c.kind} ${c.name}: ${e}`)); continue; }
    if (c.action === "Alter") altered++; else created++;
  }
  if (!checks.length) lineErrors.push("No data to import");
  log("import", errors === 0 && checks.length > 0, checks.map((c) => `${c.kind} ${c.name}`).join(", ") || "empty");
  return [
    `<RESPONSE>`,
    `<CREATED>${created}</CREATED><ALTERED>${altered}</ALTERED><DELETED>0</DELETED>`,
    `<LASTVCHID>${checks.some((c) => c.kind === "VOUCHER") ? Math.floor(Date.now() / 1000) % 100000 : 0}</LASTVCHID><LASTMID>0</LASTMID>`,
    `<COMBINED>0</COMBINED><IGNORED>0</IGNORED><ERRORS>${errors + (checks.length ? 0 : 1)}</ERRORS><CANCELLED>0</CANCELLED><EXCEPTIONS>0</EXCEPTIONS>`,
    lineErrors.map((e) => `<LINEERROR>${xmlEscape(e)}</LINEERROR>`).join(""),
    `</RESPONSE>`,
  ].join("");
}

/** Tally ledger name of each customer: the name we pushed, else the CRM name. */
async function partyNames(db: DB, customerIds: number[]): Promise<Map<number, string>> {
  if (!customerIds.length) return new Map();
  const [cs, links] = await Promise.all([
    db.select({ id: customers.id, name: customers.name }).from(customers).where(inArray(customers.id, customerIds)),
    db.select({ entityId: tallyLinks.entityId, tallyName: tallyLinks.tallyName }).from(tallyLinks)
      .where(and(eq(tallyLinks.entityType, "customer"), inArray(tallyLinks.entityId, customerIds))),
  ]);
  const linked = new Map(links.map((l) => [l.entityId, l.tallyName]));
  return new Map(cs.map((c) => [c.id, linked.get(c.id) || c.name]));
}

async function receiptsReply(db: DB, root: XNode): Promise<string> {
  return wrap((await receiptVouchers(db, root)).join(""));
}

async function receiptVouchers(db: DB, root: XNode): Promise<string[]> {
  const today = todayIST();
  const to = fromTallyDate(findFirst(root, "SVTODATE")?.text) ?? today;
  const day = to < today ? to : today;
  // only CRM invoices (not ones the import brought in from this simulated Tally)
  const fromTally = new Set((await db.select({ id: tallyLinks.entityId, hash: tallyLinks.hash }).from(tallyLinks).where(eq(tallyLinks.entityType, "sales_invoice")))
    .filter((l) => l.hash?.startsWith("pulled")).map((l) => l.id));
  const open = (await db.select().from(salesInvoices)
    .where(and(inArray(salesInvoices.status, ["issued", "partially_paid"]), lte(salesInvoices.invoiceDate, day)))
    .orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id)).limit(40))
    .filter((i) => !fromTally.has(i.id) && !i.number.startsWith("TALLY-")).slice(0, 2);
  const names = await partyNames(db, open.map((i) => i.customerId));
  const vouchers = open.map((inv, k) => {
    const outstanding = round2(Number(inv.total) - Number(inv.paidAmount));
    // a part payment, rounded down to the nearest 100, so the demo never runs out of open invoices
    const amount = Math.max(100, Math.floor((outstanding * 0.4) / 100) * 100);
    const party = names.get(inv.customerId) ?? "Customer";
    const viaBill = k === 0;
    const number = `R-${String(inv.id).padStart(4, "0")}`;
    return [
      `<VOUCHER REMOTEID="sim-rcpt-${inv.id}" VCHTYPE="Receipt" ACTION="Create">`,
      `<GUID>sim-rcpt-${inv.id}</GUID>`,
      `<DATE>${tallyDate(day)}</DATE><VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME><VOUCHERNUMBER>${number}</VOUCHERNUMBER>`,
      `<PARTYLEDGERNAME>${xmlEscape(party)}</PARTYLEDGERNAME>`,
      `<NARRATION>${xmlEscape(viaBill ? "NEFT received, entered in Tally by accounts" : `Cheque received towards ${inv.number}`)}</NARRATION>`,
      `<ISCANCELLED>No</ISCANCELLED>`,
      `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(party)}</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>${tallyAmount(amount)}</AMOUNT>`,
      viaBill ? `<BILLALLOCATIONS.LIST><NAME>${xmlEscape(inv.number)}</NAME><BILLTYPE>Agst Ref</BILLTYPE><AMOUNT>${tallyAmount(amount)}</AMOUNT></BILLALLOCATIONS.LIST>` : "",
      `</ALLLEDGERENTRIES.LIST>`,
      `<ALLLEDGERENTRIES.LIST><LEDGERNAME>Bank Account</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>${tallyAmount(-amount)}</AMOUNT></ALLLEDGERENTRIES.LIST>`,
      `</VOUCHER>`,
    ].join("");
  });
  log("export receipts", true, `${vouchers.length} receipt(s)`);
  return vouchers;
}

// ---------------------------------------------------------------- v6 import replies

const SIM_CUSTOMER = "Sri Murugan Traders";
const SIM_VENDOR = "Kaveri Pipes and Fittings";
const SIM_ITEM = "Hose Reel Drum 30 m";
const GROUPS: [string, string][] = [
  ["Current Assets", ""], ["Current Liabilities", ""], ["Sales Accounts", ""], ["Purchase Accounts", ""], ["Indirect Expenses", ""],
  ["Sundry Debtors", "Current Assets"], ["Bank Accounts", "Current Assets"], ["Cash-in-Hand", "Current Assets"],
  ["Sundry Creditors", "Current Liabilities"], ["Duties & Taxes", "Current Liabilities"], ["Chennai Debtors", "Sundry Debtors"],
];

function groupsReply(): string {
  log("export groups", true, `${GROUPS.length} group(s)`);
  return wrap(GROUPS.map(([n, p]) => `<GROUP NAME="${xmlEscape(n)}"><PARENT>${xmlEscape(p)}</PARENT></GROUP>`).join(""));
}

async function ledgersReply(db: DB): Promise<string> {
  const cs = await db.select({ id: customers.id }).from(customers);
  const names = await partyNames(db, cs.map((c) => c.id));
  const vs = await db.select({ id: vendors.id, name: vendors.name }).from(vendors);
  const vlinks = new Map((await db.select({ id: tallyLinks.entityId, name: tallyLinks.tallyName }).from(tallyLinks).where(eq(tallyLinks.entityType, "vendor"))).map((l) => [l.id, l.name]));
  const led = (name: string, parent: string, extra = "") => `<LEDGER NAME="${xmlEscape(name)}"><PARENT>${xmlEscape(parent)}</PARENT>${extra}</LEDGER>`;
  const rows = [
    ...[...names.values()].map((n) => led(n, "Sundry Debtors")),
    ...vs.filter((v) => vlinks.has(v.id)).map((v) => led(vlinks.get(v.id) || v.name, "Sundry Creditors")),
    led(SIM_CUSTOMER, "Chennai Debtors", `<GUID>sim-led-murugan</GUID><ALTERID>5</ALTERID><LEDSTATENAME>Tamil Nadu</LEDSTATENAME><LEDGERMOBILE>9840012345</LEDGERMOBILE><ADDRESS.LIST><ADDRESS>12 Anna Salai</ADDRESS><ADDRESS>Chennai</ADDRESS></ADDRESS.LIST><BILLCREDITPERIOD>45 Days</BILLCREDITPERIOD><OPENINGBALANCE>-5000.00</OPENINGBALANCE>`),
    led(SIM_VENDOR, "Sundry Creditors", `<GUID>sim-led-kaveri</GUID><ALTERID>6</ALTERID><EMAIL>sales@kaveripipes.example</EMAIL><OPENINGBALANCE>0</OPENINGBALANCE>`),
    led("Sales Account", "Sales Accounts"), led("Purchase Account", "Purchase Accounts"),
    led("Output CGST", "Duties & Taxes"), led("Output SGST", "Duties & Taxes"), led("Input IGST", "Duties & Taxes"),
    led("Bank Account", "Bank Accounts"), led("Cash", "Cash-in-Hand"), led("Round Off", "Indirect Expenses"),
  ];
  log("export ledgers", true, `${rows.length} ledger(s)`);
  return wrap(rows.join(""));
}

function stockItemsReply(): string {
  log("export stock items", true, "1 item");
  return wrap(`<STOCKITEM NAME="${SIM_ITEM}"><PARENT>Hose Reels</PARENT><GUID>sim-item-hosereel</GUID><ALTERID>7</ALTERID><BASEUNITS>Nos</BASEUNITS><GSTDETAILS.LIST><HSNCODE>84249000</HSNCODE><STATEWISEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATE>18</GSTRATE></RATEDETAILS.LIST></STATEWISEDETAILS.LIST></GSTDETAILS.LIST></STOCKITEM>`);
}

function voucherTypesReply(): string {
  const t: [string, string][] = [["Sales", "Sales"], ["GST Sales", "Sales"], ["Purchase", "Purchase"], ["Receipt", "Receipt"], ["Payment", "Payment"], ["Credit Note", "Credit Note"], ["Debit Note", "Debit Note"], ["Journal", "Journal"]];
  log("export voucher types", true, `${t.length} type(s)`);
  return wrap(t.map(([n, p]) => `<VOUCHERTYPE NAME="${n}"><PARENT>${p}</PARENT></VOUCHERTYPE>`).join(""));
}

async function importVouchersReply(db: DB, root: XNode): Promise<string> {
  const today = todayIST();
  const from = fromTallyDate(findFirst(root, "SVFROMDATE")?.text) ?? today;
  const to = fromTallyDate(findFirst(root, "SVTODATE")?.text) ?? today;
  const inside = (d: string) => d >= from && d <= to;
  const le = (ledger: string, amount: number, party = false, bills = "") =>
    `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(ledger)}</LEDGERNAME><ISPARTYLEDGER>${party ? "Yes" : "No"}</ISPARTYLEDGER><AMOUNT>${tallyAmount(amount)}</AMOUNT>${bills}</ALLLEDGERENTRIES.LIST>`;
  const bill = (name: string, type: string, amount: number) => `<BILLALLOCATIONS.LIST><NAME>${xmlEscape(name)}</NAME><BILLTYPE>${type}</BILLTYPE><AMOUNT>${tallyAmount(amount)}</AMOUNT></BILLALLOCATIONS.LIST>`;
  const out: string[] = [];
  const saleDay = addDays(today, -10), buyDay = addDays(today, -12), payDay = addDays(today, -5);
  if (inside(saleDay)) {
    out.push(`<VOUCHER VCHTYPE="GST Sales"><GUID>sim-sale-ts101</GUID><ALTERID>11</ALTERID><DATE>${tallyDate(saleDay)}</DATE><VOUCHERTYPENAME>GST Sales</VOUCHERTYPENAME><VOUCHERNUMBER>TS-101</VOUCHERNUMBER><PARTYLEDGERNAME>${SIM_CUSTOMER}</PARTYLEDGERNAME><NARRATION>Counter sale entered in Tally</NARRATION><ISCANCELLED>No</ISCANCELLED>`
      + le(SIM_CUSTOMER, -11800, true, bill("TS-101", "New Ref", -11800)) + le("Output CGST", 900) + le("Output SGST", 900)
      + `<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>${SIM_ITEM}</STOCKITEMNAME><RATE>5000.00/Nos</RATE><AMOUNT>10000.00</AMOUNT><ACTUALQTY> 2 Nos</ACTUALQTY><BILLEDQTY> 2 Nos</BILLEDQTY></ALLINVENTORYENTRIES.LIST></VOUCHER>`);
  }
  if (inside(buyDay)) {
    out.push(`<VOUCHER VCHTYPE="Purchase"><GUID>sim-buy-kp778</GUID><ALTERID>12</ALTERID><DATE>${tallyDate(buyDay)}</DATE><VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME><VOUCHERNUMBER>P-45</VOUCHERNUMBER><REFERENCE>KP/778</REFERENCE><PARTYLEDGERNAME>${SIM_VENDOR}</PARTYLEDGERNAME><ISCANCELLED>No</ISCANCELLED>`
      + le(SIM_VENDOR, 11800, true, bill("KP/778", "New Ref", 11800)) + le("Purchase Account", -10000) + le("Input IGST", -1800) + `</VOUCHER>`);
  }
  if (inside(payDay)) {
    out.push(`<VOUCHER VCHTYPE="Payment"><GUID>sim-pay-kp778</GUID><ALTERID>13</ALTERID><DATE>${tallyDate(payDay)}</DATE><VOUCHERTYPENAME>Payment</VOUCHERTYPENAME><VOUCHERNUMBER>PY-9</VOUCHERNUMBER><PARTYLEDGERNAME>${SIM_VENDOR}</PARTYLEDGERNAME><ISCANCELLED>No</ISCANCELLED>`
      + le(SIM_VENDOR, -6000, true, bill("KP/778", "Agst Ref", -6000)) + le("Bank Account", 6000) + `</VOUCHER>`);
  }
  if (inside(today)) out.push(...await receiptVouchers(db, root));
  log("export vouchers", true, `${out.length} voucher(s) ${from} to ${to}`);
  return wrap(out.join(""));
}


async function balancesReply(db: DB): Promise<string> {
  const rows = (await customerOutstanding(db)).filter((r) => Math.abs(r.netDue) > 0.005);
  const names = await partyNames(db, rows.map((r) => r.partyId));
  const ledgers = rows.map((r, k) => {
    // the first customer gets a receipt "missing" in Tally, so the demo shows one highlighted difference
    const due = k === 0 ? round2(r.netDue + 1180) : r.netDue;
    return `<LEDGER NAME="${xmlEscape(names.get(r.partyId) ?? r.name)}"><PARENT>Sundry Debtors</PARENT><CLOSINGBALANCE>${tallyAmount(-due)}</CLOSINGBALANCE></LEDGER>`;
  });
  ledgers.push(`<LEDGER NAME="Cash Sales Counter"><PARENT>Sundry Debtors</PARENT><CLOSINGBALANCE>-2360.00</CLOSINGBALANCE></LEDGER>`);
  log("export balances", true, `${ledgers.length} ledger(s)`);
  return wrap(ledgers.join(""));
}

/** Answers one request exactly as the Tally HTTP server would (always returns a body, never throws). */
export async function simulateTally(db: DB, xml: string): Promise<string> {
  try {
    const { kind, root } = requestKind(xml);
    if (kind === "import") return importReply(xml);
    if (kind === "export") {
      const type = (findAll(root, "TYPE").map((t) => t.text.trim().toLowerCase()).find((t) => t !== "collection")) ?? "";
      if (type === "company") {
        const cfg = await loadTallyConfig(db);
        log("export companies", true, "company list");
        return wrap(`<COMPANY NAME="${xmlEscape(cfg.company || "Linga Bhairavi Enterprise")}"><STARTINGFROM>20260401</STARTINGFROM></COMPANY>`);
      }
      const id = (findFirst(root, "ID")?.text ?? "").trim();
      if (id === "LBE Import Groups") return groupsReply();
      if (id === "LBE Import Ledgers") return await ledgersReply(db);
      if (id === "LBE Import Stock Items") return stockItemsReply();
      if (id === "LBE Import Voucher Types") return voucherTypesReply();
      if (id === "LBE Import Vouchers") return await importVouchersReply(db, root);
      if (type === "voucher") return await receiptsReply(db, root);
      if (type === "ledger") return await balancesReply(db);
      log("export", false, `unknown collection ${type || childText(root, "ID")}`);
      return `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>0</STATUS></HEADER><BODY><DATA><LINEERROR>Could not find Collection '${xmlEscape(type)}'!</LINEERROR></DATA></BODY></ENVELOPE>`;
    }
    log("unknown", false, "unknown request");
    return "<RESPONSE>Unknown Request, cannot be processed</RESPONSE>";
  } catch (e) {
    console.error("[tally-sim] failed", e);
    return "<RESPONSE><LINEERROR>Internal error in the simulator</LINEERROR><ERRORS>1</ERRORS></RESPONSE>";
  }
}
