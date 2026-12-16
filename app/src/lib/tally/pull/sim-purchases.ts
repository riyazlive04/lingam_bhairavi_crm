/**
 * Demo-mode Tally answers for the purchases pull, keyed by collection id. Maintainer: Sirah Digital.
 *
 * Built from the seeded CRM data so the demo has something to bring in, and deterministic (fixed GUIDs and ALTERIDs;
 * dates and amounts come from stored values the pull itself never changes), so pulling twice changes nothing:
 *   - purchase bills: SIM/TB/101 from the first vendor with a GSTIN (5 units of one of its items, bill-wise with
 *     45 days credit) and SIM/TB/102 against the first open vendor PO (1 unit of the PO's first line plus a freight
 *     ledger line, the PO number in the narration);
 *   - debit note TDN-0001: 1 unit of SIM/TB/101 sent back, bill-wise against that bill;
 *   - vendor payments: TP-0001, a part payment of SIM/TB/101 (bill-wise) from the bank, and TP-0002, an electricity
 *     bill paid in cash (not a vendor, so the pull skips it).
 * A "$AlterID > n" filter in the request (the "changes" scope) and the request's date range are honoured.
 */
import "server-only";
import { and, asc, eq, isNotNull, ne, notInArray } from "drizzle-orm";
import type { DB } from "@/db";
import { items, purchaseOrderLines, purchaseOrders, tallyLinks, vendorItems, vendors } from "@/db/schema";
import { round2, todayIST } from "@/lib/format";
import { findAll, findFirst, fromTallyDate, isValidGstin, tallyAmount, tallyDate, xmlEscape, type XNode } from "../xml";
import { DEBIT_NOTES_COLLECTION, GENERAL_ITEM_CODE, PURCHASES_COLLECTION, VENDOR_PAYMENTS_COLLECTION } from "./purchases";
import type { SimHandler } from "./sim-registry";
import { simWrap } from "./sim-wrap";

type Vch = { alterId: number; date: string; xml: string };
type SimItem = { name: string; uom: string; hsn: string | null; gstRate: number };
type SimParty = { name: string; gstin: string | null };

const yn = (b: boolean) => (b ? "Yes" : "No");
const COMPANY_STATE_CODE = "33"; // Tamil Nadu: CGST + SGST for vendors in the state, IGST otherwise

function bill(name: string, type: string, amount: number, creditDays?: number) {
  return `<BILLALLOCATIONS.LIST><NAME>${xmlEscape(name)}</NAME><BILLTYPE>${type}</BILLTYPE>${creditDays ? `<BILLCREDITPERIOD>${creditDays} Days</BILLCREDITPERIOD>` : ""}<AMOUNT>${tallyAmount(amount)}</AMOUNT></BILLALLOCATIONS.LIST>`;
}

/** One ledger line. Tally sign: debit negative (ISDEEMEDPOSITIVE Yes), credit positive. */
function ledger(name: string, amount: number, o: { party?: boolean; bills?: string } = {}) {
  return `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(name)}</LEDGERNAME><ISDEEMEDPOSITIVE>${yn(amount < 0)}</ISDEEMEDPOSITIVE><ISPARTYLEDGER>${yn(!!o.party)}</ISPARTYLEDGER><AMOUNT>${tallyAmount(amount)}</AMOUNT>${o.bills ?? ""}</ALLLEDGERENTRIES.LIST>`;
}

function stock(it: SimItem, qty: number, rate: number, amount: number, alloc: string) {
  return [
    `<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>${xmlEscape(it.name)}</STOCKITEMNAME><ISDEEMEDPOSITIVE>${yn(amount < 0)}</ISDEEMEDPOSITIVE>`,
    `<RATE>${rate.toFixed(2)}/${xmlEscape(it.uom)}</RATE><AMOUNT>${tallyAmount(amount)}</AMOUNT>`,
    `<ACTUALQTY> ${qty} ${xmlEscape(it.uom)}</ACTUALQTY><BILLEDQTY> ${qty} ${xmlEscape(it.uom)}</BILLEDQTY>`,
    it.hsn ? `<GSTHSNNAME>${xmlEscape(it.hsn)}</GSTHSNNAME>` : "", `<GSTRATE>${it.gstRate}</GSTRATE>`,
    `<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>${xmlEscape(alloc)}</LEDGERNAME><AMOUNT>${tallyAmount(amount)}</AMOUNT></ACCOUNTINGALLOCATIONS.LIST>`,
    `</ALLINVENTORYENTRIES.LIST>`,
  ].join("");
}

function voucher(o: { guid: string; alterId: number; date: string; type: string; number: string; reference?: string; party: SimParty | string; narration: string; body: string }): Vch {
  const party = typeof o.party === "string" ? { name: o.party, gstin: null } : o.party;
  const xml = [
    `<VOUCHER REMOTEID="${o.guid}" VCHTYPE="${xmlEscape(o.type)}" ACTION="Create">`,
    `<GUID>${o.guid}</GUID><MASTERID>${o.alterId}</MASTERID><ALTERID>${o.alterId}</ALTERID>`,
    `<DATE>${tallyDate(o.date)}</DATE><VOUCHERTYPENAME>${xmlEscape(o.type)}</VOUCHERTYPENAME><VOUCHERNUMBER>${xmlEscape(o.number)}</VOUCHERNUMBER>`,
    o.reference ? `<REFERENCE>${xmlEscape(o.reference)}</REFERENCE><REFERENCEDATE>${tallyDate(o.date)}</REFERENCEDATE>` : "",
    `<PARTYLEDGERNAME>${xmlEscape(party.name)}</PARTYLEDGERNAME>`, party.gstin ? `<PARTYGSTIN>${xmlEscape(party.gstin)}</PARTYGSTIN>` : "",
    `<NARRATION>${xmlEscape(o.narration)}</NARRATION><ISCANCELLED>No</ISCANCELLED>`,
    o.body,
    `</VOUCHER>`,
  ].join("");
  return { alterId: o.alterId, date: o.date, xml };
}

/** GST ledger lines for a taxable value (sign as the voucher needs), split by the vendor's state, plus round-off to the rupee. */
function taxLines(party: SimParty, taxable: number, gstRate: number, sign: 1 | -1) {
  const tax = round2((taxable * gstRate) / 100);
  const total = Math.round(taxable + tax);
  const roundOff = round2(total - taxable - tax);
  const intra = !party.gstin || party.gstin.slice(0, 2) === COMPANY_STATE_CODE;
  const cgst = round2(tax / 2);
  const xml = (intra ? ledger("Input CGST", sign * cgst) + ledger("Input SGST", sign * round2(tax - cgst)) : ledger("Input IGST", sign * tax))
    + (Math.abs(roundOff) > 0.001 ? ledger("Round Off", sign * roundOff) : "");
  return { total, xml };
}

async function tallyName(db: DB, entityType: "vendor" | "item", id: number, fallback: string): Promise<string> {
  const [l] = await db.select({ name: tallyLinks.tallyName }).from(tallyLinks).where(and(eq(tallyLinks.entityType, entityType), eq(tallyLinks.entityId, id))).limit(1);
  return l?.name || fallback;
}

async function simItem(db: DB, id: number): Promise<(SimItem & { rate: number }) | null> {
  const [it] = await db.select().from(items).where(eq(items.id, id)).limit(1);
  if (!it) return null;
  return { name: await tallyName(db, "item", it.id, it.name), uom: it.uom || "Nos", hsn: it.hsn, gstRate: Number(it.gstRate ?? 18), rate: Math.round(Number(it.listPrice ?? 0)) || 1000 };
}

const clamp = (d: string, from: string, to: string) => (d < from ? from : d > to ? to : d);

/** All sample vouchers, from the seeded vendors, items and POs (none when the database has no vendor). */
async function samples(db: DB, root: XNode): Promise<{ purchases: Vch[]; debitNotes: Vch[]; payments: Vch[] }> {
  const out = { purchases: [] as Vch[], debitNotes: [] as Vch[], payments: [] as Vch[] };
  const to = fromTallyDate(findFirst(root, "SVTODATE")?.text) ?? todayIST();
  const from = fromTallyDate(findFirst(root, "SVFROMDATE")?.text) ?? to;
  if (from > to) return out;

  // bill 1: an item the first GST-registered vendor supplies
  const [v] = await db.select().from(vendors).where(and(eq(vendors.active, true), isNotNull(vendors.gstin), ne(vendors.gstin, ""))).orderBy(asc(vendors.id)).limit(1);
  if (v) {
    const party: SimParty = { name: await tallyName(db, "vendor", v.id, v.name), gstin: v.gstin && isValidGstin(v.gstin) ? v.gstin : null };
    // a stable date: the day the vendor was added, kept inside the requested window
    const date = clamp(new Date(v.createdAt).toISOString().slice(0, 10), from, to);
    const [vi] = await db.select({ itemId: vendorItems.itemId }).from(vendorItems).innerJoin(items, eq(items.id, vendorItems.itemId))
      .where(and(eq(vendorItems.vendorId, v.id), eq(items.active, true))).orderBy(asc(vendorItems.itemId)).limit(1);
    const [any] = vi ? [] : await db.select({ itemId: items.id }).from(items).where(and(eq(items.active, true), ne(items.code, GENERAL_ITEM_CODE))).orderBy(asc(items.id)).limit(1);
    const it = await simItem(db, (vi ?? any)?.itemId ?? 0);
    if (it) {
      const qty = 5, amount = round2(qty * it.rate);
      const t = taxLines(party, amount, it.gstRate, -1);
      out.purchases.push(voucher({
        guid: "sim-pur-1", alterId: 9001, date, type: "Purchase", number: "TP-1001", reference: "SIM/TB/101", party,
        narration: "Stock replenishment, entered in Tally by accounts",
        body: ledger(party.name, t.total, { party: true, bills: bill("SIM/TB/101", "New Ref", t.total, 45) }) + t.xml + stock(it, qty, it.rate, -amount, "Purchase GST 18%"),
      }));
      // debit note: 1 unit sent back against SIM/TB/101
      const back = round2(it.rate);
      const d = taxLines(party, back, it.gstRate, 1);
      out.debitNotes.push(voucher({
        guid: "sim-dn-1", alterId: 9101, date, type: "Debit Note", number: "TDN-0001", reference: "SIM/TB/101", party,
        narration: "1 unit damaged in transit, sent back",
        body: ledger(party.name, -d.total, { party: true, bills: bill("SIM/TB/101", "Agst Ref", d.total) }) + d.xml + stock(it, 1, it.rate, back, "Purchase GST 18%"),
      }));
      // part payment of SIM/TB/101 from the bank
      const paid = Math.max(100, Math.floor((t.total * 0.5) / 100) * 100);
      out.payments.push(voucher({
        guid: "sim-pay-1", alterId: 9201, date, type: "Payment", number: "TP-0001", party,
        narration: "NEFT part payment",
        body: ledger(party.name, -paid, { party: true, bills: bill("SIM/TB/101", "Agst Ref", paid) }) + ledger("HDFC Bank CA", paid),
      }));
      // an expense paid in cash: not a vendor, the pull skips it
      out.payments.push(voucher({
        guid: "sim-pay-2", alterId: 9202, date, type: "Payment", number: "TP-0002", party: "Cash",
        narration: "Electricity bill for the godown",
        body: ledger("Electricity Charges", -2360) + ledger("Cash", 2360),
      }));
    }
  }

  // bill 2: against the first vendor PO that was sent (its number in the narration)
  const [po] = await db.select().from(purchaseOrders).where(notInArray(purchaseOrders.status, ["draft", "cancelled"])).orderBy(asc(purchaseOrders.id)).limit(1);
  if (po) {
    const [pv] = await db.select().from(vendors).where(eq(vendors.id, po.vendorId)).limit(1);
    const [pl] = await db.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.poId, po.id)).orderBy(asc(purchaseOrderLines.sortOrder), asc(purchaseOrderLines.id)).limit(1);
    const it = pl ? await simItem(db, pl.itemId) : null;
    if (pv && pl && it) {
      const party: SimParty = { name: await tallyName(db, "vendor", pv.id, pv.name), gstin: pv.gstin && isValidGstin(pv.gstin) ? pv.gstin : null };
      const rate = round2(Number(pl.rate)) || it.rate, freight = 250;
      const t = taxLines(party, round2(rate + freight), it.gstRate, -1);
      out.purchases.push(voucher({
        guid: "sim-pur-2", alterId: 9002, date: clamp(po.poDate, from, to), type: "Purchase", number: "TP-1002", reference: "SIM/TB/102", party,
        narration: `Material received against ${po.number}`,
        body: ledger(party.name, t.total, { party: true }) + t.xml + stock(it, 1, rate, -rate, "Purchase GST 18%") + ledger("Freight Inward", -freight),
      }));
    }
  }
  return out;
}

/** "$$IsPurchase:$VoucherTypeName AND $AlterID > 9001" -> 9001 (0 when the request has no ALTERID filter). */
function alterIdAbove(root: XNode): number {
  for (const s of findAll(root, "SYSTEM")) {
    const m = /\$AlterID\s*>\s*(\d+)/i.exec(s.text);
    if (m) return Number(m[1]);
  }
  return 0;
}

function handler(pick: (s: Awaited<ReturnType<typeof samples>>) => Vch[]): SimHandler {
  return async (db, root) => {
    const above = alterIdAbove(root);
    const to = fromTallyDate(findFirst(root, "SVTODATE")?.text) ?? todayIST();
    const from = fromTallyDate(findFirst(root, "SVFROMDATE")?.text) ?? to;
    const list = pick(await samples(db, root)).filter((v) => v.alterId > above && v.date >= from && v.date <= to);
    return simWrap(list.map((v) => v.xml).join(""));
  };
}

export const purchasesSimHandlers: Record<string, SimHandler> = {
  [PURCHASES_COLLECTION]: handler((s) => s.purchases),
  [DEBIT_NOTES_COLLECTION]: handler((s) => s.debitNotes),
  [VENDOR_PAYMENTS_COLLECTION]: handler((s) => s.payments),
};
