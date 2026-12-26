/**
 * Every printed document renders from the real page components on the demo data and carries the company logo
 * (set PRINT_OUT=<folder> to also write each page's HTML for a Chrome headless print check):
 *   tax invoice, bill of supply as cash bill, proforma, purchase order, delivery challan, quotation, AMC contract,
 *   visit report, fire extinguishers monthly report, blank sheet, master list, hydrant sheet, receipt, statement,
 *   credit note, debit note, site survey, technical BOQ (and Form 3, the customer's own application, without it).
 * Also the QR rule on bills: UPI "Scan to pay" when the company has a UPI ID, else the invoice verification QR, and
 * the public invoice verification page shows only number, date, masked customer, total and status.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import {
  amcContracts, amcVisits, deliveries, extinguisherAssets, payments, purchaseOrders, purchaseReturns, quotations, salesInvoices, salesOrderLines,
  salesOrders, salesReturns, settings, siteSurveys, users,
} from "@/db/schema";
import { todayIST } from "@/lib/format";
import { invoiceVerifyToken } from "@/lib/invoice-verify";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "crm.example.in", "x-forwarded-proto": "https" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/", useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams(),
}));

type Page = (props: Record<string, unknown>) => Promise<ReactElement>;
const PAGES: Record<string, () => Promise<{ default: unknown }>> = {
  "billing/invoices/[id]/print/page": () => import("@/app/(app)/billing/invoices/[id]/print/page"),
  "billing/invoices/[id]/cash-bill/page": () => import("@/app/(app)/billing/invoices/[id]/cash-bill/page"),
  "billing/proformas/[id]/print/page": () => import("@/app/(app)/billing/proformas/[id]/print/page"),
  "purchase-orders/[id]/print/page": () => import("@/app/(app)/purchase-orders/[id]/print/page"),
  "orders/[id]/challan/[deliveryId]/page": () => import("@/app/(app)/orders/[id]/challan/[deliveryId]/page"),
  "quotations/[id]/print/page": () => import("@/app/(app)/quotations/[id]/print/page"),
  "amc/[id]/print/page": () => import("@/app/(app)/amc/[id]/print/page"),
  "amc/[id]/visits/[visitId]/print/page": () => import("@/app/(app)/amc/[id]/visits/[visitId]/print/page"),
  "amc/[id]/visits/[visitId]/extinguishers/print/page": () => import("@/app/(app)/amc/[id]/visits/[visitId]/extinguishers/print/page"),
  "amc/[id]/extinguishers/print/page": () => import("@/app/(app)/amc/[id]/extinguishers/print/page"),
  "amc/[id]/extinguishers/master/page": () => import("@/app/(app)/amc/[id]/extinguishers/master/page"),
  "amc/[id]/hydrant-sheet/page": () => import("@/app/(app)/amc/[id]/hydrant-sheet/page"),
  "billing/receipts/[paymentId]/page": () => import("@/app/(app)/billing/receipts/[paymentId]/page"),
  "billing/receivables/[customerId]/page": () => import("@/app/(app)/billing/receivables/[customerId]/page"),
  "returns/[id]/print/page": () => import("@/app/(app)/returns/[id]/print/page"),
  "returns/vendor/[id]/print/page": () => import("@/app/(app)/returns/vendor/[id]/print/page"),
  "site-surveys/[id]/print/page": () => import("@/app/(app)/site-surveys/[id]/print/page"),
  "site-surveys/[id]/form3/page": () => import("@/app/(app)/site-surveys/[id]/form3/page"),
  "tech-boq/[id]/page": () => import("@/app/(app)/tech-boq/[id]/page"),
};
const page = async (p: string) => (await PAGES[p]()).default as Page;

/** Resolves async server components in the tree so renderToStaticMarkup can print them. */
async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveTree));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === "function") {
    let out: unknown;
    // client components (hooks) cannot be called outside a render: leave them for renderToStaticMarkup
    try { out = (el.type as (p: unknown) => unknown)(el.props); } catch { return el; }
    if (out instanceof Promise) return resolveTree(await out as ReactNode);
    if (isValidElement(out) || Array.isArray(out) || out == null || typeof out !== "object") return resolveTree(out as ReactNode);
  }
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(el.props)) props[k] = isValidElement(v) || Array.isArray(v) ? await resolveTree(v as ReactNode) : v;
  return createElement(el.type, { ...props, key: el.key });
}

async function render(name: string, el: ReactElement): Promise<string> {
  const html = renderToStaticMarkup(await resolveTree(el) as ReactElement);
  const out = process.env.PRINT_OUT;
  if (out) {
    const css = fs.readFileSync(path.resolve("src/app/globals.css"), "utf8");
    const pf = css.slice(css.indexOf("/* ------------------------------------------------------------------ client-format prints"), css.indexOf("/* ======================================================================== Contextual help"));
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `${name}.html`), `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 12mm; } body { margin: 0; } .no-print { display: none !important; }
${pf}</style></head><body>${html}</body></html>`);
  }
  return html;
}
const params = (o: Record<string, string>) => ({ params: Promise.resolve(o), searchParams: Promise.resolve({}) });
/** a logo image: an uploaded data URL or a bundled brand file */
const LOGO = /<img[^>]+src="(data:image\/|\/brand\/)/;

const ids: Record<string, number> = {};

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" } as SessionUser;
  const first = async <T extends { id: number }>(q: Promise<T[]>) => (await q)[0]?.id ?? 0;
  ids.invoice = await first(t.db.select({ id: salesInvoices.id }).from(salesInvoices).where(and(ne(salesInvoices.status, "cancelled"), eq(salesInvoices.docType, "tax_invoice"))).orderBy(asc(salesInvoices.id)).limit(1));
  ids.cashBill = await first(t.db.select({ id: salesInvoices.id }).from(salesInvoices).where(and(ne(salesInvoices.status, "cancelled"), ne(salesInvoices.id, ids.invoice))).orderBy(asc(salesInvoices.id)).limit(1));
  await t.db.update(salesInvoices).set({ docType: "bill_of_supply", taxAmount: 0 }).where(eq(salesInvoices.id, ids.cashBill));
  ids.po = await first(t.db.select({ id: purchaseOrders.id }).from(purchaseOrders).orderBy(asc(purchaseOrders.id)).limit(1));
  const [dc] = await t.db.select({ id: deliveries.id, orderId: deliveries.orderId }).from(deliveries).orderBy(asc(deliveries.id)).limit(1);
  ids.delivery = dc.id; ids.deliveryOrder = dc.orderId ?? 0;
  ids.quote = await first(t.db.select({ id: quotations.id }).from(quotations).where(ne(quotations.status, "draft")).orderBy(asc(quotations.id)).limit(1));
  // the demo extinguishers are not on a contract yet: put 40 of them on the first contract (two sites, so it runs long)
  const [ct] = await t.db.select({ id: amcContracts.id, customerId: amcContracts.customerId }).from(amcContracts).orderBy(asc(amcContracts.id)).limit(1);
  ids.amc = ct.id;
  const assets = await t.db.select({ id: extinguisherAssets.id }).from(extinguisherAssets).orderBy(asc(extinguisherAssets.id)).limit(40);
  for (const [i, a] of assets.entries()) {
    await t.db.update(extinguisherAssets).set({ contractId: ct.id, customerId: ct.customerId, status: "active", site: i < 28 ? "Main plant" : "Warehouse" }).where(eq(extinguisherAssets.id, a.id));
  }
  const [v] = await t.db.select({ id: amcVisits.id, contractId: amcVisits.contractId }).from(amcVisits).where(eq(amcVisits.status, "done")).orderBy(asc(amcVisits.id)).limit(1);
  ids.visit = v.id; ids.visitContract = v.contractId;
  const [extVisit] = await t.db.insert(amcVisits).values({ contractId: ids.amc, scheduledDate: todayIST(), doneDate: todayIST(), status: "done" }).returning({ id: amcVisits.id });
  ids.extVisit = extVisit.id;
  ids.receipt = await first(t.db.select({ id: payments.id }).from(payments).where(eq(payments.direction, "in")).orderBy(asc(payments.id)).limit(1));
  const [rc] = await t.db.select({ customerId: payments.customerId }).from(payments).where(eq(payments.id, ids.receipt));
  ids.customer = rc.customerId ?? 0;
  ids.creditNote = await first(t.db.select({ id: salesReturns.id }).from(salesReturns).orderBy(asc(salesReturns.id)).limit(1));
  ids.debitNote = await first(t.db.select({ id: purchaseReturns.id }).from(purchaseReturns).orderBy(asc(purchaseReturns.id)).limit(1));
  const surveys = await t.db.select({ id: siteSurveys.id, status: siteSurveys.status, result: siteSurveys.result }).from(siteSurveys).orderBy(asc(siteSurveys.id));
  ids.survey = surveys.find((x) => (x.status === "approved" || x.status === "quoted") && (x.result as { final?: unknown } | null)?.final)?.id ?? 0;
  ids.contract = await first(t.db.select({ id: amcContracts.id }).from(amcContracts).orderBy(asc(amcContracts.id)).limit(1));
  // a proforma on an order with lines (the order with the most lines, so the print runs long)
  const [o] = await t.db.select({ id: salesOrders.id }).from(salesOrders).innerJoin(salesOrderLines, eq(salesOrderLines.orderId, salesOrders.id))
    .where(ne(salesOrders.status, "cancelled")).groupBy(salesOrders.id).orderBy(sql`count(*) desc`).limit(1);
  const ols = await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, o.id));
  const { createProforma } = await import("@/app/(app)/billing/proformas/actions");
  const f = new FormData();
  f.set("orderId", String(o.id)); f.set("proformaDate", todayIST()); f.set("billMode", "percent"); f.set("billPct", "30");
  for (const l of ols) { f.set(`take_${l.id}`, "on"); f.set(`qty_${l.id}`, String(l.qty)); f.set(`rate_${l.id}`, String(l.rate)); f.set(`gst_${l.id}`, "18"); }
  try { await createProforma(f); } catch (e) { ids.proforma = Number(/\/billing\/proformas\/(\d+)\?ok=/.exec(String((e as Error).message))?.[1]); }
  for (const [k, v2] of Object.entries(ids)) expect(v2, k).toBeGreaterThan(0);
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("every print carries the logo and renders", () => {
  const cases: [string, string, () => Record<string, string>][] = [
    ["tax-invoice", "billing/invoices/[id]/print/page", () => ({ id: String(ids.invoice) })],
    ["cash-bill", "billing/invoices/[id]/cash-bill/page", () => ({ id: String(ids.cashBill) })],
    ["proforma", "billing/proformas/[id]/print/page", () => ({ id: String(ids.proforma) })],
    ["purchase-order", "purchase-orders/[id]/print/page", () => ({ id: String(ids.po) })],
    ["delivery-challan", "orders/[id]/challan/[deliveryId]/page", () => ({ id: String(ids.deliveryOrder), deliveryId: String(ids.delivery) })],
    ["quotation", "quotations/[id]/print/page", () => ({ id: String(ids.quote) })],
    ["amc-contract", "amc/[id]/print/page", () => ({ id: String(ids.contract) })],
    ["amc-visit-report", "amc/[id]/visits/[visitId]/print/page", () => ({ id: String(ids.visitContract), visitId: String(ids.visit) })],
    ["amc-extinguisher-report", "amc/[id]/visits/[visitId]/extinguishers/print/page", () => ({ id: String(ids.amc), visitId: String(ids.extVisit) })],
    ["amc-extinguisher-blank", "amc/[id]/extinguishers/print/page", () => ({ id: String(ids.amc) })],
    ["amc-extinguisher-master", "amc/[id]/extinguishers/master/page", () => ({ id: String(ids.amc) })],
    ["amc-hydrant-sheet", "amc/[id]/hydrant-sheet/page", () => ({ id: String(ids.amc) })],
    ["receipt", "billing/receipts/[paymentId]/page", () => ({ paymentId: String(ids.receipt) })],
    ["customer-statement", "billing/receivables/[customerId]/page", () => ({ customerId: String(ids.customer) })],
    ["credit-note", "returns/[id]/print/page", () => ({ id: String(ids.creditNote) })],
    ["debit-note", "returns/vendor/[id]/print/page", () => ({ id: String(ids.debitNote) })],
    ["site-survey", "site-surveys/[id]/print/page", () => ({ id: String(ids.survey) })],
    ["technical-boq", "tech-boq/[id]/page", () => ({ id: String(ids.quote) })],
  ];
  for (const [name, p, args] of cases) {
    it(name, async () => {
      const Page = await page(p);
      const html = await render(name, createElement(Page, params(args())));
      expect(html, name).toMatch(LOGO);
    });
  }
});

describe("other prints", () => {
  it("fire licence application (Form 3) renders; it is the customer's own application, so no company logo", async () => {
    const html = await render("site-survey-form3", createElement(await page("site-surveys/[id]/form3/page"), params({ id: String(ids.survey) })));
    expect(html).toContain("FORM OF APPLICATION FOR APPLYING FIRE LICENSE");
  });
  it("the quotation print no longer carries the verification QR (client, 26 Dec 2026)", async () => {
    const [d] = await t.db.select({ id: quotations.id }).from(quotations).where(eq(quotations.status, "draft")).limit(1);
    const html = await render("quotation-draft", createElement(await page("quotations/[id]/print/page"), params({ id: String(d.id) })));
    expect(html).toContain("BILL OF QUANTITIES");
    expect(html).not.toContain("Verify this quotation");
    expect(html).not.toContain("https://crm.example.in/verify/");
  });
});

describe("QR on bills", () => {
  it("no UPI ID: the tax invoice prints the verification QR; with one, the UPI pay QR", async () => {
    const Page = await page("billing/invoices/[id]/print/page");
    const html = await render("tax-invoice", createElement(Page, params({ id: String(ids.invoice) })));
    expect(html).toContain('data-qr="verify"');
    expect(html).toContain(`https://crm.example.in/verify/invoice/${invoiceVerifyToken(ids.invoice)}`);
    expect(html).toContain("Scan to verify");
    const [row] = await t.db.select().from(settings).where(eq(settings.key, "company"));
    const profile = { ...(row?.value as Record<string, unknown> ?? {}), upiId: "lbe@okaxis" };
    await t.db.insert(settings).values({ key: "company", value: profile }).onConflictDoUpdate({ target: settings.key, set: { value: profile } });
    const withUpi = await render("tax-invoice-upi", createElement(Page, params({ id: String(ids.invoice) })));
    expect(withUpi).toContain('data-qr="upi"');
    expect(withUpi).toContain("Scan to pay");
    const cash = await render("cash-bill-upi", createElement(await page("billing/invoices/[id]/cash-bill/page"), params({ id: String(ids.cashBill) })));
    expect(cash).toContain('data-qr="upi"');
  });

  it("the public invoice check shows only number, date, masked customer, total and status; a bad token shows not found", async () => {
    const Verify = (await import("@/app/verify/invoice/[token]/page")).default;
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, ids.invoice));
    const html = await render("verify-invoice", createElement(Verify, { params: Promise.resolve({ token: invoiceVerifyToken(ids.invoice) }) }) as ReactElement);
    expect(html).toContain(inv.number);
    expect(html).toContain("Invoice verification");
    expect(html).not.toContain("GSTIN");
    const bad = await render("verify-invoice-bad", createElement(Verify, { params: Promise.resolve({ token: `${ids.invoice.toString(36)}.AAAAAAAAAAAAAAAAAAAAAA` }) }) as ReactElement);
    expect(bad).toContain("Invoice not found");
    expect(bad).not.toContain(inv.number);
  });
});
