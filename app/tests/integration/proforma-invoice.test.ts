/**
 * Proforma invoice (v8): raised by Accounts from an accepted order to collect an advance.
 *   - created from the order lines: own LBE/PI series, full value or a percentage, GST split by state, audited
 *   - not a tax invoice: receivables, open invoices, GST register and monthly P&L do not change
 *   - cancel with a reason (audited), mark converted to the order's tax invoice
 *   - "Record advance received" opens the advance form filled in with the amount and the proforma number
 *   - the print renders from the real components (set PRINT_OUT=<folder> to also write the HTML for a Chrome check)
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { and, eq } from "drizzle-orm";
import {
  auditLog, customers, items, proformaInvoiceLines, proformaInvoices, salesInvoices, salesOrderLines, salesOrders, sequences, settings, users,
} from "@/db/schema";
import { todayIST } from "@/lib/format";
import { customerOutstanding, openSalesInvoices } from "@/lib/billing";
import { loadOpenInvoices, loadRegister } from "@/lib/gst-reports";
import { monthlyPnl } from "@/lib/reports";
import { PROFORMA_DISCLAIMER, advanceHrefFor } from "@/lib/proforma";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/", useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams(),
}));

const { cancelProforma, createProforma, markProformaConverted } = await import("@/app/(app)/billing/proformas/actions");
const PrintPage = (await import("@/app/(app)/billing/proformas/[id]/print/page")).default;
const AdvancesPage = (await import("@/app/(app)/billing/advances/page")).default;

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const idFrom = (url: string) => Number(/\/billing\/proformas\/(\d+)\?ok=/.exec(url)?.[1]);
const today = todayIST();

/** Server components may be async (the proforma itself, the UPI QR, the billing tabs): await them before rendering. */
async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveTree));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
    return resolveTree(await (el.type as (p: unknown) => Promise<ReactNode>)(el.props));
  }
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(el.props)) props[k] = isValidElement(v) || Array.isArray(v) ? await resolveTree(v as ReactNode) : v;
  return createElement(el.type, { ...props, key: el.key });
}
async function render(el: ReactNode, name?: string): Promise<string> {
  const html = renderToStaticMarkup(await resolveTree(el) as ReactElement);
  const out = process.env.PRINT_OUT;
  if (out && name) {
    const css = fs.readFileSync(path.resolve("src/app/globals.css"), "utf8");
    const pf = css.slice(css.indexOf("/* ------------------------------------------------------------------ client-format prints"), css.indexOf("/* ======================================================================== Contextual help"));
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `${name}.html`), `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 10mm; } body { margin: 0; } .no-print { display: none !important; }
${pf}</style></head><body>${html}</body></html>`);
  }
  return html;
}

let orderId: number;
let lineIds: number[];
let interOrderId: number;
let interLineId: number;
let customerId: number;

function form(o: number, p: Record<string, string>, lines: { id: number; qty: number; rate: number; gst: number; take?: boolean }[]) {
  const f = new FormData();
  f.set("orderId", String(o));
  f.set("proformaDate", today);
  for (const [k, v] of Object.entries(p)) f.set(k, v);
  for (const l of lines) {
    if (l.take !== false) f.set(`take_${l.id}`, "on");
    f.set(`qty_${l.id}`, String(l.qty)); f.set(`rate_${l.id}`, String(l.rate)); f.set(`gst_${l.id}`, String(l.gst));
  }
  return f;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" } as SessionUser;
  const profile = {
    name: "Linga Bhairavi Enterprise", address: "No. 5, Bagalur Road, Hosur, Tamil Nadu 635109", email: "info@lbe.example", gstin: "33ABCDE1234F1Z5", phone: "+91 98949 10094",
    upiId: "lbe@okaxis",
    bank: { accountName: "Linga Bhairavi Enterprise", bankName: "Karur Vysya Bank", accountNo: "1234567890", ifsc: "KVBL0001234", branch: "Hosur" },
  };
  await t.db.insert(settings).values({ key: "company", value: profile }).onConflictDoUpdate({ target: settings.key, set: { value: profile } });
  const [c] = await t.db.insert(customers).values({ name: "KEMS Engineering", gstin: "33AAACK1234A1Z5", address: "Plot 7, SIPCOT\nHosur", city: "Hosur", paymentTermsDays: 30 }).returning({ id: customers.id });
  customerId = c.id;
  const [c2] = await t.db.insert(customers).values({ name: "Bangalore Plastics", gstin: "29AAACB1234B1Z5", address: "Peenya", city: "Bengaluru" }).returning({ id: customers.id });
  const its = await t.db.select({ id: items.id }).from(items).limit(2);
  await t.db.update(items).set({ hsn: "8424", gstRate: 18 }).where(eq(items.id, its[0].id));
  const [o] = await t.db.insert(salesOrders).values({ number: "LBE/SO/2026-27/9001", customerId: c.id, customerPoNumber: "4500012345", customerPoDate: "2026-12-12", orderDate: today, total: 20000 }).returning({ id: salesOrders.id });
  orderId = o.id;
  const ls = await t.db.insert(salesOrderLines).values([
    { orderId, sortOrder: 1, itemId: its[0].id, description: "ABC fire extinguisher 6 kg", qty: 10, uom: "Nos", rate: 1500 },
    { orderId, sortOrder: 2, itemId: null, description: "Installation and commissioning", qty: 1, uom: "Job", rate: 5000 },
  ]).returning({ id: salesOrderLines.id });
  lineIds = ls.map((l) => l.id);
  const [o2] = await t.db.insert(salesOrders).values({ number: "LBE/SO/2026-27/9002", customerId: c2.id, orderDate: today, total: 10000 }).returning({ id: salesOrders.id });
  interOrderId = o2.id;
  const [l2] = await t.db.insert(salesOrderLines).values({ orderId: o2.id, sortOrder: 1, itemId: its[0].id, description: "Hose reel", qty: 4, uom: "Nos", rate: 2500 }).returning({ id: salesOrderLines.id });
  interLineId = l2.id;
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("proforma invoice", () => {
  let advId: number;
  let fullId: number;
  const before: { out: unknown; open: number; reg: number; gstOpen: number; sales: number } = { out: null, open: 0, reg: 0, gstOpen: 0, sales: 0 };

  it("30% advance from the order: LBE/PI number, lines copied with HSN, GST on the advance, audited", async () => {
    before.out = await customerOutstanding(t.db, today);
    before.open = (await openSalesInvoices(t.db)).length;
    before.reg = (await loadRegister(t.db, {})).length;
    before.gstOpen = (await loadOpenInvoices(t.db)).length;
    before.sales = (await monthlyPnl(t.db, { from: "2026-04-01", to: "2027-03-31" })).total.sales;

    const url = await redirectOf(createProforma(form(orderId, { billMode: "percent", billPct: "30", validUntil: "2026-12-31", notes: "Kindly release the advance", terms: "30% with PO, balance before dispatch" },
      [{ id: lineIds[0], qty: 10, rate: 1500, gst: 18 }, { id: lineIds[1], qty: 1, rate: 5000, gst: 18 }])));
    expect(url).toMatch(/ok=Proforma invoice LBE\/PI\/\d{4}-\d{2}\/0001 raised/);
    advId = idFrom(url);
    const [p] = await t.db.select().from(proformaInvoices).where(eq(proformaInvoices.id, advId));
    expect(p).toMatchObject({ company: "lbe", orderId, customerId, billMode: "percent", billPct: 30, intraState: true, orderValue: 20000, subtotal: 6000, taxAmount: 1080, total: 7080, status: "issued", createdBy: session.id });
    const ls = await t.db.select().from(proformaInvoiceLines).where(eq(proformaInvoiceLines.proformaId, advId));
    expect(ls.map((l) => [l.description, l.hsn, l.qty, l.unit, l.amount])).toEqual([
      ["ABC fire extinguisher 6 kg", "8424", 10, "Nos", 15000],
      ["Installation and commissioning", null, 1, "Job", 5000],
    ]);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "proforma_invoice"), eq(auditLog.entityId, advId), eq(auditLog.action, "create")));
    expect(a).toBeTruthy();
  });

  it("full value on the next number; a line left out is not billed", async () => {
    const url = await redirectOf(createProforma(form(orderId, { billMode: "full" }, [{ id: lineIds[0], qty: 4, rate: 1500, gst: 18 }, { id: lineIds[1], qty: 1, rate: 5000, gst: 18, take: false }])));
    expect(url).toMatch(/LBE\/PI\/\d{4}-\d{2}\/0002/);
    fullId = idFrom(url);
    const [p] = await t.db.select().from(proformaInvoices).where(eq(proformaInvoices.id, fullId));
    expect([p.subtotal, p.taxAmount, p.total, p.billPct]).toEqual([6000, 1080, 7080, null]);
    expect(await t.db.select().from(proformaInvoiceLines).where(eq(proformaInvoiceLines.proformaId, fullId))).toHaveLength(1);
  });

  it("another state's buyer gets IGST; Chakraa orders number on CF/PI", async () => {
    const url = await redirectOf(createProforma(form(interOrderId, { billMode: "full" }, [{ id: interLineId, qty: 4, rate: 2500, gst: 18 }])));
    const [p] = await t.db.select().from(proformaInvoices).where(eq(proformaInvoices.id, idFrom(url)));
    expect(p.intraState).toBe(false);
    const html = await render(createElement(PrintPage, { params: Promise.resolve({ id: String(p.id) }) }), "proforma-igst");
    expect(html).toContain("Output IGST @18%");
    expect(html).not.toContain("CGST");

    await t.db.update(salesOrders).set({ company: "chakraa" }).where(eq(salesOrders.id, interOrderId));
    const url2 = await redirectOf(createProforma(form(interOrderId, { billMode: "percent", billPct: "50" }, [{ id: interLineId, qty: 4, rate: 2500, gst: 18 }])));
    expect(url2).toMatch(/CF\/PI\/\d{4}-\d{2}\/0001/);
    const [p2] = await t.db.select().from(proformaInvoices).where(eq(proformaInvoices.id, idFrom(url2)));
    expect(p2.company).toBe("chakraa");
    const seqs = await t.db.select().from(sequences);
    expect(seqs.some((s) => s.key.startsWith("proforma:"))).toBe(true);
    expect(seqs.some((s) => s.key.startsWith("chakraa:proforma:"))).toBe(true);
  });

  it("refuses bad input: no lines, no percentage, more than ordered, a cancelled order", async () => {
    expect(await redirectOf(createProforma(form(orderId, { billMode: "full" }, [{ id: lineIds[0], qty: 1, rate: 1, gst: 18, take: false }])))).toMatch(/err=Tick at least one order line/);
    expect(await redirectOf(createProforma(form(orderId, { billMode: "percent" }, [{ id: lineIds[0], qty: 1, rate: 1, gst: 18 }])))).toMatch(/err=Enter the percentage/);
    expect(await redirectOf(createProforma(form(orderId, { billMode: "full" }, [{ id: lineIds[0], qty: 11, rate: 1, gst: 18 }])))).toMatch(/err=.*the order has only 10 Nos/);
    expect(await redirectOf(createProforma(form(orderId, { billMode: "percent", billPct: "120" }, [{ id: lineIds[0], qty: 1, rate: 1, gst: 18 }])))).toMatch(/err=The percentage cannot be more than 100/);
    const [o] = await t.db.insert(salesOrders).values({ number: "LBE/SO/2026-27/9003", customerId, orderDate: today, status: "cancelled" }).returning({ id: salesOrders.id });
    expect(await redirectOf(createProforma(form(o.id, { billMode: "full" }, [])))).toMatch(/err=That order is cancelled/);
  });

  it("is not a tax invoice: receivables, open invoices, GST register and P&L do not change", async () => {
    expect(await customerOutstanding(t.db, today)).toEqual(before.out);
    expect((await openSalesInvoices(t.db)).length).toBe(before.open);
    expect((await loadRegister(t.db, {})).length).toBe(before.reg);
    expect((await loadOpenInvoices(t.db)).length).toBe(before.gstOpen);
    expect((await monthlyPnl(t.db, { from: "2026-04-01", to: "2027-03-31" })).total.sales).toBe(before.sales);
    expect(await t.db.select().from(salesInvoices).where(eq(salesInvoices.orderId, orderId))).toHaveLength(0);
  });

  it("prints as PROFORMA INVOICE with the PO, the advance line, CGST and SGST, bank, UPI QR, words and the note", async () => {
    const html = await render(createElement(PrintPage, { params: Promise.resolve({ id: String(advId) }) }), "proforma-advance");
    expect(html).toContain("PROFORMA INVOICE");
    expect(html).toMatch(/LBE\/PI\/\d{4}-\d{2}\/0001/);
    expect(html).toContain("4500012345");
    expect(html).toContain("12-Dec-26");
    expect(html).toContain("Advance 30% against PO 4500012345 dated 12 Dec 2026");
    expect(html).toContain("Output CGST @9%");
    expect(html).toContain("Output SGST @9%");
    expect(html).toContain("7,080.00");
    expect(html).toContain("INR Seven Thousand Eighty Only");
    expect(html).toContain("Karur Vysya Bank");
    expect(html).toContain("Scan to pay");
    expect(html).toContain("<svg");
    expect(html).toContain(PROFORMA_DISCLAIMER);
    expect(html).toContain("30% with PO, balance before dispatch");
    const full = await render(createElement(PrintPage, { params: Promise.resolve({ id: String(fullId) }) }), "proforma-full");
    expect(full).toContain("ABC fire extinguisher 6 kg");
    expect(full).toContain("8424");
  });

  it("Record advance received opens the advance form with the amount and the proforma number", async () => {
    const [p] = await t.db.select().from(proformaInvoices).where(eq(proformaInvoices.id, advId));
    const href = advanceHrefFor({ orderId: p.orderId, total: p.total, number: p.number });
    const sp = Object.fromEntries(new URL(href, "http://x").searchParams);
    const html = await render(createElement(AdvancesPage, { searchParams: Promise.resolve(sp) }));
    expect(html).toContain('value="7080"');
    expect(html).toContain(`value="Advance against proforma ${p.number}"`);
    expect(html).toContain(`name="orderId" value="${orderId}"`);
    expect(html).toContain("The amount on the proforma invoice");
  });

  it("cancel needs a reason, is audited, and only once", async () => {
    const f = new FormData(); f.set("id", String(fullId)); f.set("reason", "");
    expect(await redirectOf(cancelProforma(f))).toMatch(/err=Give a reason/);
    f.set("reason", "Customer revised the PO");
    expect(await redirectOf(cancelProforma(f))).toMatch(/ok=Proforma .* cancelled/);
    const [p] = await t.db.select().from(proformaInvoices).where(eq(proformaInvoices.id, fullId));
    expect([p.status, p.cancelReason, p.cancelledBy]).toEqual(["cancelled", "Customer revised the PO", session.id]);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "proforma_invoice"), eq(auditLog.entityId, fullId), eq(auditLog.action, "cancel")));
    expect(a.details).toMatchObject({ reason: "Customer revised the PO" });
    expect(await redirectOf(cancelProforma(f))).toMatch(/err=.*already cancelled/);
    expect(await render(createElement(PrintPage, { params: Promise.resolve({ id: String(fullId) }) }))).toContain("CANCELLED");
  });

  it("mark converted links an invoice of the same order only", async () => {
    const [other] = await t.db.insert(salesInvoices).values({ number: "LBE/INV/TEST/1", customerId, invoiceDate: today, dueDate: today, subtotal: 1, total: 1 }).returning({ id: salesInvoices.id });
    const f = new FormData(); f.set("id", String(advId)); f.set("invoiceId", String(other.id));
    expect(await redirectOf(markProformaConverted(f))).toMatch(/err=Choose an invoice of the same order/);
    const [inv] = await t.db.insert(salesInvoices).values({ number: "LBE/INV/TEST/2", customerId, orderId, invoiceDate: today, dueDate: today, subtotal: 20000, taxAmount: 3600, total: 23600 }).returning({ id: salesInvoices.id });
    f.set("invoiceId", String(inv.id));
    expect(await redirectOf(markProformaConverted(f))).toMatch(/ok=.*converted to invoice LBE\/INV\/TEST\/2/);
    const [p] = await t.db.select().from(proformaInvoices).where(eq(proformaInvoices.id, advId));
    expect([p.status, p.salesInvoiceId]).toEqual(["converted", inv.id]);
  });
});
