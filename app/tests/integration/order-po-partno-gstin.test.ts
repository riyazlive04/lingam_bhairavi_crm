/**
 * v10 client meeting (31 Dec 2026): "customer order received: PO is important, part numbers, GST numbers".
 *  - a customer order needs the customer's PO number and PO date (New order and Mark won), and one customer PO is one
 *    order: the same PO number on a live order of the same customer is refused
 *  - each order line can carry the customer's part number; it prints on the invoice, proforma and challan
 *  - the GSTIN typed on the order is saved to a customer who has none (checked); an existing GSTIN is never overwritten
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { and, desc, eq } from "drizzle-orm";
import { auditLog, customers, salesOrderLines, salesOrders, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import type { SessionUser } from "@/lib/session";
import { addDays, todayIST } from "@/lib/format";
import { gstinCheckChar } from "@/lib/gstin";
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

const { createOrder, updateOrderLine } = await import("@/app/(app)/orders/actions");
const { createInvoice } = await import("@/app/(app)/billing/actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | undefined>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v !== undefined) f.set(k, v); return f; };
const today = todayIST();
const validGstin = (first14: string) => first14 + gstinCheckChar(first14);
const GSTIN_NEW = validGstin("33AAAAA1111A1Z");
const GSTIN_SAVED = validGstin("33BBBBB2222B1Z");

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

let plainId = 0; // customer without a GSTIN
let savedId = 0; // customer with a GSTIN
const lines = (extra: Record<string, unknown>[] = []) => JSON.stringify([
  { itemId: null, description: "Hydrant valve fitting (part test)", qty: 2, uom: "Nos", rate: 1500, expectedDate: "", partNo: "  HV-2026-07 " },
  { itemId: null, description: "Testing and commissioning (part test)", qty: 1, uom: "Job", rate: 4000, expectedDate: "", partNo: "" },
  ...extra,
]);
const order = (o: Record<string, string | undefined>, l = lines()) => { const f = fd({ orderDate: today, ...o }); f.set("lines", l); return redirectOf(createOrder(f)); };
const orderIdOf = (url: string) => Number(/\/orders\/(\d+)\?ok=/.exec(url)?.[1]);

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  [{ id: plainId }] = await t.db.insert(customers).values({ name: "PO Part Test Works", paymentTermsDays: 30, state: "Tamil Nadu" }).returning({ id: customers.id });
  [{ id: savedId }] = await t.db.insert(customers).values({ name: "PO Part Saved GST Ltd", paymentTermsDays: 30, state: "Tamil Nadu", gstin: GSTIN_SAVED }).returning({ id: customers.id });
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("customer PO on a new order", () => {
  it("needs the PO number and the PO date", async () => {
    as("sales");
    expect(await order({ customerId: String(plainId), customerPoNumber: "", customerPoDate: today })).toContain("err=Enter the customer's PO number");
    expect(await order({ customerId: String(plainId), customerPoNumber: "PO-PT-1", customerPoDate: "" })).toContain("err=Enter the customer's PO date");
    expect(await order({ customerId: String(plainId), customerPoNumber: "PO-PT-1", customerPoDate: addDays(today, 5) })).toContain("err=The PO date cannot be in the future");
  });

  it("saves the order with the PO, the part numbers (trimmed) and the GSTIN typed for a customer who had none", async () => {
    as("sales");
    const url = await order({ customerId: String(plainId), customerPoNumber: "PO-PT-1", customerPoDate: today, customerGstin: GSTIN_NEW.toLowerCase() });
    expect(url).toMatch(/\?ok=Order .* created/);
    const id = orderIdOf(url);
    const [o] = await t.db.select().from(salesOrders).where(eq(salesOrders.id, id));
    expect([o.customerPoNumber, o.customerPoDate]).toEqual(["PO-PT-1", today]);
    const ls = await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, id)).orderBy(salesOrderLines.sortOrder);
    expect(ls.map((l) => l.partNo)).toEqual(["HV-2026-07", null]);
    expect((await t.db.select().from(customers).where(eq(customers.id, plainId)))[0].gstin).toBe(GSTIN_NEW);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "customer"), eq(auditLog.entityId, plainId))).orderBy(desc(auditLog.id)).limit(1);
    expect(a.details).toMatchObject({ gstin: GSTIN_NEW, via: `order ${o.number}` });
  });

  it("refuses the same PO number again for the same customer (case and spaces ignored), but not for another customer", async () => {
    as("sales");
    const again = await order({ customerId: String(plainId), customerPoNumber: " po-pt-1 ", customerPoDate: today });
    expect(again).toMatch(/err=PO po-pt-1 is already on order .* for this customer/);
    expect(await order({ customerId: String(savedId), customerPoNumber: "PO-PT-1", customerPoDate: today })).toMatch(/\?ok=/);
  });

  it("a PO on a cancelled order can be used again", async () => {
    as("admin");
    const first = orderIdOf(await order({ customerId: String(plainId), customerPoNumber: "PO-PT-CXL", customerPoDate: today }));
    await t.db.update(salesOrders).set({ status: "cancelled" }).where(eq(salesOrders.id, first));
    expect(await order({ customerId: String(plainId), customerPoNumber: "PO-PT-CXL", customerPoDate: today })).toMatch(/\?ok=/);
  });
});

describe("customer GSTIN on the order", () => {
  it("a wrong GSTIN is refused and nothing is saved", async () => {
    as("sales");
    const [c] = await t.db.insert(customers).values({ name: "PO Part No GST Yet", paymentTermsDays: 30 }).returning({ id: customers.id });
    const bad = GSTIN_NEW.slice(0, 14) + (GSTIN_NEW.endsWith("A") ? "B" : "A");
    const url = await order({ customerId: String(c.id), customerPoNumber: "PO-PT-BAD", customerPoDate: today, customerGstin: bad });
    expect(url).toContain("err=");
    expect(url).not.toContain("ok=");
    expect((await t.db.select().from(customers).where(eq(customers.id, c.id)))[0].gstin).toBeNull();
    expect(await t.db.select().from(salesOrders).where(eq(salesOrders.customerPoNumber, "PO-PT-BAD"))).toHaveLength(0);
    // blank is fine for an unregistered customer
    expect(await order({ customerId: String(c.id), customerPoNumber: "PO-PT-BLANK", customerPoDate: today, customerGstin: "" })).toMatch(/\?ok=/);
    expect((await t.db.select().from(customers).where(eq(customers.id, c.id)))[0].gstin).toBeNull();
  });

  it("never overwrites a GSTIN the customer already has", async () => {
    as("sales");
    expect(await order({ customerId: String(savedId), customerPoNumber: "PO-PT-KEEP", customerPoDate: today, customerGstin: GSTIN_NEW })).toMatch(/\?ok=/);
    expect((await t.db.select().from(customers).where(eq(customers.id, savedId)))[0].gstin).toBe(GSTIN_SAVED);
  });

  it("the new order form shows the saved GSTIN and asks for it when missing", async () => {
    as("sales");
    const html = await render("@/app/(app)/orders/new/page", {});
    expect(html).toContain("Customer GSTIN");
    expect(html).toContain("Customer part no.");
    expect(html).toMatch(/name="customerPoNumber"[^>]*required|required[^>]*name="customerPoNumber"/);
    expect(html).toMatch(/name="customerPoDate"[^>]*required|required[^>]*name="customerPoDate"/);
  });
});

describe("part number through the order, invoice and challan", () => {
  it("can be changed on an order line and prints on the order invoice", async () => {
    as("sales");
    const id = orderIdOf(await order({ customerId: String(savedId), customerPoNumber: "PO-PT-INV", customerPoDate: today }));
    const ls = await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, id)).orderBy(salesOrderLines.sortOrder);
    expect(await redirectOf(updateOrderLine(fd({ orderId: String(id), lineId: String(ls[1].id), status: "pending", expectedDate: "", remarks: "", partNo: " TC-99 " }))))
      .toContain("ok=Line updated");
    expect((await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.id, ls[1].id)))[0].partNo).toBe("TC-99");
    // an update form without the field (older page) keeps the part number
    await redirectOf(updateOrderLine(fd({ orderId: String(id), lineId: String(ls[0].id), status: "pending", expectedDate: "", remarks: "x" })));
    expect((await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.id, ls[0].id)))[0].partNo).toBe("HV-2026-07");

    const orderHtml = await render("@/app/(app)/orders/[id]/page", { id: String(id) });
    expect(orderHtml).toContain("Customer Part No. HV-2026-07");

    as("accounts");
    const url = await redirectOf(createInvoice(fd({
      orderId: String(id), customerId: String(savedId), invoiceDate: today,
      lines: JSON.stringify([
        { orderLineId: ls[1].id, itemId: null, description: ls[1].description, unit: "Job", qty: 1, rate: 4000, gstRate: 18 },
      ]),
    })));
    const invoiceId = Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);
    expect(invoiceId).toBeGreaterThan(0);
    const html = await render("@/app/(app)/billing/invoices/[id]/print/page", { id: String(invoiceId) }, { copies: "1" });
    expect(html).toContain("Customer Part No. TC-99");
    expect(html).toContain("PO-PT-INV");
    expect(html).toContain(GSTIN_SAVED);
  });
});

describe("the shared duplicate PO check (New order and Mark won)", () => {
  it("finds a live order with the PO and words the refusal", async () => {
    const { orderWithPo, duplicatePoMessage } = await import("@/lib/orders");
    expect(await orderWithPo(t.db, plainId, "PO-PT-1")).toMatch(/./);
    expect(await orderWithPo(t.db, plainId, "PO-NEVER-USED")).toBeNull();
    expect(duplicatePoMessage("PO-1", "SO-9")).toContain("PO PO-1 is already on order SO-9");
  });
});
