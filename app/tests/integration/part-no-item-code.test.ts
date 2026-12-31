/**
 * v10 client meeting (31 Dec 2026): "it will be safe if you give it like a part number": one code per line that is the
 * same in the BOQ, the order and stock. That code is the item master's code: a line linked to an item prints it as
 * "Part No. <code>"; the customer's own part number on an order line prints as "Customer Part No. <partNo>".
 * A free-text line (no item) prints no "Part No.".
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { desc, eq } from "drizzle-orm";
import { customers, items, proformaInvoices, quotationLines, quotations, salesOrderLines, salesOrders, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import type { SessionUser } from "@/lib/session";
import { todayIST } from "@/lib/format";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role, number>> = {};
const as = (role: Role) => { session = { id: ids[role]!, role, name: role, email: `${role}@lbe.demo` }; };

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({
  getSession: async () => session,
  requireUser: async () => session,
  requireWrite: async (m: string) => {
    const { canWrite } = await import("@/lib/rbac");
    if (!canWrite(session.role, m as never)) throw new Error("You do not have permission for this action");
    return session;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "crm.example.in", "x-forwarded-proto": "https" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/", useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams(),
}));

const { createOrder } = await import("@/app/(app)/orders/actions");
const { createInvoice } = await import("@/app/(app)/billing/actions");
const { createProforma } = await import("@/app/(app)/billing/proformas/actions");
const { loadAcceptance, acceptanceEmailHtml } = await import("@/app/(app)/orders/_lib/acceptance");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | undefined>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v !== undefined) f.set(k, v); return f; };
const today = todayIST();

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
async function render(path: string, params: Record<string, string>, searchParams: Record<string, string> = {}): Promise<string> {
  const Page = (await import(path)).default as unknown as (p: Record<string, unknown>) => Promise<ReactElement>;
  return renderToStaticMarkup(await resolveTree(createElement(Page, { params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) })) as ReactElement);
}

const CODE = "PNT-HV-63";
const LINKED = "Part test landing valve 63 mm";
const FREE = "Part test site painting of hydrant pipes";
/** "Part No." printed for an item code (not the "Customer Part No." label) */
const ourPartNos = (html: string) => [...html.matchAll(/(?<!Customer )Part No\. ([^<\s]+)/g)].map((m) => m[1]);

let custId = 0;
let itemId = 0;
let orderId = 0;
let lineIds: number[] = [];

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  [{ id: custId }] = await t.db.insert(customers).values({ name: "Part Code Test Works", paymentTermsDays: 30, state: "Tamil Nadu" }).returning({ id: customers.id });
  [{ id: itemId }] = await t.db.insert(items).values({ code: CODE, name: "Part test landing valve", system: "general", groupName: "Part test", hsn: "8481" }).returning({ id: items.id });

  // an order with one line linked to the item (customer part no. too) and one free-text line
  as("sales");
  const f = fd({ customerId: String(custId), customerPoNumber: "PO-PNT-1", customerPoDate: today, orderDate: today });
  f.set("lines", JSON.stringify([
    { itemId, description: LINKED, qty: 4, uom: "Nos", rate: 2500, expectedDate: "", partNo: "CUST-LV-7" },
    { itemId: null, description: FREE, qty: 1, uom: "Job", rate: 3000, expectedDate: "", partNo: "" },
  ]));
  const url = await redirectOf(createOrder(f));
  orderId = Number(/\/orders\/(\d+)\?ok=/.exec(url)?.[1]);
  expect(orderId).toBeGreaterThan(0);
  const ls = await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, orderId)).orderBy(salesOrderLines.sortOrder);
  expect(ls.map((l) => l.itemId)).toEqual([itemId, null]);
  lineIds = ls.map((l) => l.id);
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("item code prints as Part No.", () => {
  it("quotation print: the linked line shows Part No. <code>, the free-text line none", async () => {
    const [q] = await t.db.insert(quotations).values({
      number: "LBE/Q/PNT/0001", customerId: custId, status: "draft", quoteDate: today, preparedBy: ids.sales!,
      markupPct: 30, discountPct: 0, gstPct: 18,
    }).returning({ id: quotations.id });
    await t.db.insert(quotationLines).values([
      { quotationId: q.id, sortOrder: 1, itemId, description: LINKED, qty: 4, uom: "Nos", costRate: 1800, supplyRate: 2500, erectionRate: 0 },
      { quotationId: q.id, sortOrder: 2, description: FREE, qty: 1, uom: "Job", costRate: 0, supplyRate: 3000, erectionRate: 0 },
    ]);
    as("admin");
    const html = await render("@/app/(app)/quotations/[id]/print/page", { id: String(q.id) });
    expect(html).toContain(LINKED);
    expect(html).toContain(FREE);
    expect(html).toContain(`Part No. ${CODE}`);
    expect(ourPartNos(html)).toEqual([CODE]);
  });

  it("order page: Part No. <code> and Customer Part No. on the linked line, nothing on the free-text line", async () => {
    as("admin");
    const html = await render("@/app/(app)/orders/[id]/page", { id: String(orderId) });
    expect(html).toContain(`Part No. ${CODE}`);
    expect(html).toContain("Customer Part No. CUST-LV-7");
    expect(ourPartNos(html)).toEqual([CODE]);
  });

  it("order acceptance print and email: both part numbers on the linked line only", async () => {
    await t.db.update(salesOrders).set({ acceptanceRequired: false }).where(eq(salesOrders.id, orderId));
    as("admin");
    const html = await render("@/app/(app)/orders/[id]/acceptance/page", { id: String(orderId) });
    expect(html).toContain("Order Acceptance");
    expect(html).toContain(`Part No. ${CODE}`);
    expect(html).toContain("Customer Part No. CUST-LV-7");
    expect(ourPartNos(html)).toEqual([CODE]);

    const a = await loadAcceptance(t.db, orderId);
    const body = acceptanceEmailHtml(a!, null, "Test Sender");
    expect(body).toContain(`Part No. ${CODE}`);
    expect(body).toContain("Customer Part No. CUST-LV-7");
    expect(ourPartNos(body)).toEqual([CODE]);
  });

  it("proforma print: both part numbers on the linked line only", async () => {
    as("admin");
    const f = fd({ orderId: String(orderId), proformaDate: today, billMode: "full" });
    for (const [i, id] of lineIds.entries()) {
      f.set(`take_${id}`, "on");
      f.set(`qty_${id}`, i === 0 ? "4" : "1");
      f.set(`rate_${id}`, i === 0 ? "2500" : "3000");
      f.set(`gst_${id}`, "18");
    }
    expect(await redirectOf(createProforma(f))).toContain("ok=");
    const [p] = await t.db.select({ id: proformaInvoices.id }).from(proformaInvoices).where(eq(proformaInvoices.orderId, orderId)).orderBy(desc(proformaInvoices.id));
    const html = await render("@/app/(app)/billing/proformas/[id]/print/page", { id: String(p.id) });
    expect(html).toContain(`Part No. ${CODE}`);
    expect(html).toContain("Customer Part No. CUST-LV-7");
    expect(ourPartNos(html)).toEqual([CODE]);
  });

  it("invoice print: both part numbers on the linked line only", async () => {
    as("admin");
    const url = await redirectOf(createInvoice(fd({
      orderId: String(orderId), customerId: String(custId), invoiceDate: today, earlyConfirmed: "1",
      lines: JSON.stringify([
        { orderLineId: lineIds[0], itemId, description: LINKED, unit: "Nos", qty: 4, rate: 2500, gstRate: 18 },
        { orderLineId: lineIds[1], itemId: null, description: FREE, unit: "Job", qty: 1, rate: 3000, gstRate: 18 },
      ]),
    })));
    const invoiceId = Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);
    expect(invoiceId).toBeGreaterThan(0);
    const html = await render("@/app/(app)/billing/invoices/[id]/print/page", { id: String(invoiceId) }, { copies: "1" });
    expect(html).toContain(`Part No. ${CODE}`);
    expect(html).toContain("Customer Part No. CUST-LV-7");
    expect(ourPartNos(html)).toEqual([CODE]);
  });
});
