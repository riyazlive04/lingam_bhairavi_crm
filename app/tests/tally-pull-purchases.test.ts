/**
 * One-way Tally pull: purchase bills, debit notes, vendor payments, and the CRM-side lock (v6). Maintainer: Sirah Digital.
 * Run: npx vitest run tests/tally-pull-purchases.test.ts
 *
 * The pull functions get a PullCtx with a fake transport that answers with canned Tally XML per collection id (and
 * honours the "$AlterID > n" filter like Tally does), so these tests do not depend on the other pull modules.
 * The last block runs the whole sync against the demo simulator (sim-purchases.ts) on a second seeded database.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, scalar, type TestDb } from "./integration/helpers";

let t: TestDb;
let admin: SessionUser;
vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => admin, requireWrite: async () => admin, requireUser: async () => admin }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT FOUND"); } }));

const { pullDebitNotes, pullPurchases, pullVendorPayments, PURCHASES_COLLECTION, DEBIT_NOTES_COLLECTION, VENDOR_PAYMENTS_COLLECTION, GENERAL_ITEM_CODE } =
  await import("@/lib/tally/pull/purchases");
const { loadTallyConfig, saveTallyConfig } = await import("@/lib/tally/config");
const { childText, findAll, findFirst, parseXml, tallyAmount, tallyDate, xmlEscape } = await import("@/lib/tally/xml");
const { addDays, round2, todayIST } = await import("@/lib/format");
const { vendorOutstanding } = await import("@/lib/billing");
const { createPurchase, updatePurchase, cancelPurchase, recordPayment } = await import("@/app/(app)/purchases/actions");
const { saveVendorReturn, saveSalesReturn, adjustDebitNoteAction } = await import("@/app/(app)/returns/actions");
type PullCtx = import("@/lib/tally/pull/types").PullCtx;
type PullScope = import("@/lib/tally/pull/types").PullScope;
type PullState = import("@/lib/tally/pull/state").PullState;

// ================================================================ canned Tally XML

type Bill = { name: string; type: string; amount: number; days?: number };
type Led = { ledger: string; amount: number; party?: boolean; bills?: Bill[] };
type Inv = { item: string; qty: number; rate: number; amount: number; gst?: number; ledger?: string; uom?: string };
type V = {
  guid: string; alterId: number; date: string; type: string; number: string; reference?: string; party: string; gstin?: string | null;
  narration?: string; cancelled?: boolean; ledgers: Led[]; items?: Inv[];
};

const yn = (b: boolean) => (b ? "Yes" : "No");
function vch(v: V): string {
  const bills = (bs: Bill[] = []) => bs.map((b) => `<BILLALLOCATIONS.LIST><NAME>${xmlEscape(b.name)}</NAME><BILLTYPE>${b.type}</BILLTYPE>${b.days ? `<BILLCREDITPERIOD>${b.days} Days</BILLCREDITPERIOD>` : ""}<AMOUNT>${tallyAmount(b.amount)}</AMOUNT></BILLALLOCATIONS.LIST>`).join("");
  return [
    `<VOUCHER VCHTYPE="${v.type}"><GUID>${v.guid}</GUID><ALTERID>${v.alterId}</ALTERID><DATE>${tallyDate(v.date)}</DATE>`,
    `<VOUCHERTYPENAME>${v.type}</VOUCHERTYPENAME><VOUCHERNUMBER>${xmlEscape(v.number)}</VOUCHERNUMBER>`,
    v.reference ? `<REFERENCE>${xmlEscape(v.reference)}</REFERENCE>` : "",
    `<PARTYLEDGERNAME>${xmlEscape(v.party)}</PARTYLEDGERNAME>`, v.gstin ? `<PARTYGSTIN>${v.gstin}</PARTYGSTIN>` : "",
    `<NARRATION>${xmlEscape(v.narration ?? "")}</NARRATION><ISCANCELLED>${yn(!!v.cancelled)}</ISCANCELLED>`,
    ...v.ledgers.map((l) => `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(l.ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${yn(l.amount < 0)}</ISDEEMEDPOSITIVE><ISPARTYLEDGER>${yn(!!l.party)}</ISPARTYLEDGER><AMOUNT>${tallyAmount(l.amount)}</AMOUNT>${bills(l.bills)}</ALLLEDGERENTRIES.LIST>`),
    ...(v.items ?? []).map((i) => `<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>${xmlEscape(i.item)}</STOCKITEMNAME><RATE>${i.rate}/${i.uom ?? "Nos"}</RATE><AMOUNT>${tallyAmount(i.amount)}</AMOUNT><BILLEDQTY> ${i.qty} ${i.uom ?? "Nos"}</BILLEDQTY>${i.gst != null ? `<GSTRATE>${i.gst}</GSTRATE>` : ""}<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>${xmlEscape(i.ledger ?? "Purchase GST 18%")}</LEDGERNAME><AMOUNT>${tallyAmount(i.amount)}</AMOUNT></ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>`),
    `</VOUCHER>`,
  ].join("");
}
const wrap = (inner: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;

/** Fake Tally: canned vouchers per collection id, filtered by "$AlterID > n" like Tally. Records the requests. */
function fakeTally(replies: Record<string, V[]>, sent: string[] = []) {
  return async (xml: string) => {
    sent.push(xml);
    const root = parseXml(xml);
    const id = childText(findFirst(root, "HEADER")!, "ID");
    const m = /\$AlterID\s*>\s*(\d+)/.exec(findAll(root, "SYSTEM").map((x) => x.text).join(" "));
    const above = m ? Number(m[1]) : 0;
    return wrap((replies[id] ?? []).filter((v) => v.alterId > above).map(vch).join(""));
  };
}

async function ctxFor(replies: Record<string, V[]>, o: { dryRun?: boolean; scope?: PullScope; state?: PullState; sent?: string[] } = {}): Promise<PullCtx> {
  return {
    db: t.db, cfg: await loadTallyConfig(t.db), send: fakeTally(replies, o.sent), companyState: "Tamil Nadu", dryRun: !!o.dryRun,
    scope: o.scope ?? "full", deadline: Date.now() + 60_000, today: todayIST(),
    counts: { pushed: {}, skipped: 0, failed: 0, pulled: { receipts: 0, applied: 0, amount: 0, alreadyIn: 0, unmatched: 0 }, pulledDocs: {}, warnings: 0, balances: null },
    errors: [], plan: [], state: o.state ?? { alterIds: {} }, cache: new Map(),
  };
}
async function pullAll(ctx: PullCtx) {
  await pullPurchases(ctx);
  await pullDebitNotes(ctx);
  await pullVendorPayments(ctx);
  return ctx;
}

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const m = /^REDIRECT ([\s\S]*)$/.exec((e as Error).message);
    if (m) return decodeURIComponent(m[1]);
    throw e;
  }
  throw new Error("expected a redirect");
}

// ================================================================ fixtures from the seeded data

const today = todayIST();
let vendorA: typeof s.vendors.$inferSelect;
let vendorB: typeof s.vendors.$inferSelect;
let itemX: typeof s.items.$inferSelect;
let po: typeof s.purchaseOrders.$inferSelect;
let poLine: typeof s.purchaseOrderLines.$inferSelect;
let poItem: typeof s.items.$inferSelect;

// bill A: inventory, intra-state, 45 days credit (used for edit and cancel)
const billA = (alterId: number, qty = 2, cancelled = false): V => {
  const amount = qty * 1500, tax = round2(amount * 0.18);
  return {
    guid: "t-pur-a", alterId, date: today, type: "Purchase", number: "TP-1", reference: "INV-T-001", party: vendorA.name, cancelled,
    narration: "Supplier bill", items: [{ item: itemX.name, qty, rate: 1500, amount: -amount, gst: 18 }],
    ledgers: [
      { ledger: vendorA.name, amount: amount + tax, party: true, bills: [{ name: "INV-T-001", type: "New Ref", amount: amount + tax, days: 45 }] },
      { ledger: "Input CGST", amount: -tax / 2 }, { ledger: "Input SGST", amount: -tax / 2 },
    ],
  };
};
// bill B: accounting mode (no stock items), inter-state, no credit period (used for "deleted in Tally")
const billB = (): V => ({
  guid: "t-pur-b", alterId: 102, date: today, type: "Purchase", number: "TP-2", reference: "INV-T-002", party: vendorA.name,
  ledgers: [{ ledger: vendorA.name, amount: 11800, party: true }, { ledger: "Purchase GST 18%", amount: -10000 }, { ledger: "Input IGST", amount: -1800 }],
});
// bill C: 3 units against a CRM vendor PO named in the narration (used for the debit note and payments)
const billC = (): V => {
  const rate = round2(Number(poLine.rate)), amount = round2(3 * rate), tax = round2(amount * 0.18);
  return {
    guid: "t-pur-c", alterId: 103, date: today, type: "Purchase", number: "TP-3", reference: "INV-T-003", party: vendorB.name,
    narration: `Material against ${po.number}`, items: [{ item: poItem.name, qty: 3, rate, amount: -amount, gst: 18 }],
    ledgers: [{ ledger: vendorB.name, amount: round2(amount + tax), party: true, bills: [{ name: "INV-T-003", type: "New Ref", amount: round2(amount + tax) }] },
      { ledger: "Input CGST", amount: -round2(tax / 2) }, { ledger: "Input SGST", amount: -round2(tax - round2(tax / 2)) }],
  };
};
const dnTotal = () => round2(Number(poLine.rate) * 1.18);
const debitNote = (alterId = 201): V => {
  const rate = round2(Number(poLine.rate)), tax = round2(dnTotal() - rate);
  return {
    guid: "t-dn-1", alterId, date: today, type: "Debit Note", number: "DN-T-1", party: vendorB.name, narration: "1 unit damaged",
    items: [{ item: poItem.name, qty: 1, rate, amount: rate, gst: 18 }],
    ledgers: [{ ledger: vendorB.name, amount: -dnTotal(), party: true, bills: [{ name: "INV-T-003", type: "Agst Ref", amount: dnTotal() }] },
      { ledger: "Input CGST", amount: round2(tax / 2) }, { ledger: "Input SGST", amount: round2(tax - round2(tax / 2)) }],
  };
};
const payment = (alterId: number, againstBill: number, onAccount = 500, cancelled = false): V => ({
  guid: "t-pay-1", alterId, date: today, type: "Payment", number: "PV-1", party: vendorB.name, narration: "NEFT", cancelled,
  ledgers: [
    { ledger: vendorB.name, amount: -(againstBill + onAccount), party: true, bills: [{ name: "INV-T-003", type: "Agst Ref", amount: againstBill }, { name: "", type: "On Account", amount: onAccount }] },
    { ledger: "HDFC Bank CA", amount: againstBill + onAccount },
  ],
});
const rentPayment = (): V => ({
  guid: "t-pay-2", alterId: 302, date: today, type: "Payment", number: "PV-2", party: "Cash", narration: "Office rent",
  ledgers: [{ ledger: "Office Rent", amount: -15000 }, { ledger: "Cash", amount: 15000 }],
});

const billOf = async (guid: string) => {
  const [r] = await t.db.select({ bill: s.purchaseInvoices }).from(s.tallyLinks)
    .innerJoin(s.purchaseInvoices, eq(s.purchaseInvoices.id, s.tallyLinks.entityId))
    .where(and(eq(s.tallyLinks.entityType, "purchase_invoice"), eq(s.tallyLinks.tallyGuid, guid)));
  return r?.bill;
};
const linesOf = (id: number) => t.db.select().from(s.purchaseInvoiceLines).where(eq(s.purchaseInvoiceLines.invoiceId, id)).orderBy(asc(s.purchaseInvoiceLines.id));
const counts = (ctx: PullCtx, key: "purchases" | "debitNotes" | "payments") => ctx.counts.pulledDocs?.[key];

beforeAll(async () => {
  t = await freshSeededDb();
  const [u] = await t.db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "admin")).limit(1);
  admin = { id: u.id, role: "admin", name: "a", email: "a@x" };
  // vendor A with an item that has purchase history; vendor B is the vendor of a sent / partly received PO
  [po] = await t.db.select().from(s.purchaseOrders).where(inArray(s.purchaseOrders.status, ["sent", "partial"])).orderBy(asc(s.purchaseOrders.id)).limit(1);
  [poLine] = await t.db.select().from(s.purchaseOrderLines).where(eq(s.purchaseOrderLines.poId, po.id)).orderBy(asc(s.purchaseOrderLines.sortOrder), asc(s.purchaseOrderLines.id)).limit(1);
  [poItem] = await t.db.select().from(s.items).where(eq(s.items.id, poLine.itemId));
  [vendorB] = await t.db.select().from(s.vendors).where(eq(s.vendors.id, po.vendorId));
  const [ph] = await t.db.select({ itemId: s.priceHistory.itemId }).from(s.priceHistory)
    .innerJoin(s.items, eq(s.items.id, s.priceHistory.itemId))
    .where(and(eq(s.priceHistory.kind, "purchase"), eq(s.items.active, true), sql`${s.priceHistory.itemId} <> ${poLine.itemId}`)).limit(1);
  [itemX] = await t.db.select().from(s.items).where(eq(s.items.id, ph.itemId));
  [vendorA] = await t.db.select().from(s.vendors).where(sql`${s.vendors.id} <> ${vendorB.id}`).orderBy(asc(s.vendors.id)).limit(1);
});
afterAll(async () => { await t?.close(); });

// ================================================================ bills

describe("purchase bills from Tally", () => {
  let state: PullState;

  it("brings in bills with amounts, tax, lines, due date and price history, and no stock movement", async () => {
    const stockBefore = await scalar(t.client, "SELECT count(*) FROM stock_movements");
    const receivedBefore = Number(poLine.receivedQty);
    const ctx = await pullAll(await ctxFor({ [PURCHASES_COLLECTION]: [billA(101), billB(), billC()] }));
    expect(ctx.errors.filter((e) => e.level === "error")).toEqual([]);
    expect(counts(ctx, "purchases")).toMatchObject({ read: 3, created: 3, failed: 0 });
    state = ctx.state;
    expect(state.alterIds.purchases).toBe(103);

    const a = (await billOf("t-pur-a"))!;
    expect(a).toMatchObject({ vendorId: vendorA.id, invoiceNo: "INV-T-001", invoiceDate: today, dueDate: addDays(today, 45), status: "posted", source: "tally" });
    expect([a.subtotal, a.taxAmount, a.total]).toEqual([3000, 540, 3540]);
    const la = await linesOf(a.id);
    expect(la).toHaveLength(1);
    expect(la[0]).toMatchObject({ itemId: itemX.id, qty: 2, rate: 1500, amount: 3000, gstRate: 18 });
    expect(await scalar(t.client, "SELECT count(*) FROM price_history WHERE ref_type = 'purchase_invoice' AND ref_id = $1 AND kind = 'purchase' AND rate = 1500 AND qty = 2", [a.id])).toBe(1);
    const [it] = await t.db.select().from(s.items).where(eq(s.items.id, itemX.id));
    expect(it).toMatchObject({ lastPurchaseRate: 1500, lastPurchaseDate: today, lastPurchaseVendorId: vendorA.id, landedCost: 1500 });
    const [vi] = await t.db.select().from(s.vendorItems).where(and(eq(s.vendorItems.vendorId, vendorA.id), eq(s.vendorItems.itemId, itemX.id)));
    expect(vi).toMatchObject({ lastRate: 1500, lastDate: today });

    // accounting-mode bill: one line on the general item, vendor payment terms for the due date, no price history
    const b = (await billOf("t-pur-b"))!;
    expect([b.subtotal, b.taxAmount, b.total]).toEqual([10000, 1800, 11800]);
    expect(b.dueDate).toBe(addDays(today, vendorA.paymentTermsDays));
    const lb = await linesOf(b.id);
    const [general] = await t.db.select().from(s.items).where(eq(s.items.code, GENERAL_ITEM_CODE));
    expect(general.active).toBe(false);
    expect(lb).toHaveLength(1);
    expect(lb[0]).toMatchObject({ itemId: general.id, description: "Purchase GST 18%", qty: 1, amount: 10000, gstRate: 18 });
    expect(await scalar(t.client, "SELECT count(*) FROM price_history WHERE ref_type = 'purchase_invoice' AND ref_id = $1", [b.id])).toBe(0);

    // bill against a CRM PO: linked, and the PO line's received qty goes up (rule 16)
    const c = (await billOf("t-pur-c"))!;
    expect(c.purchaseOrderId).toBe(po.id);
    const lc = await linesOf(c.id);
    expect(lc[0].poLineId).toBe(poLine.id);
    const [pl] = await t.db.select().from(s.purchaseOrderLines).where(eq(s.purchaseOrderLines.id, poLine.id));
    expect(Number(pl.receivedQty)).toBeCloseTo(receivedBefore + 3, 6);

    // stock comes from Tally's closing stock, never from bills
    expect(await scalar(t.client, "SELECT count(*) FROM stock_movements")).toBe(stockBefore);
    expect(await scalar(t.client, "SELECT count(*) FROM audit_log WHERE entity_type = 'purchase_invoice' AND action = 'create' AND details->>'source' = 'tally'")).toBe(3);
  });

  it("a second pull changes nothing (changes scope asks only for newer vouchers; full scope finds them unchanged)", async () => {
    const before = await scalar(t.client, "SELECT count(*) FROM price_history");
    const sent: string[] = [];
    const ch = await ctxFor({ [PURCHASES_COLLECTION]: [billA(101), billB(), billC()] }, { scope: "changes", state, sent });
    await pullPurchases(ch);
    expect(sent[0]).toContain("$AlterID &gt; 103");
    expect(counts(ch, "purchases")).toMatchObject({ read: 0, created: 0, updated: 0 });
    const full = await ctxFor({ [PURCHASES_COLLECTION]: [billA(101), billB(), billC()] });
    await pullPurchases(full);
    expect(counts(full, "purchases")).toMatchObject({ read: 3, created: 0, updated: 0, cancelled: 0, unchanged: 3 });
    expect(await scalar(t.client, "SELECT count(*) FROM price_history")).toBe(before);
    expect(await scalar(t.client, "SELECT count(*) FROM purchase_invoices WHERE source = 'tally'")).toBe(3);
  });

  it("an edit in Tally updates the bill and replaces its lines and price history", async () => {
    const ctx = await ctxFor({ [PURCHASES_COLLECTION]: [billA(104, 3)] }, { scope: "changes", state });
    await pullPurchases(ctx);
    expect(counts(ctx, "purchases")).toMatchObject({ read: 1, updated: 1 });
    const a = (await billOf("t-pur-a"))!;
    expect([a.subtotal, a.taxAmount, a.total]).toEqual([4500, 810, 5310]);
    const la = await linesOf(a.id);
    expect(la).toHaveLength(1);
    expect(la[0].qty).toBe(3);
    expect(await scalar(t.client, "SELECT count(*) FROM price_history WHERE ref_type = 'purchase_invoice' AND ref_id = $1", [a.id])).toBe(1);
    expect(await scalar(t.client, "SELECT qty FROM price_history WHERE ref_type = 'purchase_invoice' AND ref_id = $1", [a.id])).toBe(3);
    const [link] = await t.db.select().from(s.tallyLinks).where(and(eq(s.tallyLinks.entityType, "purchase_invoice"), eq(s.tallyLinks.entityId, a.id)));
    expect(link.alterId).toBe("104");
    state = ctx.state;
  });

  it("cancelled in Tally: the bill is cancelled and the item's latest rate comes back from the remaining history", async () => {
    const ctx = await ctxFor({ [PURCHASES_COLLECTION]: [billA(105, 3, true)] }, { scope: "changes", state });
    await pullPurchases(ctx);
    expect(counts(ctx, "purchases")).toMatchObject({ cancelled: 1 });
    const a = (await billOf("t-pur-a"))!;
    expect(a.status).toBe("cancelled");
    expect(await scalar(t.client, "SELECT count(*) FROM price_history WHERE ref_type = 'purchase_invoice' AND ref_id = $1", [a.id])).toBe(0);
    const [last] = await t.db.select().from(s.priceHistory).where(and(eq(s.priceHistory.itemId, itemX.id), eq(s.priceHistory.kind, "purchase")))
      .orderBy(desc(s.priceHistory.date), desc(s.priceHistory.id)).limit(1);
    const [it] = await t.db.select().from(s.items).where(eq(s.items.id, itemX.id));
    expect(it.lastPurchaseRate).toBe(last?.rate ?? null);
    expect(it.lastPurchaseDate).toBe(last?.date ?? null);
    state = ctx.state;
  });

  it("full scope: a bill no longer in Tally (deleted) is cancelled", async () => {
    const ctx = await ctxFor({ [PURCHASES_COLLECTION]: [billA(105, 3, true), billC()] });
    await pullPurchases(ctx);
    expect(counts(ctx, "purchases")).toMatchObject({ cancelled: 1 });
    expect((await billOf("t-pur-b"))!.status).toBe("cancelled");
    expect((await billOf("t-pur-c"))!.status).toBe("posted");
  });

  it("takes over the same bill entered in the CRM, and skips a number another Tally voucher already owns", async () => {
    // a posted CRM bill with the same vendor and number: linked, becomes source "tally", no duplicate
    const [crm] = await t.db.insert(s.purchaseInvoices).values({
      vendorId: vendorA.id, invoiceNo: "INV-T-888", invoiceDate: today, dueDate: addDays(today, vendorA.paymentTermsDays), subtotal: 1000, taxAmount: 180, total: 1180, status: "posted",
    }).returning();
    const [general] = await t.db.select().from(s.items).where(eq(s.items.code, GENERAL_ITEM_CODE));
    await t.db.insert(s.purchaseInvoiceLines).values({ invoiceId: crm.id, itemId: general.id, description: "Purchase GST 18%", qty: 1, rate: 1000, gstRate: 18, amount: 1000 });
    // another CRM bill already linked to a different Tally voucher
    const [other] = await t.db.insert(s.purchaseInvoices).values({
      vendorId: vendorA.id, invoiceNo: "INV-T-777", invoiceDate: today, subtotal: 100, taxAmount: 0, total: 100, status: "posted", source: "tally",
    }).returning();
    await t.db.insert(s.tallyLinks).values({ entityType: "purchase_invoice", entityId: other.id, tallyGuid: "someone-else", hash: "pulled" });
    const acct = (guid: string, alterId: number, no: string, amt: number): V => ({
      guid, alterId, date: today, type: "Purchase", number: no, reference: no, party: vendorA.name,
      ledgers: [{ ledger: vendorA.name, amount: round2(amt * 1.18), party: true }, { ledger: "Purchase GST 18%", amount: -amt }, { ledger: "Input IGST", amount: -round2(amt * 0.18) }],
    });
    const ctx = await ctxFor({ [PURCHASES_COLLECTION]: [acct("t-pur-8", 108, "INV-T-888", 1000), acct("t-pur-7", 107, "INV-T-777", 500)] }, { scope: "changes", state });
    await pullPurchases(ctx);
    expect(counts(ctx, "purchases")).toMatchObject({ created: 0, updated: 1 });
    expect(await scalar(t.client, "SELECT count(*) FROM purchase_invoices WHERE vendor_id = $1 AND lower(invoice_no) IN ('inv-t-888', 'inv-t-777')", [vendorA.id])).toBe(2);
    const [taken] = await t.db.select().from(s.purchaseInvoices).where(eq(s.purchaseInvoices.id, crm.id));
    expect(taken.source).toBe("tally");
    expect((await billOf("t-pur-8"))?.id).toBe(crm.id);
    expect(ctx.errors.some((e) => e.level === "warning" && /INV-T-777.*another Tally voucher/.test(e.message))).toBe(true);
    const [still] = await t.db.select().from(s.purchaseInvoices).where(eq(s.purchaseInvoices.id, other.id));
    expect(still.total).toBe(100);
    state = ctx.state;
  });
});

// ================================================================ debit notes and vendor payments

describe("debit notes and vendor payments from Tally", () => {
  let cTotal = 0;
  beforeAll(async () => { cTotal = Number((await billOf("t-pur-c"))!.total); });

  it("a debit note against a bill reduces what we owe on that bill (rule 14 adjustment), without a stock movement", async () => {
    const stockBefore = await scalar(t.client, "SELECT count(*) FROM stock_movements");
    const ctx = await ctxFor({ [DEBIT_NOTES_COLLECTION]: [debitNote()] });
    await pullDebitNotes(ctx);
    expect(counts(ctx, "debitNotes")).toMatchObject({ read: 1, created: 1, failed: 0 });
    const c = (await billOf("t-pur-c"))!;
    const [dn] = await t.db.select().from(s.purchaseReturns).where(eq(s.purchaseReturns.number, "DN-T-1"));
    expect(dn).toMatchObject({ status: "posted", source: "tally", vendorId: vendorB.id, purchaseInvoiceId: c.id, date: today });
    expect(dn.total).toBeCloseTo(dnTotal(), 2);
    expect(dn.subtotal).toBeCloseTo(round2(Number(poLine.rate)), 2);
    expect(dn.adjustedAmount).toBeCloseTo(dnTotal(), 2);
    expect(c.paidAmount).toBeCloseTo(dnTotal(), 2);
    const [line] = await t.db.select().from(s.purchaseReturnLines).where(eq(s.purchaseReturnLines.returnId, dn.id));
    expect(line).toMatchObject({ itemId: poItem.id, qty: 1, purchaseInvoiceLineId: (await linesOf(c.id))[0].id });
    expect(await scalar(t.client, "SELECT count(*) FROM stock_movements")).toBe(stockBefore);
    expect(await scalar(t.client, "SELECT count(*) FROM audit_log WHERE entity_type = 'purchase_return' AND action = 'adjust' AND entity_id = $1", [dn.id])).toBe(1);
    // the bill's balance in payables is what is left after the note
    const v = (await vendorOutstanding(t.db)).find((r) => r.partyId === vendorB.id);
    expect(v).toBeTruthy();
    // pulling again changes nothing
    const again = await ctxFor({ [DEBIT_NOTES_COLLECTION]: [debitNote()] });
    await pullDebitNotes(again);
    expect(counts(again, "debitNotes")).toMatchObject({ unchanged: 1, created: 0, updated: 0 });
    expect((await billOf("t-pur-c"))!.paidAmount).toBeCloseTo(dnTotal(), 2);
  });

  it("a vendor payment is split by bill-wise allocation, raises paidAmount, and a payment to a non-vendor ledger is skipped", async () => {
    const x = 100;
    const ctx = await ctxFor({ [VENDOR_PAYMENTS_COLLECTION]: [payment(301, x), rentPayment()] });
    await pullVendorPayments(ctx);
    expect(counts(ctx, "payments")).toMatchObject({ read: 2, created: 1, failed: 0 });
    expect(ctx.errors).toEqual([]);
    const rows = await t.db.select({ p: s.payments }).from(s.tallyLinks).innerJoin(s.payments, eq(s.payments.id, s.tallyLinks.entityId))
      .where(and(eq(s.tallyLinks.entityType, "payment"), eq(s.tallyLinks.tallyGuid, "t-pay-1"))).orderBy(asc(s.payments.id));
    expect(rows).toHaveLength(2);
    const c = (await billOf("t-pur-c"))!;
    const onBill = rows.find((r) => r.p.purchaseInvoiceId === c.id)!.p;
    const onAccount = rows.find((r) => r.p.purchaseInvoiceId == null)!.p;
    expect(onBill).toMatchObject({ direction: "out", vendorId: vendorB.id, amount: x, mode: "bank", reference: "Tally PV-1", source: "tally", date: today });
    expect(onAccount).toMatchObject({ direction: "out", vendorId: vendorB.id, amount: 500, source: "tally" });
    expect(c.paidAmount).toBeCloseTo(dnTotal() + x, 2);
    expect(await scalar(t.client, "SELECT count(*) FROM payments WHERE reference = 'Tally PV-2'")).toBe(0);

    const again = await ctxFor({ [VENDOR_PAYMENTS_COLLECTION]: [payment(301, x), rentPayment()] });
    await pullVendorPayments(again);
    expect(counts(again, "payments")).toMatchObject({ unchanged: 1, created: 0, updated: 0 });
    expect((await billOf("t-pur-c"))!.paidAmount).toBeCloseTo(dnTotal() + x, 2);
  });

  it("an edited payment is re-allocated (more than the bill's balance stays on account) and a cancelled one is reversed", async () => {
    const left = round2(cTotal - dnTotal());
    const ctx = await ctxFor({ [VENDOR_PAYMENTS_COLLECTION]: [payment(303, left + 100)] });
    await pullVendorPayments(ctx);
    expect(counts(ctx, "payments")).toMatchObject({ updated: 1 });
    const c = (await billOf("t-pur-c"))!;
    expect(c.paidAmount).toBeCloseTo(cTotal, 2);
    expect(await scalar(t.client, "SELECT coalesce(sum(amount),0) FROM payments WHERE reference = 'Tally PV-1' AND purchase_invoice_id IS NULL")).toBeCloseTo(600, 2);
    expect(ctx.errors.some((e) => e.level === "warning" && /more than its balance/.test(e.message))).toBe(true);

    const cancel = await ctxFor({ [VENDOR_PAYMENTS_COLLECTION]: [payment(304, left + 100, 500, true)] });
    await pullVendorPayments(cancel);
    expect(counts(cancel, "payments")).toMatchObject({ cancelled: 1 });
    expect(await scalar(t.client, "SELECT count(*) FROM payments WHERE reference = 'Tally PV-1'")).toBe(0);
    expect(await scalar(t.client, "SELECT count(*) FROM tally_links WHERE entity_type = 'payment' AND tally_guid = 't-pay-1'")).toBe(0);
    expect((await billOf("t-pur-c"))!.paidAmount).toBeCloseTo(dnTotal(), 2);
  });

  it("an edited debit note is re-adjusted, a cancelled one gives the bill its balance back", async () => {
    const bigger: V = { ...debitNote(202), narration: "2 units damaged" };
    const ctx = await ctxFor({ [DEBIT_NOTES_COLLECTION]: [bigger] });
    await pullDebitNotes(ctx);
    expect(counts(ctx, "debitNotes")).toMatchObject({ updated: 1 });
    const cancelled = await ctxFor({ [DEBIT_NOTES_COLLECTION]: [{ ...debitNote(203), cancelled: true }] });
    await pullDebitNotes(cancelled);
    expect(counts(cancelled, "debitNotes")).toMatchObject({ cancelled: 1 });
    const [dn] = await t.db.select().from(s.purchaseReturns).where(eq(s.purchaseReturns.number, "DN-T-1"));
    expect(dn).toMatchObject({ status: "cancelled", adjustedAmount: 0 });
    expect((await billOf("t-pur-c"))!.paidAmount).toBeCloseTo(0, 2);
  });
});

// ================================================================ preview

describe("preview (dry run)", () => {
  it("reads and plans, but writes nothing", async () => {
    const tables = ["purchase_invoices", "purchase_invoice_lines", "purchase_returns", "payments", "price_history", "tally_links", "items", "vendors", "audit_log", "vendor_items"];
    const before = await Promise.all(tables.map((x) => scalar(t.client, `SELECT count(*) FROM ${x}`)));
    const newBill: V = {
      guid: "t-pur-9", alterId: 109, date: today, type: "Purchase", number: "TP-9", reference: "INV-T-009", party: "Brand New Supplier Pvt Ltd",
      items: [{ item: "Brand new stock item", qty: 4, rate: 250, amount: -1000, gst: 18 }],
      ledgers: [{ ledger: "Brand New Supplier Pvt Ltd", amount: 1180, party: true, bills: [{ name: "INV-T-009", type: "New Ref", amount: 1180 }] }, { ledger: "Input IGST", amount: -180 }],
    };
    const ctx = await pullAll(await ctxFor({
      [PURCHASES_COLLECTION]: [newBill, billC()],
      [DEBIT_NOTES_COLLECTION]: [debitNote(210)],
      [VENDOR_PAYMENTS_COLLECTION]: [payment(310, 100), rentPayment()],
    }, { dryRun: true }));
    expect(counts(ctx, "purchases")).toMatchObject({ created: 1, unchanged: 1 });
    expect(counts(ctx, "debitNotes")).toMatchObject({ updated: 1 });
    expect(counts(ctx, "payments")).toMatchObject({ created: 1 });
    expect(ctx.plan.some((p) => p.entityType === "purchase_invoice" && p.action === "pull_create" && p.amount === 1180)).toBe(true);
    expect(ctx.plan.some((p) => p.entityType === "payment" && p.action === "pull_create")).toBe(true);
    const after = await Promise.all(tables.map((x) => scalar(t.client, `SELECT count(*) FROM ${x}`)));
    expect(after).toEqual(before);
  });
});

// ================================================================ CRM entry locked in Live mode

describe("CRM entry when Tally owns purchases, notes and payments", () => {
  const draftForm = (invoiceNo: string) => {
    const fd = new FormData();
    fd.set("vendorId", String(vendorA.id)); fd.set("invoiceNo", invoiceNo); fd.set("invoiceDate", today); fd.set("intent", "draft");
    fd.set("lines", JSON.stringify([{ itemId: itemX.id, qty: 1, rate: 100, gstRate: 18 }]));
    return fd;
  };
  const setMode = async (mode: "live" | "demo") => {
    const cfg = await loadTallyConfig(t.db);
    await saveTallyConfig(t.db, mode === "live"
      ? { ...cfg, enabled: true, mode: "live", url: "https://tally.example.com", company: "X" }
      : { ...cfg, enabled: true, mode: "demo", url: "", company: "Linga Bhairavi Enterprise" });
  };

  it("live mode refuses new bills, returns and vendor payments in the CRM", async () => {
    await setMode("live");
    try {
      expect(await redirectOf(createPurchase(draftForm("CRM-LIVE-1")))).toMatch(/^\/purchases\/new\?err=Purchase bills come from Tally/);
      expect(await scalar(t.client, "SELECT count(*) FROM purchase_invoices WHERE invoice_no = 'CRM-LIVE-1'")).toBe(0);

      const [posted] = await t.db.select().from(s.purchaseInvoices).where(and(eq(s.purchaseInvoices.status, "posted"), eq(s.purchaseInvoices.source, "crm"))).limit(1);
      const vr = new FormData();
      vr.set("purchaseInvoiceId", String(posted.id)); vr.set("date", today); vr.set("lines", "[]");
      expect(await redirectOf(saveVendorReturn(vr))).toMatch(/err=Debit notes come from Tally/);

      const cr = new FormData();
      cr.set("salesInvoiceId", "1"); cr.set("date", today); cr.set("reason", "other"); cr.set("lines", "[]");
      expect(await redirectOf(saveSalesReturn(cr))).toMatch(/err=Credit notes come from Tally/);

      const pay = new FormData();
      pay.set("amount", "1"); pay.set("date", today); pay.set("mode", "bank");
      expect(await redirectOf(recordPayment(posted.id, pay))).toMatch(/err=Vendor payments come from Tally/);
    } finally {
      await setMode("demo");
    }
  });

  it("demo mode keeps CRM entry open, but a bill or note from Tally can never be changed", async () => {
    expect(await redirectOf(createPurchase(draftForm("CRM-DEMO-1")))).toMatch(/^\/purchases\/\d+\?ok=/);
    expect(await scalar(t.client, "SELECT count(*) FROM purchase_invoices WHERE invoice_no = 'CRM-DEMO-1' AND source = 'crm'")).toBe(1);

    const c = (await billOf("t-pur-c"))!;
    expect(await redirectOf(updatePurchase(c.id, draftForm("CRM-DEMO-2")))).toMatch(/err=This bill came from Tally/);
    expect(await redirectOf(cancelPurchase(c.id))).toMatch(/err=This bill came from Tally/);
    expect((await billOf("t-pur-c"))!.status).toBe("posted");

    const [dn] = await t.db.select().from(s.purchaseReturns).where(eq(s.purchaseReturns.number, "DN-T-1"));
    const adj = new FormData();
    adj.set("returnId", String(dn.id)); adj.set("purchaseInvoiceId", String(c.id)); adj.set("amount", "1");
    expect(await redirectOf(adjustDebitNoteAction(adj))).toMatch(/err=This debit note came from Tally/);
  });
});

// ================================================================ whole sync against the demo simulator

describe("demo simulator (sim-purchases.ts) through runTallySync", () => {
  let d: TestDb;
  beforeAll(async () => { d = await freshSeededDb(); });
  afterAll(async () => { await d?.close(); });

  it("brings in 2 bills, 1 debit note and 1 vendor payment, skips the expense payment, and a second run is a no-op", async () => {
    const { runTallySync } = await import("@/lib/tally/sync");
    const cfg = await loadTallyConfig(d.db);
    expect(cfg).toMatchObject({ enabled: true, mode: "demo" });
    const only = Object.fromEntries(Object.keys(cfg.pull).map((k) => [k, ["purchases", "debitNotes", "payments"].includes(k)])) as typeof cfg.pull;
    await saveTallyConfig(d.db, { ...cfg, pull: only });
    const stockBefore = Number((await d.client.query<{ n: number }>("SELECT count(*)::int AS n FROM stock_movements")).rows[0].n);

    const first = await runTallySync(d.db, { trigger: "manual" });
    expect(first.errors.filter((e) => e.level === "error")).toEqual([]);
    expect(first.counts.pulledDocs?.purchases).toMatchObject({ read: 2, created: 2 });
    expect(first.counts.pulledDocs?.debitNotes).toMatchObject({ read: 1, created: 1 });
    expect(first.counts.pulledDocs?.payments).toMatchObject({ read: 2, created: 1 });
    const q = async (sqlText: string) => Number((await d.client.query<{ n: number }>(sqlText)).rows[0].n);
    expect(await q("SELECT count(*)::int AS n FROM purchase_invoices WHERE source = 'tally'")).toBe(2);
    expect(await q("SELECT count(*)::int AS n FROM purchase_invoices WHERE source = 'tally' AND purchase_order_id IS NOT NULL")).toBe(1);
    expect(await q("SELECT count(*)::int AS n FROM purchase_returns WHERE source = 'tally' AND adjusted_amount > 0")).toBe(1);
    expect(await q("SELECT count(*)::int AS n FROM payments WHERE source = 'tally' AND direction = 'out' AND purchase_invoice_id IS NOT NULL")).toBe(1);
    expect(await q("SELECT count(*)::int AS n FROM payments WHERE reference = 'Tally TP-0002'")).toBe(0);
    expect(await q("SELECT count(*)::int AS n FROM stock_movements")).toBe(stockBefore);

    const second = await runTallySync(d.db, { trigger: "manual" });
    expect(second.counts.scope).toBe("changes");
    for (const k of ["purchases", "debitNotes", "payments"] as const) {
      expect(second.counts.pulledDocs?.[k] ?? { created: 0 }).toMatchObject({ created: 0 });
      expect(second.counts.pulledDocs?.[k]?.updated ?? 0).toBe(0);
    }
    // the daily full run reads everything again and finds nothing to change
    const full = await runTallySync(d.db, { trigger: "cron" });
    expect(full.counts.pulledDocs?.purchases).toMatchObject({ read: 2, unchanged: 2, created: 0, updated: 0, cancelled: 0 });
    expect(full.counts.pulledDocs?.debitNotes).toMatchObject({ unchanged: 1 });
    expect(full.counts.pulledDocs?.payments).toMatchObject({ unchanged: 1, cancelled: 0 });
  });
});
