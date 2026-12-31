/**
 * Client meeting (31 Dec 2026):
 *  A. "Invoice report is not coming": the month's invoices from Billing > Invoices as Excel and as a printable PDF list,
 *     with the list's filters; a month range includes its last day (IST), cancelled invoices are listed and marked.
 *  B. "Stock report": the Stock page with no stock and with stock, and its Excel download.
 *  C. "Integrate the stock in the BOQ": free stock under item-linked lines (quotation editor and Technical BOQ),
 *     from the stock helper, never for free-text lines or for people who may not read stock.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ExcelJS from "exceljs";
import { asc, eq } from "drizzle-orm";
import { customers, items, quotationLines, quotations, salesInvoices, stockAllocations, stockMovements, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role, number>> = {};
const as = (role: Role) => { session = { id: ids[role]!, role, name: role, email: `${role}@lbe.demo` }; };

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({
  getSession: async () => session,
  requireUser: async () => session,
  requireWrite: async () => session,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "crm.example.in" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/", useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams(),
}));

const { GET: invoiceExport } = await import("@/app/(app)/billing/export/invoices/route");
const { GET: stockExport } = await import("@/app/(app)/stock/export/route");
const { parseInvoiceFilters } = await import("@/app/(app)/billing/invoices/_lib/filters");
const { todayIST } = await import("@/lib/format");
const { stockPositions } = await import("@/lib/stock");
const { freeStockHints } = await import("@/lib/stock-hint-server");
const { loadStockHints } = await import("@/lib/stock-hint-actions");
const { stockHintText } = await import("@/lib/stock-hint");

async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveTree));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === "function") {
    let out: unknown;
    try { out = (el.type as (p: unknown) => unknown)(el.props); } catch { return el; }
    if (out instanceof Promise) return resolveTree(await out as ReactNode);
    if (isValidElement(out) || Array.isArray(out) || out == null || typeof out !== "object") return resolveTree(out as ReactNode);
  }
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(el.props)) props[k] = isValidElement(v) || Array.isArray(v) ? await resolveTree(v as ReactNode) : v;
  return createElement(el.type, { ...props, key: el.key });
}
async function render(path: string, searchParams: Record<string, string> = {}, params: Record<string, string> = {}): Promise<string> {
  const Page = (await import(path)).default as unknown as (p: Record<string, unknown>) => Promise<ReactElement>;
  return renderToStaticMarkup(await resolveTree(createElement(Page, { params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) })) as ReactElement);
}

/** The first sheet of an .xlsx response as rows of cell text (row 1 = header). */
async function sheetOf(res: Response): Promise<string[][]> {
  expect(res.headers.get("Content-Type")).toContain("spreadsheetml");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await res.arrayBuffer());
  const ws = wb.worksheets[0];
  const out: string[][] = [];
  ws.eachRow((row) => { out.push((row.values as unknown[]).slice(1).map((v) => (v == null ? "" : String(v)))); });
  return out;
}
const col = (rows: string[][], header: string) => rows[0].indexOf(header);

let custId = 0;
let itemA = 0;
let itemB = 0;

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  [{ id: custId }] = await t.db.insert(customers).values({ name: "Register Test Traders", paymentTermsDays: 30, state: "Tamil Nadu" }).returning({ id: customers.id });
  const inv = (n: number, invoiceDate: string, total: number, status = "issued", paidAmount = 0) => ({
    number: `TEST/REG/${n}`, customerId: custId, invoiceDate, dueDate: invoiceDate, subtotal: round(total / 1.18), taxAmount: round(total - total / 1.18), total, paidAmount, status,
  });
  await t.db.insert(salesInvoices).values([
    inv(1, "2026-11-30", 1180),
    inv(2, "2026-12-01", 2360, "paid", 2360),
    inv(3, "2026-12-15", 5900, "cancelled"),
    inv(4, "2026-12-31", 11800, "partially_paid", 1800),
    inv(5, "2027-01-01", 590),
  ]);
}, 180_000);
afterAll(async () => { vi.useRealTimers(); await t?.close(); });
const round = (n: number) => Math.round(n * 100) / 100;

describe("A. invoice report for a month", () => {
  it("a 1 to 31 Dec range includes the last day and marks the cancelled invoice (Excel)", async () => {
    as("accounts");
    const res = await invoiceExport(new Request(`http://crm.example.in/billing/export/invoices?from=2026-12-01&to=2026-12-31&customer=${custId}`));
    expect(res.headers.get("Content-Disposition")).toContain("sales-invoices-2026-12-01_to_2026-12-31.xlsx");
    const rows = await sheetOf(res);
    const body = rows.slice(1, -1);
    expect(body.map((r) => r[0])).toEqual(["TEST/REG/2", "TEST/REG/3", "TEST/REG/4"]);
    const cancelled = body[1];
    expect(cancelled[col(rows, "Status")]).toBe("Cancelled");
    expect(Number(cancelled[col(rows, "Total")])).toBe(0);
    const total = rows[rows.length - 1];
    expect(total[0]).toBe("Total (3 invoices, 1 cancelled)");
    expect(Number(total[col(rows, "Total")])).toBe(2360 + 11800);
    expect(Number(total[col(rows, "Outstanding")])).toBe(10000);
  });

  it("From after To is swapped, and This month on 31 Dec late evening IST is 1 to 31 Dec", async () => {
    as("accounts");
    const swapped = await sheetOf(await invoiceExport(new Request(`http://crm.example.in/billing/export/invoices?from=2026-12-31&to=2026-12-01&customer=${custId}`)));
    expect(swapped.slice(1, -1).map((r) => r[0])).toEqual(["TEST/REG/2", "TEST/REG/3", "TEST/REG/4"]);
    expect(parseInvoiceFilters({ period: "month" }, "2026-12-31")).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-31T18:20:00Z")); // 23:50 IST, still 31 Dec in India
      expect(todayIST()).toBe("2026-12-31");
      const rows = await sheetOf(await invoiceExport(new Request(`http://crm.example.in/billing/export/invoices?period=month&customer=${custId}`)));
      expect(rows.slice(1, -1).map((r) => r[0])).toEqual(["TEST/REG/2", "TEST/REG/3", "TEST/REG/4"]);
      vi.setSystemTime(new Date("2026-12-31T18:40:00Z")); // 00:10 IST on 1 Jan
      expect(todayIST()).toBe("2027-01-01");
      expect(parseInvoiceFilters({ period: "last_month" }, todayIST())).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("the PDF list prints the same invoices, and the Invoices list links both downloads with its filters", async () => {
    as("accounts");
    const html = await render("@/app/(app)/billing/export/invoices/print/page", { from: "2026-12-01", to: "2026-12-31", customer: String(custId) });
    expect(html).toContain("Sales invoice register");
    expect(html).toContain("1 Dec 2026 to 31 Dec 2026");
    for (const n of ["TEST/REG/2", "TEST/REG/3", "TEST/REG/4"]) expect(html).toContain(n);
    for (const n of ["TEST/REG/1", "TEST/REG/5"]) expect(html).not.toContain(n);
    expect(html).toContain("Cancelled");
    expect(html).toContain("Print or save PDF");

    const list = await render("@/app/(app)/billing/invoices/page", { from: "2026-12-01", to: "2026-12-31", customer: String(custId) });
    const q = `customer=${custId}&amp;from=2026-12-01&amp;to=2026-12-31`;
    expect(list).toContain(`/billing/export/invoices?${q}`);
    expect(list).toContain(`/billing/export/invoices/print?${q}`);
    expect(list).toContain('data-help="inv-download-bar"');
    expect(list).toContain("Download 3 invoices");
  });
});

describe("B. stock report", () => {
  it("loads with no stock at all, and the Excel has only the total row", async () => {
    await t.db.delete(stockAllocations);
    await t.db.delete(stockMovements);
    await t.db.update(items).set({ reorderLevel: 0 }); // no reorder levels either: nothing is tracked
    as("store");
    const html = await render("@/app/(app)/stock/page");
    expect(html).toContain("No stock yet");
    expect(html).toContain("/stock/export");
    const rows = await sheetOf(await stockExport(new Request("http://crm.example.in/stock/export")));
    expect(rows[0]).toContain("Available");
    expect(rows.slice(1)).toEqual([["Total (0 items)"]]);
  });

  it("with stock, the Excel has the page's rows; cost and value only for roles that see them", async () => {
    [{ id: itemA }] = await t.db.insert(items).values({ code: "RPT-A", name: "Report test hose reel", system: "general", groupName: "Report test", uom: "Nos", listPrice: 100 }).returning({ id: items.id });
    [{ id: itemB }] = await t.db.insert(items).values({ code: "RPT-B", name: "Report test valve", system: "general", groupName: "Report test", uom: "Mtr", reorderLevel: 5 }).returning({ id: items.id });
    await t.db.insert(stockMovements).values([
      { itemId: itemA, qty: 12, type: "opening", rate: 100, date: "2026-12-01" },
      { itemId: itemB, qty: 3, type: "opening", rate: 50, date: "2026-12-01" },
    ]);
    await t.db.insert(stockAllocations).values({ itemId: itemA, qty: 2, status: "reserved", notes: "Test reservation" });

    as("store");
    const html = await render("@/app/(app)/stock/page");
    expect(html).toContain("Report test hose reel");
    expect(html).toContain("Report test valve");
    const rows = await sheetOf(await stockExport(new Request("http://crm.example.in/stock/export")));
    expect(rows[0]).not.toContain("Value");
    const a = rows.find((r) => r[0] === "RPT-A")!;
    const b = rows.find((r) => r[0] === "RPT-B")!;
    expect([a[col(rows, "On hand")], a[col(rows, "Reserved")], a[col(rows, "Available")], a[col(rows, "UOM")]]).toEqual(["12", "2", "10", "Nos"]);
    expect([b[col(rows, "Available")], b[col(rows, "Stock level")]]).toEqual(["3", "Low"]);
    expect(rows[rows.length - 1][0]).toBe(`Total (${rows.length - 2} items)`);

    const low = await sheetOf(await stockExport(new Request("http://crm.example.in/stock/export?low=1&q=RPT")));
    expect(low.slice(1, -1).map((r) => r[0])).toEqual(["RPT-B"]);

    as("admin");
    const withCost = await sheetOf(await stockExport(new Request("http://crm.example.in/stock/export?q=RPT-A")));
    expect(withCost[0]).toContain("Value");
    expect(withCost[1][col(withCost, "Value")]).toBe("1200");
  });
});

describe("C. stock in the BOQ", () => {
  it("hints come from the stock helper, only for linked items that exist", async () => {
    const hints = await freeStockHints(t.db, [itemA, itemB, itemA, null, 99_999_999]);
    const pos = await stockPositions(t.db, [itemA, itemB]);
    expect(Object.keys(hints).map(Number).sort()).toEqual([itemA, itemB].sort());
    expect(hints[itemA]).toEqual({ free: pos.get(itemA)!.available, uom: "Nos" });
    expect(hints[itemA].free).toBe(10);
    expect(hints[itemB]).toEqual({ free: 3, uom: "Mtr" });
    expect(stockHintText(hints[itemA])).toBe("In stock: 10 Nos");
    expect(stockHintText({ free: 0, uom: "Nos" })).toBe("Not in stock");
    expect(await freeStockHints(t.db, [])).toEqual({});
  });

  it("the quotation editor's lookup answers people who read stock, and nobody else", async () => {
    as("sales");
    expect(await loadStockHints([itemA])).toEqual({ [itemA]: { free: 10, uom: "Nos" } });
    as("engineer");
    expect(await loadStockHints([itemA])).toEqual({});
    as("sales");
    expect(await loadStockHints([-1] as number[])).toEqual({});
  });

  it("the Technical BOQ editor shows the hint under the linked line only, and not to the site engineer", async () => {
    const [src] = await t.db.select().from(quotations).orderBy(asc(quotations.id)).limit(1);
    const { id: _id, ...rest } = src;
    void _id;
    const [q] = await t.db.insert(quotations).values({ ...rest, number: "LBE/Q/TEST-STOCK", status: "draft", issuedAt: null, revision: 0 }).returning({ id: quotations.id });
    await t.db.insert(quotationLines).values([
      { quotationId: q.id, sortOrder: 1, itemId: itemA, description: "Report test hose reel", qty: 4, uom: "Nos", costRate: 100, supplyRate: 140, erectionRate: 0 },
      { quotationId: q.id, sortOrder: 2, itemId: null, description: "Typed free text line", qty: 1, uom: "Job", costRate: 0, supplyRate: 500, erectionRate: 0 },
    ]);
    as("admin");
    const html = await render("@/app/(app)/tech-boq/[id]/page", {}, { id: String(q.id) });
    expect(html).toContain("Build the BOQ");
    expect(html.match(/data-stock-hint/g)?.length).toBe(1);
    expect(html).toContain("In stock: 10 Nos");

    as("engineer");
    const eng = await render("@/app/(app)/tech-boq/[id]/page", {}, { id: String(q.id) });
    expect(eng).toContain("Build the BOQ");
    expect(eng).not.toContain("data-stock-hint");
    expect(eng).not.toContain("In stock:");
    // nothing was saved or re-priced by looking
    const ls = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id)).orderBy(asc(quotationLines.sortOrder));
    expect(ls.map((l) => l.supplyRate)).toEqual([140, 500]);
  });
});
