/**
 * Demo-mode Tally answers for the sales pull, keyed by collection id (see sales.ts). Maintainer: Sirah Digital.
 *
 * Sample vouchers built from the seeded CRM data, with fixed GUIDs, ALTERIDs, numbers and amounts, so pulling twice
 * changes nothing:
 *   TLY/S/0001   accounting invoice whose reference is a CRM order number (links to that order)
 *   TLY/S/0002   accounting invoice for another customer that names no order (shows on the Unlinked page)
 *   TLY/S/0003   item invoice for an existing stock item; the narration names the same order's customer PO
 *   TLY/CN/0001  credit note against TLY/S/0002 (bill-wise "Agst Ref")
 * The customers, order and item are the lowest ids that fit. Dates follow the order date and are kept inside the
 * requested period. A "changes" request ($AlterID > n) gets only vouchers above n, so a second run brings nothing new.
 */
import "server-only";
import { and, asc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, salesOrders, tallyLinks } from "@/db/schema";
import { addDays, round2, todayIST } from "@/lib/format";
import { loadTallyConfig } from "../config";
import { findAll, findFirst, fromTallyDate, tallyAmount, tallyDate, xmlEscape, type XNode } from "../xml";
import { CREDIT_NOTE_COLLECTION, SALES_COLLECTION } from "./sales";
import type { SimHandler } from "./sim-registry";
import { simWrap } from "./sim-wrap";

type Line = { ledger: string; amount: number; party?: boolean; bills?: { name: string; type: string; amount: number; days?: number }[] };
type Inv = { item: string; hsn: string; qty: number; rate: number; ledger: string; gst: number };
type SimVoucher = {
  kind: "sales" | "credit_note"; guid: string; alterId: number; date: string; number: string; reference: string; party: string; gstin: string;
  narration: string; ledgers: Line[]; inventory: Inv[];
};

/** The "$AlterID > n" filter of a changes request (0 when absent). */
export function alterIdFilter(root: XNode): number {
  const formula = findAll(root, "SYSTEM").map((s) => s.text).join(" ");
  const m = /\$AlterID\s*>\s*(\d+)/i.exec(formula);
  return m ? Number(m[1]) : 0;
}

const clamp = (d: string, from: string, to: string) => (d < from ? from : d > to ? to : d);

function voucherXml(v: SimVoucher): string {
  const vchType = v.kind === "sales" ? "Sales" : "Credit Note";
  const ledgers = v.ledgers.map((l) => [
    `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(l.ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${l.amount < 0 ? "Yes" : "No"}</ISDEEMEDPOSITIVE>`,
    l.party ? `<ISPARTYLEDGER>Yes</ISPARTYLEDGER>` : "",
    `<AMOUNT>${tallyAmount(l.amount)}</AMOUNT>`,
    ...(l.bills ?? []).map((b) => `<BILLALLOCATIONS.LIST><NAME>${xmlEscape(b.name)}</NAME><BILLTYPE>${b.type}</BILLTYPE>${b.days ? `<BILLCREDITPERIOD>${b.days} Days</BILLCREDITPERIOD>` : ""}<AMOUNT>${tallyAmount(b.amount)}</AMOUNT></BILLALLOCATIONS.LIST>`),
    `</ALLLEDGERENTRIES.LIST>`,
  ].join(""));
  const inventory = v.inventory.map((i) => {
    const amount = round2(i.qty * i.rate) * (v.kind === "sales" ? 1 : -1);
    return [
      `<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>${xmlEscape(i.item)}</STOCKITEMNAME><GSTHSNNAME>${xmlEscape(i.hsn)}</GSTHSNNAME><GSTRATE>${i.gst}</GSTRATE>`,
      `<RATE>${tallyAmount(i.rate)}/Nos</RATE><AMOUNT>${tallyAmount(amount)}</AMOUNT><ACTUALQTY> ${i.qty} Nos</ACTUALQTY><BILLEDQTY> ${i.qty} Nos</BILLEDQTY>`,
      `<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>${xmlEscape(i.ledger)}</LEDGERNAME><AMOUNT>${tallyAmount(amount)}</AMOUNT></ACCOUNTINGALLOCATIONS.LIST>`,
      `</ALLINVENTORYENTRIES.LIST>`,
    ].join("");
  });
  return [
    `<VOUCHER REMOTEID="${xmlEscape(v.guid)}" VCHTYPE="${vchType}" ACTION="Create">`,
    `<GUID>${xmlEscape(v.guid)}</GUID><MASTERID>${v.alterId}</MASTERID><ALTERID>${v.alterId}</ALTERID>`,
    `<DATE>${tallyDate(v.date)}</DATE><VOUCHERTYPENAME>${vchType}</VOUCHERTYPENAME><VOUCHERNUMBER>${xmlEscape(v.number)}</VOUCHERNUMBER>`,
    v.reference ? `<REFERENCE>${xmlEscape(v.reference)}</REFERENCE>` : "",
    `<PARTYLEDGERNAME>${xmlEscape(v.party)}</PARTYLEDGERNAME>`,
    v.gstin ? `<PARTYGSTIN>${xmlEscape(v.gstin)}</PARTYGSTIN>` : "",
    v.narration ? `<NARRATION>${xmlEscape(v.narration)}</NARRATION>` : "",
    `<ISCANCELLED>No</ISCANCELLED>`,
    ...ledgers, ...inventory,
    `</VOUCHER>`,
  ].join("");
}

/** GST ledgers for a tax amount: CGST + SGST inside Tamil Nadu, IGST otherwise (sign as given). */
function taxLines(names: { cgst: string; sgst: string; igst: string }, tax: number, gstin: string): Line[] {
  if (gstin && !gstin.startsWith("33")) return [{ ledger: names.igst, amount: tax }];
  const half = round2(tax / 2);
  return [{ ledger: names.cgst, amount: half }, { ledger: names.sgst, amount: round2(tax - half) }];
}

/** The sample vouchers for this database (empty when there is no customer to bill). */
export async function sampleSalesVouchers(db: DB, fromIso: string, toIso: string): Promise<SimVoucher[]> {
  const cfg = await loadTallyConfig(db);
  const L = cfg.ledgers;
  const tax = { cgst: L.cgstOutput, sgst: L.sgstOutput, igst: L.igstOutput };
  const [order] = await db.select().from(salesOrders)
    .where(and(ne(salesOrders.status, "cancelled"), isNotNull(salesOrders.customerPoNumber))).orderBy(asc(salesOrders.id)).limit(1);
  const custRows = await db.select({ id: customers.id, name: customers.name, gstin: customers.gstin }).from(customers)
    .where(eq(customers.active, true)).orderBy(asc(customers.id)).limit(5);
  const a = order ? (await db.select({ id: customers.id, name: customers.name, gstin: customers.gstin }).from(customers).where(eq(customers.id, order.customerId)))[0] : custRows[0];
  const b = custRows.find((c) => c.id !== a?.id);
  if (!a) return [];
  const ids = [a.id, ...(b ? [b.id] : [])];
  const links = await db.select({ id: tallyLinks.entityId, name: tallyLinks.tallyName }).from(tallyLinks)
    .where(and(eq(tallyLinks.entityType, "customer"), inArray(tallyLinks.entityId, ids)));
  const ledgerName = (c: { id: number; name: string }) => links.find((l) => l.id === c.id)?.name || c.name;
  const [item] = await db.select({ name: items.name, hsn: items.hsn }).from(items).where(eq(items.active, true)).orderBy(asc(items.id)).limit(1);
  const base = order?.orderDate ?? fromIso;
  const day = (n: number) => clamp(addDays(base, n), fromIso, toIso);
  const out: SimVoucher[] = [];

  // 1. accounting invoice whose reference is the CRM order number
  const partyA = ledgerName(a), gstA = a.gstin ?? "";
  out.push({
    kind: "sales", guid: "sim-tally-sales-0001", alterId: 9001, date: day(10), number: "TLY/S/0001", reference: order?.number ?? "", party: partyA, gstin: gstA,
    narration: "Supply as per order, invoiced in Tally",
    ledgers: [
      { ledger: partyA, amount: -11800, party: true, bills: [{ name: "TLY/S/0001", type: "New Ref", amount: -11800, days: 45 }] },
      { ledger: L.sales, amount: 10000 }, ...taxLines(tax, 1800, gstA),
    ],
    inventory: [],
  });
  // 2. accounting invoice for another customer, no order named
  if (b) {
    const partyB = ledgerName(b), gstB = b.gstin ?? "";
    out.push({
      kind: "sales", guid: "sim-tally-sales-0002", alterId: 9002, date: day(12), number: "TLY/S/0002", reference: "", party: partyB, gstin: gstB,
      narration: "Service charges for fire alarm check",
      ledgers: [
        { ledger: partyB, amount: -5900, party: true, bills: [{ name: "TLY/S/0002", type: "New Ref", amount: -5900 }] },
        { ledger: L.sales, amount: 5000 }, ...taxLines(tax, 900, gstB),
      ],
      inventory: [],
    });
    // 4. credit note against invoice 2
    out.push({
      kind: "credit_note", guid: "sim-tally-cn-0001", alterId: 9101, date: day(20), number: "TLY/CN/0001", reference: "", party: partyB, gstin: gstB,
      narration: "Rate difference allowed on TLY/S/0002",
      ledgers: [
        { ledger: partyB, amount: 1180, party: true, bills: [{ name: "TLY/S/0002", type: "Agst Ref", amount: 1180 }] },
        { ledger: L.sales, amount: -1000 }, ...taxLines(tax, -180, gstB),
      ],
      inventory: [],
    });
  }
  // 3. item invoice for an existing stock item, against the order's customer PO
  if (item) {
    out.push({
      kind: "sales", guid: "sim-tally-sales-0003", alterId: 9003, date: day(15), number: "TLY/S/0003", reference: "", party: partyA, gstin: gstA,
      narration: order?.customerPoNumber ? `Supply against PO ${order.customerPoNumber}` : "Counter sale",
      ledgers: [
        { ledger: partyA, amount: -5782, party: true, bills: [{ name: "TLY/S/0003", type: "New Ref", amount: -5782, days: 30 }] },
        ...taxLines(tax, 882, gstA),
      ],
      inventory: [{ item: item.name, hsn: item.hsn ?? "", qty: 2, rate: 2450, ledger: L.sales, gst: 18 }],
    });
  }
  return out;
}

function handler(kind: SimVoucher["kind"]): SimHandler {
  return async (db, root) => {
    const today = todayIST();
    const from = fromTallyDate(findFirst(root, "SVFROMDATE")?.text) ?? "2000-01-01";
    const to = fromTallyDate(findFirst(root, "SVTODATE")?.text) ?? today;
    if (from > to) return simWrap("");
    const above = alterIdFilter(root);
    const rows = (await sampleSalesVouchers(db, from, to)).filter((v) => v.kind === kind && v.alterId > above && v.date >= from && v.date <= to);
    return simWrap(rows.map(voucherXml).join(""));
  };
}

export const salesSimHandlers: Record<string, SimHandler> = {
  [SALES_COLLECTION]: handler("sales"),
  [CREDIT_NOTE_COLLECTION]: handler("credit_note"),
};
