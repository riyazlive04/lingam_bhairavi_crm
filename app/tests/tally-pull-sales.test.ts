/**
 * One-way Tally pull (v6): sales invoices, credit notes, order linking and the Live-mode lock on CRM entry.
 * Maintainer: Sirah Digital.
 * Run: npx vitest run tests/tally-pull-sales.test.ts
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import * as React from "react";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { customerOutstanding } from "@/lib/billing";
import { addDays, todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import { DEFAULT_TALLY_CONFIG, loadTallyConfig, saveTallyConfig } from "@/lib/tally/config";
import {
  CREDIT_NOTE_COLLECTION, SALES_COLLECTION, isTaxLine, mentions, pullCreditNotes, pullSalesInvoices, readTradeVoucher, snapGst,
} from "@/lib/tally/pull/sales";
import type { PullCtx, PullScope, SyncCounts } from "@/lib/tally/pull/types";
import { parseVouchers } from "@/lib/tally/pull/voucher";
import { childText, findFirst, parseXml, tallyAmount, tallyDate, xmlEscape } from "@/lib/tally/xml";
import { freshSeededDb, scalar, type TestDb } from "./integration/helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));
// the test transform compiles JSX to React.createElement, so pages need React in scope
(globalThis as { React?: typeof React }).React = React;

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

// ---------------------------------------------------------------- canned Tally XML

type L = { ledger: string; amount: number; party?: boolean; bills?: { name: string; type: string; amount: number; days?: number }[] };
type I = { item: string; qty: number; rate: number; amount?: number; gst?: number; ledger?: string };
type V = {
  guid: string; alterId: number; date: string; number: string; type?: string; party: string; gstin?: string | null; reference?: string;
  narration?: string; cancelled?: boolean; ledgers: L[]; items?: I[];
};

function vch(v: V): string {
  const sign = v.type === "Credit Note" ? -1 : 1;
  return [
    `<VOUCHER VCHTYPE="${v.type ?? "Sales"}"><GUID>${v.guid}</GUID><ALTERID>${v.alterId}</ALTERID><DATE>${tallyDate(v.date)}</DATE>`,
    `<VOUCHERTYPENAME>${v.type ?? "Sales"}</VOUCHERTYPENAME><VOUCHERNUMBER>${xmlEscape(v.number)}</VOUCHERNUMBER>`,
    v.reference ? `<REFERENCE>${xmlEscape(v.reference)}</REFERENCE>` : "",
    `<PARTYLEDGERNAME>${xmlEscape(v.party)}</PARTYLEDGERNAME>${v.gstin ? `<PARTYGSTIN>${v.gstin}</PARTYGSTIN>` : ""}`,
    v.narration ? `<NARRATION>${xmlEscape(v.narration)}</NARRATION>` : "",
    `<ISCANCELLED>${v.cancelled ? "Yes" : "No"}</ISCANCELLED>`,
    ...v.ledgers.map((l) => `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(l.ledger)}</LEDGERNAME>${l.party ? "<ISPARTYLEDGER>Yes</ISPARTYLEDGER>" : ""}<AMOUNT>${tallyAmount(l.amount)}</AMOUNT>${
      (l.bills ?? []).map((b) => `<BILLALLOCATIONS.LIST><NAME>${xmlEscape(b.name)}</NAME><BILLTYPE>${b.type}</BILLTYPE>${b.days ? `<BILLCREDITPERIOD>${b.days} Days</BILLCREDITPERIOD>` : ""}<AMOUNT>${tallyAmount(b.amount)}</AMOUNT></BILLALLOCATIONS.LIST>`).join("")
    }</ALLLEDGERENTRIES.LIST>`),
    ...(v.items ?? []).map((i) => {
      const amount = (i.amount ?? i.qty * i.rate) * sign;
      return `<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>${xmlEscape(i.item)}</STOCKITEMNAME>${i.gst != null ? `<GSTRATE>${i.gst}</GSTRATE>` : ""}<RATE>${tallyAmount(i.rate)}/Nos</RATE><AMOUNT>${tallyAmount(amount)}</AMOUNT><BILLEDQTY> ${i.qty} Nos</BILLEDQTY>${
        i.ledger ? `<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>${xmlEscape(i.ledger)}</LEDGERNAME><AMOUNT>${tallyAmount(amount)}</AMOUNT></ACCOUNTINGALLOCATIONS.LIST>` : ""
      }</ALLINVENTORYENTRIES.LIST>`;
    }),
    `</VOUCHER>`,
  ].join("");
}
const wrap = (inner: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC></DESC><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;
const one = (v: V) => parseVouchers(wrap(vch(v)))[0];

/** Accounting sales invoice: one sales ledger plus CGST / SGST (or IGST). */
function sale(o: Omit<V, "ledgers"> & { taxable: number; gst?: number; days?: number; igst?: boolean }): V {
  const tax = Math.round(o.taxable * (o.gst ?? 18)) / 100;
  const total = o.taxable + tax;
  return {
    ...o,
    ledgers: [
      { ledger: o.party, amount: -total, party: true, bills: [{ name: o.number, type: "New Ref", amount: -total, days: o.days }] },
      { ledger: "Sales GST 18%", amount: o.taxable },
      ...(o.igst ? [{ ledger: "Output IGST", amount: tax }] : [{ ledger: "Output CGST", amount: tax / 2 }, { ledger: "Output SGST", amount: tax / 2 }]),
    ],
  };
}
/** Item sales invoice: stock lines plus GST ledgers (the sales ledger sits under each line's accounting allocation). */
function itemSale(o: Omit<V, "ledgers" | "items"> & { items: I[]; days?: number }): V {
  const taxable = o.items.reduce((a, i) => a + (i.amount ?? i.qty * i.rate), 0);
  const tax = Math.round(taxable * 18) / 100;
  return {
    ...o,
    items: o.items.map((i) => ({ gst: 18, ledger: "Sales GST 18%", ...i })),
    ledgers: [
      { ledger: o.party, amount: -(taxable + tax), party: true, bills: [{ name: o.number, type: "New Ref", amount: -(taxable + tax), days: o.days }] },
      { ledger: "Output CGST", amount: tax / 2 }, { ledger: "Output SGST", amount: tax / 2 },
    ],
  };
}
function creditNote(o: Omit<V, "ledgers" | "type"> & { taxable: number; against?: string }): V {
  const tax = Math.round(o.taxable * 18) / 100;
  const total = o.taxable + tax;
  return {
    ...o, type: "Credit Note",
    ledgers: [
      { ledger: o.party, amount: total, party: true, bills: o.against ? [{ name: o.against, type: "Agst Ref", amount: total }] : [] },
      { ledger: "Sales GST 18%", amount: -o.taxable }, { ledger: "Output CGST", amount: -tax / 2 }, { ledger: "Output SGST", amount: -tax / 2 },
    ],
  };
}

/** A fake Tally that answers our two collections from the given vouchers and everything else with an empty list. */
function fakeTally(get: () => { sales?: V[]; notes?: V[] }, seen: string[] = []) {
  return async (xml: string) => {
    seen.push(xml);
    const id = childText(findFirst(parseXml(xml), "HEADER")!, "ID");
    const d = get();
    if (id === SALES_COLLECTION) return wrap((d.sales ?? []).map(vch).join(""));
    if (id === CREDIT_NOTE_COLLECTION) return wrap((d.notes ?? []).map(vch).join(""));
    return wrap("");
  };
}

const emptyCounts = (): SyncCounts => ({ pushed: {}, skipped: 0, failed: 0, pulled: { receipts: 0, applied: 0, amount: 0, alreadyIn: 0, unmatched: 0 }, pulledDocs: {}, warnings: 0, balances: null });

async function ctxFor(db: DB, send: (xml: string) => Promise<string>, o: { dryRun?: boolean; scope?: PullScope; alterIds?: PullCtx["state"]["alterIds"] } = {}): Promise<PullCtx> {
  return {
    db, cfg: await loadTallyConfig(db), send, companyState: "Tamil Nadu", dryRun: !!o.dryRun, scope: o.scope ?? "full",
    deadline: Date.now() + 120_000, today: todayIST(), counts: emptyCounts(), errors: [], plan: [], state: { alterIds: { ...(o.alterIds ?? {}) }, lastFullAt: null }, cache: new Map(),
  };
}

// ================================================================ pure reading

describe("reading Tally vouchers", () => {
  const D = "2026-11-20";
  it("accounting invoice: subtotal, GST, total, one line, bill-wise credit days", () => {
    const v = one(sale({ guid: "g", alterId: 1, date: D, number: "S/1", party: "ABC Ltd", taxable: 10000, days: 45, narration: "Supply of extinguishers" }));
    const d = readTradeVoucher(v, "sales");
    expect(d).toMatchObject({ subtotal: 10000, taxAmount: 1800, total: 11800, roundOff: 0, creditDays: 45, itemMode: false });
    expect(d.lines).toHaveLength(1);
    expect(d.lines[0]).toMatchObject({ item: null, description: "Supply of extinguishers", qty: 1, rate: 10000, amount: 10000, gstRate: 18 });
  });

  it("keeps a round off inside the total and never reads 'Sales GST 18%' as a tax ledger", () => {
    const v = one({ guid: "g", alterId: 1, date: D, number: "S/2", party: "ABC Ltd", ledgers: [
      { ledger: "ABC Ltd", amount: -11801, party: true }, { ledger: "Sales GST 18%", amount: 10000 },
      { ledger: "Output CGST", amount: 900.25 }, { ledger: "Output SGST", amount: 900.25 }, { ledger: "Round Off", amount: 0.5 },
    ] });
    expect(readTradeVoucher(v, "sales")).toMatchObject({ subtotal: 10000, taxAmount: 1800.5, roundOff: 0.5, total: 11801 });
    expect(isTaxLine("Sales GST 18%")).toBe(false);
    expect(isTaxLine("GST Sales")).toBe(false);
    expect(isTaxLine("Output CGST")).toBe(true);
    expect(isTaxLine("IGST Payable")).toBe(true);
    expect(isTaxLine("Output CGST on Sales")).toBe(true);
  });

  it("item invoice: one line per stock item with qty, rate (effective rate after a discount) and GST", () => {
    const v = one(itemSale({ guid: "g", alterId: 1, date: D, number: "S/3", party: "ABC Ltd", items: [
      { item: "ABC Extinguisher 6 Kg", qty: 4, rate: 250 }, { item: "Hose Reel Drum", qty: 1, rate: 500, amount: 450 },
    ] }));
    const d = readTradeVoucher(v, "sales");
    expect(d).toMatchObject({ subtotal: 1450, taxAmount: 261, total: 1711, itemMode: true });
    expect(d.lines.map((l) => [l.item, l.qty, l.rate, l.amount, l.gstRate])).toEqual([["ABC Extinguisher 6 Kg", 4, 250, 1000, 18], ["Hose Reel Drum", 1, 450, 450, 18]]);
  });

  it("drops a sales ledger line that only repeats the stock lines", () => {
    const base = itemSale({ guid: "g", alterId: 1, date: D, number: "S/4", party: "ABC Ltd", items: [{ item: "Pump", qty: 1, rate: 1000 }] });
    const v = one({ ...base, items: base.items!.map((i) => ({ ...i, ledger: undefined })), ledgers: [...base.ledgers, { ledger: "Sales GST 18%", amount: 1000 }] });
    const d = readTradeVoucher(v, "sales");
    expect(d.subtotal).toBe(1000);
    expect(d.lines).toHaveLength(1);
  });

  it("credit note: amounts turned positive and the bill-wise Agst Ref kept", () => {
    const v = one(creditNote({ guid: "g", alterId: 1, date: D, number: "CN/1", party: "ABC Ltd", taxable: 1000, against: "S/1" }));
    expect(readTradeVoucher(v, "credit_note")).toMatchObject({ subtotal: 1000, taxAmount: 180, total: 1180, againstRefs: [{ name: "S/1", amount: 1180 }] });
  });

  it("GST slabs and whole-token matching of order numbers", () => {
    expect([snapGst(17.9), snapGst(5.2), snapGst(0), snapGst(12.4)]).toEqual([18, 5, 0, 12]);
    expect(mentions("Supply as per Order lbe/so/2026-27/0012 dated 2 Nov", "LBE/SO/2026-27/0012")).toBe(true);
    expect(mentions("Order LBE/SO/2026-27/00123", "LBE/SO/2026-27/0012")).toBe(false);
    expect(mentions("PO/4500100031,", "PO/4500100031")).toBe(true);
    expect(mentions("anything", "")).toBe(false);
  });
});

// ================================================================ pulling into a seeded CRM

type Cust = { id: number; name: string; gstin: string | null; terms: number };
const TODAY = todayIST();
let A: Cust, B: Cust;
let order: typeof s.salesOrders.$inferSelect;
let orderLine: { id: number; itemName: string; invoicedQty: number };
let item: { id: number; name: string };

const count = (table: string, where = "true") => scalar(t.client, `SELECT count(*) FROM ${table} WHERE ${where}`);
const invByNo = async (n: string) => (await t.db.select().from(s.salesInvoices).where(eq(s.salesInvoices.number, n)))[0];

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" };
  const custOf = async (id: number): Promise<Cust> => {
    const [c] = await t.db.select({ id: s.customers.id, name: s.customers.name, gstin: s.customers.gstin, terms: s.customers.paymentTermsDays }).from(s.customers).where(eq(s.customers.id, id));
    return c;
  };
  // an order with a PO number and a line whose item name is unique (so the Tally stock item resolves to it)
  const allItems = await t.db.select({ id: s.items.id, name: s.items.name }).from(s.items).orderBy(asc(s.items.id));
  const nameCount = new Map<string, number>();
  for (const i of allItems) nameCount.set(i.name.toLowerCase(), (nameCount.get(i.name.toLowerCase()) ?? 0) + 1);
  const orders = await t.db.select().from(s.salesOrders).where(and(ne(s.salesOrders.status, "cancelled"), sql`${s.salesOrders.customerPoNumber} is not null`)).orderBy(asc(s.salesOrders.id));
  for (const o of orders) {
    const lines = await t.db.select({ id: s.salesOrderLines.id, itemId: s.salesOrderLines.itemId, invoicedQty: s.salesOrderLines.invoicedQty }).from(s.salesOrderLines)
      .where(and(eq(s.salesOrderLines.orderId, o.id), ne(s.salesOrderLines.deliveryStatus, "cancelled"))).orderBy(asc(s.salesOrderLines.sortOrder));
    const l = lines.find((x) => x.itemId && nameCount.get(allItems.find((i) => i.id === x.itemId)!.name.toLowerCase()) === 1);
    if (l) { order = o; orderLine = { id: l.id, itemName: allItems.find((i) => i.id === l.itemId)!.name, invoicedQty: Number(l.invoicedQty) }; break; }
  }
  expect(order).toBeTruthy();
  A = await custOf(order.customerId);
  const [other] = await t.db.select({ id: s.customers.id }).from(s.customers).where(ne(s.customers.id, A.id)).orderBy(asc(s.customers.id)).limit(1);
  B = await custOf(other.id);
  item = allItems.find((i) => nameCount.get(i.name.toLowerCase()) === 1 && i.name !== orderLine.itemName)!;
});
afterAll(async () => { await t?.close(); });

// the vouchers "in Tally" for the sales tests; tests edit this list like a user editing Tally
const V1 = () => sale({ guid: "t-s-1", alterId: 101, date: TODAY, number: "TT/0001", party: A.name, gstin: A.gstin, reference: order.number, narration: "Supply as per order", taxable: 10000, days: 45 });
const V2 = (qty = 3, alterId = 102) => itemSale({ guid: "t-s-2", alterId, date: TODAY, number: "TT/0002", party: B.name, gstin: B.gstin, narration: "Walk-in counter sale", items: [{ item: item.name, qty, rate: 1000 }] });
const V3 = (cancelled = false, alterId = 103) => ({
  ...itemSale({ guid: "t-s-3", alterId, date: TODAY, number: "TT/0003", party: A.name, gstin: A.gstin, narration: `Supply against PO ${order.customerPoNumber}`, items: [{ item: orderLine.itemName, qty: 1, rate: 500 }] }),
  cancelled,
});
let tally: { sales: V[]; notes: V[] } = { sales: [], notes: [] };
const send = fakeTally(() => tally);

describe("sales invoices from Tally", () => {
  it("creates invoices with amounts, GST, lines and due dates, and links the order named in the reference or the PO", async () => {
    tally = { sales: [V1(), V2(), V3()], notes: [] };
    const ctx = await ctxFor(t.db, send);
    await pullSalesInvoices(ctx);
    expect(ctx.errors.filter((e) => e.level === "error")).toEqual([]);
    expect(ctx.counts.pulledDocs?.salesInvoices).toMatchObject({ read: 3, created: 3, unlinked: 1 });

    const i1 = await invByNo("TT/0001");
    expect(i1).toMatchObject({ customerId: A.id, orderId: order.id, projectId: order.projectId, subtotal: 10000, taxAmount: 1800, total: 11800, paidAmount: 0, status: "issued", source: "tally", dueDate: addDays(TODAY, 45) });
    const l1 = await t.db.select().from(s.salesInvoiceLines).where(eq(s.salesInvoiceLines.invoiceId, i1.id));
    expect(l1).toHaveLength(1);
    expect(l1[0]).toMatchObject({ description: "Supply as per order", qty: 1, rate: 10000, amount: 10000, gstRate: 18, itemId: null });

    const i2 = await invByNo("TT/0002");
    expect(i2).toMatchObject({ customerId: B.id, orderId: null, subtotal: 3000, taxAmount: 540, total: 3540, dueDate: addDays(TODAY, B.terms) });
    const l2 = await t.db.select().from(s.salesInvoiceLines).where(eq(s.salesInvoiceLines.invoiceId, i2.id));
    expect(l2.map((l) => [l.itemId, l.qty, l.rate, l.gstRate])).toEqual([[item.id, 3, 1000, 18]]);
    // rule 6 without stock: price history and last sale rate, but no stock movement
    expect(await count("price_history", `ref_type = 'sales_invoice' AND ref_id = ${i2.id}`)).toBe(1);
    const [it2] = await t.db.select({ rate: s.items.lastSaleRate, date: s.items.lastSaleDate }).from(s.items).where(eq(s.items.id, item.id));
    expect(it2).toEqual({ rate: 1000, date: TODAY });

    const i3 = await invByNo("TT/0003");
    expect(i3.orderId).toBe(order.id);
    const [ol] = await t.db.select({ q: s.salesOrderLines.invoicedQty }).from(s.salesOrderLines).where(eq(s.salesOrderLines.id, orderLine.id));
    expect(Number(ol.q)).toBe(orderLine.invoicedQty + 1);
    const [l3] = await t.db.select().from(s.salesInvoiceLines).where(eq(s.salesInvoiceLines.invoiceId, i3.id));
    expect(l3.orderLineId).toBe(orderLine.id);

    expect(await count("tally_links", `entity_type = 'sales_invoice' AND hash = 'pulled'`)).toBe(3);
    expect(await count("stock_movements", `ref_type = 'sales_invoice'`)).toBe(0);
  });

  it("a second pull of the same vouchers changes nothing", async () => {
    const before = [await count("sales_invoices"), await count("sales_invoice_lines"), await count("price_history"), await count("audit_log")];
    const ctx = await ctxFor(t.db, send);
    await pullSalesInvoices(ctx);
    expect(ctx.counts.pulledDocs?.salesInvoices).toMatchObject({ read: 3, created: 0, updated: 0, unchanged: 3 });
    expect([await count("sales_invoices"), await count("sales_invoice_lines"), await count("price_history"), await count("audit_log")]).toEqual(before);
  });

  it("a 'changes' pull asks Tally only for vouchers above the watermark", async () => {
    const seen: string[] = [];
    const ctx = await ctxFor(t.db, fakeTally(() => ({ sales: [] }), seen), { scope: "changes", alterIds: { salesInvoices: 103 } });
    await pullSalesInvoices(ctx);
    expect(seen.join("")).toContain("$AlterID &gt; 103");
  });

  it("an edit in Tally (higher ALTERID, new amount) updates the header and lines and keeps what was received", async () => {
    const i2 = await invByNo("TT/0002");
    await t.db.update(s.salesInvoices).set({ paidAmount: 1000, status: "partially_paid" }).where(eq(s.salesInvoices.id, i2.id));
    tally = { sales: [V1(), V2(4, 110), V3()], notes: [] };
    const ctx = await ctxFor(t.db, send);
    await pullSalesInvoices(ctx);
    expect(ctx.counts.pulledDocs?.salesInvoices).toMatchObject({ updated: 1, unchanged: 2 });
    const after = await invByNo("TT/0002");
    expect(after).toMatchObject({ subtotal: 4000, taxAmount: 720, total: 4720, paidAmount: 1000, status: "partially_paid" });
    const lines = await t.db.select().from(s.salesInvoiceLines).where(eq(s.salesInvoiceLines.invoiceId, i2.id));
    expect(lines.map((l) => l.qty)).toEqual([4]);
    expect(await count("price_history", `ref_type = 'sales_invoice' AND ref_id = ${i2.id}`)).toBe(1);
    const [link] = await t.db.select().from(s.tallyLinks).where(and(eq(s.tallyLinks.entityType, "sales_invoice"), eq(s.tallyLinks.entityId, i2.id)));
    expect(link.alterId).toBe("110");
  });

  it("a cancelled voucher cancels the CRM copy and gives back the order's invoiced quantity", async () => {
    tally = { sales: [V1(), V2(4, 110), V3(true, 111)], notes: [] };
    const ctx = await ctxFor(t.db, send);
    await pullSalesInvoices(ctx);
    expect(ctx.counts.pulledDocs?.salesInvoices).toMatchObject({ cancelled: 1 });
    const i3 = await invByNo("TT/0003");
    expect(i3.status).toBe("cancelled");
    const [ol] = await t.db.select({ q: s.salesOrderLines.invoicedQty }).from(s.salesOrderLines).where(eq(s.salesOrderLines.id, orderLine.id));
    expect(Number(ol.q)).toBe(orderLine.invoicedQty);
    expect(await count("price_history", `ref_type = 'sales_invoice' AND ref_id = ${i3.id}`)).toBe(0);
  });

  it("a preview reads and plans but writes nothing", async () => {
    const tables = ["sales_invoices", "sales_invoice_lines", "tally_links", "price_history", "audit_log", "customers", "items"];
    const before = await Promise.all(tables.map((x) => count(x)));
    const i1Before = await invByNo("TT/0001");
    tally = {
      sales: [{ ...V1(), alterId: 120, ledgers: sale({ ...V1(), taxable: 12000 }).ledgers }, V2(4, 110), V3(true, 111),
        sale({ guid: "t-s-4", alterId: 121, date: TODAY, number: "TT/0004", party: "Brand New Customer Pvt Ltd", taxable: 500 })],
      notes: [],
    };
    const ctx = await ctxFor(t.db, send, { dryRun: true });
    await pullSalesInvoices(ctx);
    expect(ctx.counts.pulledDocs?.salesInvoices).toMatchObject({ created: 1, updated: 1 });
    expect(ctx.plan.map((p) => p.action)).toEqual(expect.arrayContaining(["pull_create", "pull_update"]));
    expect(await Promise.all(tables.map((x) => count(x)))).toEqual(before);
    expect((await invByNo("TT/0001")).total).toBe(i1Before.total);
    tally = { sales: [V1(), V2(4, 110), V3(true, 111)], notes: [] };
  });

  it("an invoice already typed in the CRM with the same number is linked, not duplicated; a clash with another customer is skipped", async () => {
    const [crm] = await t.db.select().from(s.salesInvoices).where(and(eq(s.salesInvoices.source, "crm"), eq(s.salesInvoices.status, "issued"), sql`${s.salesInvoices.orderId} is not null`)).orderBy(asc(s.salesInvoices.id)).limit(1);
    const [c] = await t.db.select().from(s.customers).where(eq(s.customers.id, crm.customerId));
    const linesBefore = await count("sales_invoice_lines", `invoice_id = ${crm.id}`);
    const [other] = await t.db.select().from(s.salesInvoices).where(and(ne(s.salesInvoices.customerId, crm.customerId), eq(s.salesInvoices.source, "crm"))).limit(1);
    const tax = Number(crm.taxAmount);
    const same: V = {
      guid: "t-s-5", alterId: 130, date: crm.invoiceDate, number: crm.number, party: c.name, gstin: c.gstin, ledgers: [
        { ledger: c.name, amount: -Number(crm.total), party: true }, { ledger: "Sales GST 18%", amount: Number(crm.subtotal) },
        { ledger: "Output CGST", amount: tax / 2 }, { ledger: "Output SGST", amount: tax / 2 },
      ],
    };
    const clash = sale({ guid: "t-s-6", alterId: 131, date: TODAY, number: other.number, party: c.name, gstin: c.gstin, taxable: 100 });
    tally = { sales: [V1(), V2(4, 110), V3(true, 111), same, clash], notes: [] };
    const ctx = await ctxFor(t.db, send);
    await pullSalesInvoices(ctx);
    expect(ctx.counts.pulledDocs?.salesInvoices).toMatchObject({ created: 0, updated: 1 });
    expect(await count("sales_invoices", `number = '${crm.number}'`)).toBe(1);
    const after = await invByNo(crm.number);
    expect(after).toMatchObject({ id: crm.id, source: "tally", orderId: crm.orderId, paidAmount: crm.paidAmount });
    expect(await count("sales_invoice_lines", `invoice_id = ${crm.id}`)).toBe(linesBefore);
    expect(await count("tally_links", `entity_type = 'sales_invoice' AND entity_id = ${crm.id} AND tally_guid = 't-s-5'`)).toBe(1);
    expect(ctx.errors.some((e) => e.level === "warning" && e.message.includes(other.number))).toBe(true);
    expect((await invByNo(other.number)).source).toBe("crm");
  });

  it("a full pull cancels a Tally invoice that is gone from Tally, but never on an empty answer", async () => {
    tally = { sales: [V1(), V2(4, 110), V3(true, 111)], notes: [] };
    const empty = await ctxFor(t.db, fakeTally(() => ({ sales: [] })));
    await pullSalesInvoices(empty);
    expect(empty.counts.pulledDocs?.salesInvoices?.cancelled ?? 0).toBe(0);
    expect(empty.errors.some((e) => e.message.includes("returned no sales invoices"))).toBe(true);

    // TT/0002 deleted in Tally (and the CRM-typed invoice adopted above is gone too)
    tally = { sales: [V1(), V3(true, 111)], notes: [] };
    const ctx = await ctxFor(t.db, send);
    await pullSalesInvoices(ctx);
    expect((await invByNo("TT/0002")).status).toBe("cancelled");
    // it had money received against it in the CRM: cancelled anyway, with a warning to check it
    expect(ctx.errors.some((e) => e.level === "warning" && e.label.includes("TT/0002"))).toBe(true);
    expect((await invByNo("TT/0001")).status).toBe("issued");
  });
});

describe("credit notes from Tally", () => {
  const CN1 = (cancelled = false, alterId = 201) => ({
    ...creditNote({ guid: "t-cn-1", alterId, date: TODAY, number: "TT/CN/0001", party: A.name, gstin: A.gstin, taxable: 1000, against: "TT/0001", narration: "Rate difference" }),
    cancelled,
  });
  let netBefore = 0;
  const netDueOfA = async () => (await customerOutstanding(t.db)).find((r) => r.partyId === A.id)?.netDue ?? 0;

  it("posts the credit note, ties it to the invoice in its Agst Ref and lowers what the customer owes", async () => {
    netBefore = await netDueOfA();
    tally = { sales: [V1(), V3(true, 111)], notes: [CN1()] };
    const ctx = await ctxFor(t.db, send);
    await pullCreditNotes(ctx);
    expect(ctx.counts.pulledDocs?.creditNotes).toMatchObject({ read: 1, created: 1, unlinked: 0 });
    const i1 = await invByNo("TT/0001");
    const [cn] = await t.db.select().from(s.salesReturns).where(eq(s.salesReturns.number, "TT/CN/0001"));
    expect(cn).toMatchObject({ customerId: A.id, status: "posted", source: "tally", salesInvoiceId: i1.id, orderId: i1.orderId, subtotal: 1000, taxAmount: 180, total: 1180, adjustedAmount: 1180 });
    const lines = await t.db.select().from(s.salesReturnLines).where(eq(s.salesReturnLines.returnId, cn.id));
    expect(lines.every((l) => l.restock === false)).toBe(true);
    expect(i1).toMatchObject({ paidAmount: 1180, status: "partially_paid" });
    expect(await netDueOfA()).toBeCloseTo(netBefore - 1180, 2);
    expect(await count("stock_movements", `ref_type = 'sales_return' AND ref_id = ${cn.id}`)).toBe(0);
    expect(await count("audit_log", `action = 'credit_adjust' AND entity_type = 'sales_invoice' AND entity_id = ${i1.id}`)).toBe(1);
  });

  it("a second pull changes nothing", async () => {
    const ctx = await ctxFor(t.db, send);
    await pullCreditNotes(ctx);
    expect(ctx.counts.pulledDocs?.creditNotes).toMatchObject({ created: 0, updated: 0, unchanged: 1 });
    expect((await invByNo("TT/0001")).paidAmount).toBe(1180);
  });

  it("a cancelled credit note takes its adjustment off the invoice again", async () => {
    tally = { sales: [V1(), V3(true, 111)], notes: [CN1(true, 202)] };
    const ctx = await ctxFor(t.db, send);
    await pullCreditNotes(ctx);
    expect(ctx.counts.pulledDocs?.creditNotes).toMatchObject({ cancelled: 1 });
    const [cn] = await t.db.select().from(s.salesReturns).where(eq(s.salesReturns.number, "TT/CN/0001"));
    expect(cn).toMatchObject({ status: "cancelled", adjustedAmount: 0 });
    expect(await invByNo("TT/0001")).toMatchObject({ paidAmount: 0, status: "issued" });
    expect(await netDueOfA()).toBeCloseTo(netBefore, 2);
  });
});

// ================================================================ demo simulator, end to end

describe("the demo Tally (simulator) through runTallySync", () => {
  it("brings in the sample invoices and credit note once; the next runs change nothing", async () => {
    const { runTallySync } = await import("@/lib/tally/sync");
    const t2 = await freshSeededDb();
    try {
      const first = await runTallySync(t2.db, { trigger: "manual" });
      expect(first.counts.scope).toBe("full");
      expect(first.counts.pulledDocs?.salesInvoices).toMatchObject({ created: 3, unlinked: 1 });
      expect(first.counts.pulledDocs?.creditNotes).toMatchObject({ created: 1 });
      const byNo = async (n: string) => (await t2.db.select().from(s.salesInvoices).where(eq(s.salesInvoices.number, n)))[0];
      const [s1, s2, s3] = [await byNo("TLY/S/0001"), await byNo("TLY/S/0002"), await byNo("TLY/S/0003")];
      expect(s1.orderId).not.toBeNull();
      expect(s2.orderId).toBeNull();
      expect(s3.orderId).toBe(s1.orderId);
      expect(await t2.db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(s.salesInvoiceLines).where(and(eq(s.salesInvoiceLines.invoiceId, s3.id), sql`${s.salesInvoiceLines.itemId} is not null`))).toEqual([{ n: 1 }]);
      const [cn] = await t2.db.select().from(s.salesReturns).where(eq(s.salesReturns.number, "TLY/CN/0001"));
      expect(cn).toMatchObject({ salesInvoiceId: s2.id, status: "posted", source: "tally" });

      const changes = await runTallySync(t2.db, { trigger: "manual" });
      expect(changes.counts.scope).toBe("changes");
      expect(changes.counts.pulledDocs?.salesInvoices?.read ?? 0).toBe(0);
      expect(changes.counts.pulledDocs?.creditNotes?.read ?? 0).toBe(0);

      const full = await runTallySync(t2.db, { trigger: "manual", scope: "full" });
      expect(full.counts.pulledDocs?.salesInvoices).toMatchObject({ read: 3, created: 0, updated: 0, cancelled: 0, unchanged: 3 });
      expect(full.counts.pulledDocs?.creditNotes).toMatchObject({ read: 1, created: 0, unchanged: 1 });

      const preview = await runTallySync(t2.db, { trigger: "preview", scope: "full" });
      expect(preview.counts.pulledDocs?.salesInvoices).toMatchObject({ created: 0, updated: 0 });
      expect(await t2.db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(s.salesInvoices).where(eq(s.salesInvoices.source, "tally"))).toEqual([{ n: 3 }]);
    } finally {
      await t2.close();
    }
  });
});

// ================================================================ who may enter invoices and receipts

describe("CRM entry when Tally owns invoices and receipts", () => {
  const actions = () => import("@/app/(app)/billing/actions");
  const invoiceForm = () => {
    const f = new FormData();
    f.set("customerId", String(B.id));
    f.set("invoiceDate", TODAY);
    f.set("lines", JSON.stringify([{ orderLineId: null, itemId: null, description: "Service charges", qty: 1, rate: 1000, gstRate: 18 }]));
    return f;
  };

  it("demo mode keeps the CRM's own invoicing working, but an invoice from Tally is never cancelled in the CRM", async () => {
    const { createInvoice, cancelInvoice } = await actions();
    expect(await redirectOf(createInvoice(invoiceForm()))).toMatch(/^\/billing\/invoices\/\d+\?ok=Invoice .* issued$/);
    const i1 = await invByNo("TT/0001");
    const f = new FormData();
    f.set("invoiceId", String(i1.id));
    expect(await redirectOf(cancelInvoice(f))).toContain("came from Tally");
    expect((await invByNo("TT/0001")).status).toBe("issued");
  });

  it("live mode refuses new invoices, receipts, advances and vendor payments", async () => {
    await saveTallyConfig(t.db, { ...DEFAULT_TALLY_CONFIG, enabled: true, mode: "live", url: "https://tally.example.com", company: "X" });
    const { createInvoice, recordPayment, recordAdvance, applyAdvance, recordVendorPayment } = await actions();
    const [invoicesBefore, paymentsBefore] = [await count("sales_invoices"), await count("payments")];
    expect(await redirectOf(createInvoice(invoiceForm()))).toContain("Sales invoices come from Tally");
    expect(await count("sales_invoices")).toBe(invoicesBefore);

    const i1 = await invByNo("TT/0001");
    const pay = new FormData();
    for (const [k, v] of Object.entries({ invoiceId: i1.id, amount: 100, date: TODAY, mode: "bank" })) pay.set(k, String(v));
    expect(await redirectOf(recordPayment(pay))).toContain("Customer receipts come from Tally");
    const adv = new FormData();
    for (const [k, v] of Object.entries({ customerId: A.id, amount: 100, date: TODAY, mode: "bank" })) adv.set(k, String(v));
    expect(await redirectOf(recordAdvance(adv))).toContain("Customer receipts come from Tally");
    const apply = new FormData();
    for (const [k, v] of Object.entries({ paymentId: 1, invoiceId: i1.id, amount: 100 })) apply.set(k, String(v));
    expect(await redirectOf(applyAdvance(apply))).toContain("Customer receipts come from Tally");
    const out = new FormData();
    for (const [k, v] of Object.entries({ purchaseInvoiceId: 1, amount: 100, date: TODAY, mode: "bank" })) out.set(k, String(v));
    expect(await redirectOf(recordVendorPayment(out))).toContain("Vendor payments come from Tally");
    expect(await count("payments")).toBe(paymentsBefore);

    const { default: NewInvoicePage } = await import("@/app/(app)/billing/invoices/new/page");
    expect(await redirectOf(NewInvoicePage({ searchParams: Promise.resolve({}) }))).toContain("/billing/invoices?err=Sales invoices come from Tally");
  });

  it("links an unlinked Tally invoice to one of its customer's orders from the Unlinked page", async () => {
    const { linkTallyInvoiceAction } = await import("@/app/(app)/integrations/tally/unlinked/actions");
    // a fresh Tally invoice for customer A that names no order
    tally = { sales: [sale({ guid: "t-s-7", alterId: 140, date: TODAY, number: "TT/0007", party: A.name, gstin: A.gstin, narration: "Extra supply", taxable: 2000 })], notes: [] };
    const ctx = await ctxFor(t.db, send, { scope: "changes" });
    await pullSalesInvoices(ctx);
    const inv = await invByNo("TT/0007");
    expect(inv.orderId).toBeNull();
    const wrongOrder = (await t.db.select().from(s.salesOrders).where(ne(s.salesOrders.customerId, A.id)).limit(1))[0];
    const f = new FormData();
    f.set("invoiceId", String(inv.id));
    f.set("orderId", String(wrongOrder.id));
    expect(await redirectOf(linkTallyInvoiceAction(f))).toContain("different customer");
    f.set("orderId", String(order.id));
    expect(await redirectOf(linkTallyInvoiceAction(f))).toContain(`linked to order ${order.number}`);
    expect(await invByNo("TT/0007")).toMatchObject({ orderId: order.id, projectId: order.projectId });
    // the link survives the next full pull
    const again = await ctxFor(t.db, send);
    await pullSalesInvoices(again);
    expect((await invByNo("TT/0007")).orderId).toBe(order.id);
  });
});
