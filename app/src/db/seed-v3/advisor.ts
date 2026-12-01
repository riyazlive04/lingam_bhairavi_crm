/**
 * Version 3 demo data for the purchase advisor (What to buy). Maintainer: Sirah Digital.
 *
 * Idempotent: guarded by the settings key `seed.v3_advisor_done` (skips when set, or when the demo vendors / items are missing).
 *
 * What it builds, so the advisor looks real at the client meeting:
 *  - About 6 months of vendor POs, each received with a posted purchase invoice (postPurchaseInvoice does rule 4 and rule 16:
 *    price_history, vendor_items, stock movements, items.lastPurchase*, PO received qty). Most bills go direct to a project
 *    site, so they also count as consumption for the 3 month stock suggestion.
 *      pipes:    Bharath Tubes is cheapest but late; Sri Balaji is on time. GI pipe prices rise about 1.2% a month.
 *      valves:   Kaveri Valves is cheapest but slow (2 weeks); Annai Fire is a little dearer and on time.
 *      hydrant:  Annai Fire is both cheapest and on time; Bharath Tubes sometimes supplies at a higher rate.
 *  - Open vendor POs: landing valves from Bharath (already late), hose reels from Annai (due in 3 days), GI pipe (late).
 *  - Three open customer orders that compete for NRV 150NB, so the third one goes short ("3 in stock, 3 orders need 4"),
 *    and for landing valves (short after the incoming PO). Hose reels are covered by the PO on the way.
 *  - Two open quotes (sent, negotiation) with the same items, shown as "Coming up".
 */
import { and, asc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import type { DB } from "../index";
import * as s from "../schema";
import { DEMO_VENDORS } from "../seed-data/demo";
import { postPurchaseInvoice, recordPurchasePayment } from "../../lib/purchasing";
import { nextNumber } from "../../lib/sequence";
import { addDays, round2, todayIST } from "../../lib/format";

const GUARD = "seed.v3_advisor_done";

type Item = typeof s.items.$inferSelect;
type Profile = { vendorKey: string; factor: number; leadDays: number; expectedDays: number };
type Category = { name: string; codes: string[]; qty: number[]; vendors: [Profile, Profile]; trendPerMonth: number; offset: number };

const CATEGORIES: Category[] = [
  {
    name: "pipe", codes: ["HS-PGI-150", "HS-PGI-100", "HS-PGI-80"], qty: [36, 60, 48], trendPerMonth: 0.012, offset: 0,
    vendors: [
      { vendorKey: "pipes2", factor: 0.95, leadDays: 10, expectedDays: 5 },   // Bharath Tubes: cheapest, late
      { vendorKey: "pipes1", factor: 1.0, leadDays: 2, expectedDays: 4 },     // Sri Balaji: on time
    ],
  },
  {
    name: "valve", codes: ["HS-NRV-150", "HS-NRV-100", "HS-BFV-150"], qty: [3, 4, 4], trendPerMonth: 0.003, offset: 3,
    vendors: [
      { vendorKey: "valves1", factor: 0.91, leadDays: 14, expectedDays: 7 },  // Kaveri Valves: cheapest, slow
      { vendorKey: "hydrant1", factor: 1.0, leadDays: 3, expectedDays: 5 },   // Annai Fire: on time
    ],
  },
  {
    name: "hydrant", codes: ["HS-SHV", "HS-HRD", "HS-RRL", "HS-BRP"], qty: [4, 3, 6, 6], trendPerMonth: 0, offset: 6,
    vendors: [
      { vendorKey: "hydrant1", factor: 0.97, leadDays: 3, expectedDays: 5 },  // Annai Fire: cheapest and on time
      { vendorKey: "pipes2", factor: 1.04, leadDays: 8, expectedDays: 7 },    // Bharath Tubes: dearer, a day late
    ],
  },
  {
    name: "sprinkler", codes: ["HS-SPR-PEN"], qty: [60], trendPerMonth: 0, offset: 9,
    vendors: [
      { vendorKey: "hydrant1", factor: 1.0, leadDays: 4, expectedDays: 5 },
      { vendorKey: "valves1", factor: 0.95, leadDays: 9, expectedDays: 10 },
    ],
  },
];
/** Purchase events, days ago (about one a month for six months). */
const EVENTS = [168, 140, 112, 84, 56, 30];

export async function seedAdvisorDemo(db: DB): Promise<void> {
  const [done] = await db.select({ key: s.settings.key }).from(s.settings).where(eq(s.settings.key, GUARD));
  if (done) return;

  const today = todayIST();
  const ago = (n: number) => addDays(today, -n);

  // ---------------------------------------------------------------- masters
  const vendorRows = await db.select().from(s.vendors).where(eq(s.vendors.active, true));
  const vendorOf = new Map<string, typeof vendorRows[number] & { prefix: string }>();
  for (const dv of DEMO_VENDORS) {
    const v = vendorRows.find((r) => r.name === dv.name);
    if (v) vendorOf.set(dv.key, { ...v, prefix: dv.invoicePrefix });
  }
  if (!["pipes1", "pipes2", "valves1", "hydrant1"].every((k) => vendorOf.has(k))) return;

  const codes = [...new Set(CATEGORIES.flatMap((c) => c.codes))];
  const itemRows = await db.select().from(s.items).where(inArray(s.items.code, codes));
  const itemOf = new Map(itemRows.map((i) => [i.code, i]));
  if (!itemOf.has("HS-NRV-150") || !itemOf.has("HS-SHV") || !itemOf.has("HS-HRD")) return;

  const [buyer] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "purchase")).limit(1);
  const [seller] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "sales")).limit(1);
  const [admin] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "admin")).limit(1);
  const buyerId = buyer?.id ?? admin?.id ?? null;
  const sellerId = seller?.id ?? admin?.id ?? null;
  const projectRows = await db.select({ id: s.projects.id }).from(s.projects).where(ne(s.projects.status, "closed")).orderBy(asc(s.projects.id)).limit(4);
  const customerRows = await db.select({ id: s.customers.id, name: s.customers.name }).from(s.customers)
    .where(eq(s.customers.type, "customer")).orderBy(asc(s.customers.id)).limit(6);
  if (customerRows.length < 3) return;

  const baseCost = (it: Item) => Number(it.lastPurchaseRate ?? it.listPrice ?? 0) || 1000;
  let invSeq = 7100;
  async function invoiceNo(vendorId: number, prefix: string): Promise<string> {
    for (;;) {
      const no = `${prefix}/26-27/${invSeq++}`;
      const [dup] = await db.select({ id: s.purchaseInvoices.id }).from(s.purchaseInvoices)
        .where(and(eq(s.purchaseInvoices.vendorId, vendorId), eq(s.purchaseInvoices.invoiceNo, no)));
      if (!dup) return no;
    }
  }

  type PoLine = { item: Item; qty: number; rate: number };
  async function createPo(vendorKey: string, poDate: string, expectedDate: string, lines: PoLine[], notes: string, projectId: number | null = null) {
    const v = vendorOf.get(vendorKey)!;
    const subtotal = round2(lines.reduce((a, l) => a + round2(l.qty * l.rate), 0));
    const taxAmount = round2(lines.reduce((a, l) => a + (round2(l.qty * l.rate) * l.item.gstRate) / 100, 0));
    const number = await nextNumber(db, "purchase_order", poDate);
    const [po] = await db.insert(s.purchaseOrders).values({
      number, vendorId: v.id, projectId, poDate, expectedDate, status: "sent", subtotal, taxAmount, total: round2(subtotal + taxAmount), notes, createdBy: buyerId,
    }).returning();
    const poLines = await db.insert(s.purchaseOrderLines).values(lines.map((l, i) => ({
      poId: po.id, sortOrder: i + 1, itemId: l.item.id, qty: l.qty, rate: l.rate, gstRate: l.item.gstRate, amount: round2(l.qty * l.rate),
    }))).returning();
    return { po, poLines, vendor: v };
  }

  /** Post a bill for the whole PO on `date` (rule 4 and rule 16 through postPurchaseInvoice). */
  async function receive(r: Awaited<ReturnType<typeof createPo>>, date: string, projectId: number | null) {
    const subtotal = round2(r.poLines.reduce((a, l) => a + round2(l.qty * l.rate), 0));
    const taxAmount = round2(r.poLines.reduce((a, l) => a + (round2(l.qty * l.rate) * l.gstRate) / 100, 0));
    const [inv] = await db.insert(s.purchaseInvoices).values({
      vendorId: r.vendor.id, invoiceNo: await invoiceNo(r.vendor.id, r.vendor.prefix), invoiceDate: date, dueDate: addDays(date, r.vendor.paymentTermsDays),
      projectId, purchaseOrderId: r.po.id, subtotal, taxAmount, total: round2(subtotal + taxAmount),
      status: "draft", createdBy: buyerId, notes: `Against ${r.po.number}`,
    }).returning({ id: s.purchaseInvoices.id });
    await db.insert(s.purchaseInvoiceLines).values(r.poLines.map((l) => ({
      invoiceId: inv.id, itemId: l.itemId, qty: l.qty, rate: l.rate, gstRate: l.gstRate, amount: round2(l.qty * l.rate), poLineId: l.id,
    })));
    await postPurchaseInvoice(db, inv.id, buyerId);
    // older bills are paid on their due date, so the payables screen does not fill up with demo bills
    const due = addDays(date, r.vendor.paymentTermsDays);
    if (due < today) {
      await recordPurchasePayment(db, { invoiceId: inv.id, amount: round2(subtotal + taxAmount), date: due, mode: "bank", reference: `NEFT ${r.po.number}` }, buyerId);
    }
  }

  // ---------------------------------------------------------------- 6 months of history
  let projectTurn = 0;
  for (const cat of CATEGORIES) {
    const its = cat.codes.map((c) => itemOf.get(c)).filter((x): x is Item => !!x);
    if (!its.length) continue;
    for (let k = 0; k < EVENTS.length; k++) {
      const p = cat.vendors[k % 2];
      if (!vendorOf.has(p.vendorKey)) continue;
      const poDate = ago(EVENTS[k] + cat.offset);
      const receiptDate = addDays(poDate, p.leadDays + (k % 3 === 2 ? 1 : 0));
      if (receiptDate >= today) continue;
      // older months were cheaper when the category has a rising trend; small wobble so the lines are not flat
      const monthsBack = EVENTS[k] / 30;
      const wobble = [0, 0.01, -0.006, 0.004, -0.003, 0.008][k];
      const lines = its.map((it, i) => ({
        item: it, qty: cat.qty[i] ?? 4,
        rate: Math.round(baseCost(it) * p.factor * (1 - cat.trendPerMonth * monthsBack) * (1 + wobble)),
      }));
      const projectId = projectRows.length ? projectRows[projectTurn++ % projectRows.length].id : null;
      const r = await createPo(p.vendorKey, poDate, addDays(poDate, p.expectedDays), lines, projectId ? "Material for site" : "Stock", projectId);
      await receive(r, receiptDate, projectId);
    }
  }

  // ---------------------------------------------------------------- stock on hand and open vendor POs
  const onHandOf = async (itemId: number) => {
    const [r] = await db.select({ q: sql<number>`coalesce(sum(${s.stockMovements.qty}),0)`.mapWith(Number) }).from(s.stockMovements).where(eq(s.stockMovements.itemId, itemId));
    return Number(r?.q ?? 0);
  };
  const nrv = itemOf.get("HS-NRV-150")!, shv = itemOf.get("HS-SHV")!, hrd = itemOf.get("HS-HRD")!;
  const pipe = itemOf.get("HS-PGI-100");
  // Keep 3 NRVs and 2 landing valves in the store (bought to stock from Annai last week).
  const topUp: PoLine[] = [];
  const nrvHave = await onHandOf(nrv.id), shvHave = await onHandOf(shv.id);
  if (nrvHave < 3) topUp.push({ item: nrv, qty: 3 - nrvHave, rate: Math.round(baseCost(nrv)) });
  if (shvHave < 2) topUp.push({ item: shv, qty: 2 - shvHave, rate: Math.round(baseCost(shv) * 0.97) });
  if (topUp.length) {
    const r = await createPo("hydrant1", ago(10), ago(5), topUp, "Store stock");
    await receive(r, ago(7), null);
  }
  // More than that on the shelf: the extra went to a project site last fortnight (a normal issue to project).
  for (const [it, keep, have] of [[nrv, 3, nrvHave], [shv, 2, shvHave]] as const) {
    const extra = round2(have - keep);
    if (extra <= 0) continue;
    const projectId = projectRows[0]?.id ?? null;
    await db.insert(s.stockMovements).values({
      itemId: it.id, qty: -extra, type: projectId ? "issue_project" : "adjust", rate: round2(baseCost(it)), projectId,
      refType: "manual", date: ago(15), notes: projectId ? "Issued to site" : "Physical stock count", createdBy: buyerId,
    });
  }
  // open POs (not yet received)
  await createPo("pipes2", ago(12), ago(3), [{ item: shv, qty: 2, rate: Math.round(baseCost(shv) * 1.04) }], "Landing valves for Hosur sites. Vendor says next week");
  await createPo("hydrant1", ago(2), addDays(today, 3), [{ item: hrd, qty: 4, rate: Math.round(baseCost(hrd) * 0.97) }], "Hose reels");
  if (pipe) await createPo("pipes2", ago(9), ago(4), [{ item: pipe, qty: 60, rate: Math.round(baseCost(pipe) * 0.95) }], "GI pipe 100NB, rate locked on call");

  // ---------------------------------------------------------------- free supply before our orders
  const freeOf = async (itemId: number) => {
    const [inc] = await db.select({ q: sql<number>`coalesce(sum(${s.purchaseOrderLines.qty} - ${s.purchaseOrderLines.receivedQty}),0)`.mapWith(Number) })
      .from(s.purchaseOrderLines).innerJoin(s.purchaseOrders, eq(s.purchaseOrders.id, s.purchaseOrderLines.poId))
      .where(and(eq(s.purchaseOrderLines.itemId, itemId), inArray(s.purchaseOrders.status, ["draft", "sent", "partial"])));
    const [dem] = await db.select({ q: sql<number>`coalesce(sum(${s.salesOrderLines.qty} - ${s.salesOrderLines.deliveredQty}),0)`.mapWith(Number) })
      .from(s.salesOrderLines).innerJoin(s.salesOrders, eq(s.salesOrders.id, s.salesOrderLines.orderId))
      .where(and(eq(s.salesOrderLines.itemId, itemId), inArray(s.salesOrders.status, ["open", "partial"]), notInArray(s.salesOrderLines.deliveryStatus, ["cancelled", "delivered"])));
    return Math.max(0, (await onHandOf(itemId)) + Number(inc?.q ?? 0) - Math.max(0, Number(dem?.q ?? 0)));
  };
  const nrvFree = await freeOf(nrv.id), shvFree = await freeOf(shv.id), hrdFree = await freeOf(hrd.id);

  // ---------------------------------------------------------------- three competing customer orders
  type OLine = { item: Item; qty: number };
  async function createOrder(customerId: number, orderDate: string, expected: string, poNo: string, lines: OLine[], notes: string) {
    const ls = lines.filter((l) => l.qty > 0);
    const rateOf = (it: Item) => Math.round(baseCost(it) * (1 + (it.markupPct ?? 40) / 100));
    const total = round2(ls.reduce((a, l) => a + l.qty * rateOf(l.item), 0));
    const number = await nextNumber(db, "sales_order", orderDate);
    const [o] = await db.insert(s.salesOrders).values({
      number, customerId, customerPoNumber: poNo, customerPoDate: orderDate, status: "open", orderDate, expectedDelivery: expected, total, notes, createdBy: sellerId,
    }).returning({ id: s.salesOrders.id });
    await db.insert(s.salesOrderLines).values(ls.map((l, i) => ({
      orderId: o.id, sortOrder: i + 1, itemId: l.item.id, description: l.item.name, qty: l.qty, uom: l.item.uom, rate: rateOf(l.item),
      deliveryStatus: "pending", expectedDate: expected,
    })));
  }
  const [c1, c2, c3] = customerRows;
  // NRV: 2 + 1 + rest, one more than is free, so the newest order is short by 1.
  const nrvLast = Math.max(1, nrvFree - 2);
  await createOrder(c1.id, ago(18), addDays(today, 4), "PO/HYD/2611", [{ item: nrv, qty: 2 }, { item: shv, qty: 2 }, ...(pipe ? [{ item: pipe, qty: 30 }] : [])],
    "Pump room NRV and landing valves. Customer wants delivery this week.");
  await createOrder(c2.id, ago(9), addDays(today, 12), "4500018273", [{ item: nrv, qty: 1 }, { item: hrd, qty: Math.max(1, Math.min(4, hrdFree)) }], "Hydrant extension, block B.");
  await createOrder(c3.id, ago(2), addDays(today, 18), "LBE-REQ-311", [{ item: nrv, qty: nrvLast }, { item: shv, qty: Math.max(1, shvFree - 2 + 1) }], "Fire NOC renewal works.");

  // ---------------------------------------------------------------- two open quotes (soft demand)
  async function createQuote(customerId: number, quoteDate: string, status: "sent" | "negotiation", lines: OLine[], projectName: string) {
    const ls = lines.filter((l) => l.qty > 0 && l.item);
    let supply = 0, erection = 0, cost = 0;
    const rows = ls.map((l, i) => {
      const c = round2(baseCost(l.item));
      const supplyRate = round2(c * 1.4);
      supply += l.qty * supplyRate; erection += l.qty * Number(l.item.erectionRate ?? 0); cost += l.qty * c;
      return {
        sortOrder: i + 1, itemId: l.item.id, description: l.item.name, qty: l.qty, uom: l.item.uom, costRate: c,
        costDate: l.item.lastPurchaseDate, costVendorId: l.item.lastPurchaseVendorId, costSource: l.item.lastPurchaseRate != null ? "purchase" : "list",
        supplyRate, erectionRate: Number(l.item.erectionRate ?? 0),
      };
    });
    const taxAmount = round2((supply + erection) * 0.18);
    const number = await nextNumber(db, "quotation", quoteDate);
    const [q] = await db.insert(s.quotations).values({
      number, customerId, projectName, status, quoteDate, validUntil: addDays(quoteDate, 30), preparedBy: sellerId, markupPct: 40, gstPct: 18,
      subtotalSupply: round2(supply), subtotalErection: round2(erection), costTotal: round2(cost), taxAmount, grandTotal: round2(supply + erection + taxAmount),
      nextFollowUpDate: addDays(today, 2), sentAt: new Date(`${quoteDate}T10:00:00+05:30`),
    }).returning({ id: s.quotations.id });
    await db.insert(s.quotationLines).values(rows.map((r) => ({ ...r, quotationId: q.id })));
  }
  const spr = itemOf.get("HS-SPR-PEN");
  const q4 = customerRows[3] ?? c1, q5 = customerRows[4] ?? c2;
  await createQuote(q4.id, ago(5), "sent", [{ item: nrv, qty: 2 }, { item: hrd, qty: 6 }, ...(spr ? [{ item: spr, qty: 40 }] : [])], "Warehouse hydrant and sprinkler");
  await createQuote(q5.id, ago(12), "negotiation", [{ item: shv, qty: 3 }, { item: nrv, qty: 1 }], "Hostel block hydrant points");

  await db.insert(s.settings).values({ key: GUARD, value: { at: today } }).onConflictDoNothing();
}
