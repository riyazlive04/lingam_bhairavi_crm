/**
 * v9 accounts feedback (26 Dec 2026): "while making an invoice the unit is only Nos, we cannot change it" and "we cannot
 * include the customer PO manually". Each invoice line keeps the unit chosen on the form (defaults from the item,
 * printed on the invoice) and an invoice keeps its own customer PO number and date ("Buyer's Order No." / "Dated"),
 * typed on a manual invoice and prefilled from the order otherwise. Both go through the owner-approved edit too.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { eq } from "drizzle-orm";
import { customers, items, salesInvoiceLines, salesInvoices, salesOrderLines, salesOrders, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import type { SessionUser } from "@/lib/session";
import { addDays, todayIST } from "@/lib/format";
import { summariseInvoiceEdit } from "@/lib/invoice-edit";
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

const { createInvoice, saveInvoiceEdit } = await import("@/app/(app)/billing/actions");
const { currentProposal } = await import("@/app/(app)/billing/_lib/invoice-edit-server");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | undefined>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v !== undefined) f.set(k, v); return f; };
const invoiceIdFrom = (url: string) => Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);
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
async function printHtml(id: number): Promise<string> {
  const Page = (await import("@/app/(app)/billing/invoices/[id]/print/page")).default as unknown as (p: Record<string, unknown>) => Promise<ReactElement>;
  return renderToStaticMarkup(await resolveTree(createElement(Page, { params: Promise.resolve({ id: String(id) }), searchParams: Promise.resolve({ copies: "1" }) })) as ReactElement);
}

let customerId = 0;
let pipeId = 0;
let orderId = 0;
let manualId = 0;

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  const [c] = await t.db.insert(customers).values({ name: "UOM PO Test Industries", paymentTermsDays: 30, state: "Tamil Nadu" }).returning({ id: customers.id });
  customerId = c.id;
  [{ id: pipeId }] = await t.db.insert(items).values({ code: "UOM-GI", name: "GI pipe UOM test", system: "general", groupName: "UOM test", uom: "Nos", hsn: "7306" }).returning({ id: items.id });
  // an order with only service lines is always ready to invoice (rule 27)
  const [o] = await t.db.insert(salesOrders).values({ number: "LBE/SO/UOM/1", customerId, orderDate: today, customerPoNumber: "PO-ORDER-11", customerPoDate: "2026-12-01", status: "open", total: 9000 })
    .returning({ id: salesOrders.id });
  orderId = o.id;
  await t.db.insert(salesOrderLines).values([
    { orderId, sortOrder: 1, itemId: null, description: "Erection and commissioning UOM", qty: 1, uom: "Job", rate: 5000 },
    { orderId, sortOrder: 2, itemId: null, description: "Hydrant line testing UOM", qty: 2, uom: "Set", rate: 2000 },
  ]);
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("unit of measure on invoice lines", () => {
  it("saves the unit chosen on each line, not only Nos: item lines, free text, lump sum; blank falls back to the item's", async () => {
    as("accounts");
    const url = await redirectOf(createInvoice(fd({
      customerId: String(customerId), invoiceDate: today, paymentTerms: "30 days", customerPoNumber: "  PO/2026/0457 ", customerPoDate: "2026-12-20",
      lines: JSON.stringify([
        { orderLineId: null, itemId: pipeId, description: "GI pipe UOM test", unit: "Mtr", qty: 18, rate: 450, gstRate: 18 },
        { orderLineId: null, itemId: null, description: "Fabrication of pipe supports", unit: "Kg", qty: 12.5, rate: 120, gstRate: 18 },
        { orderLineId: null, itemId: null, description: "Site supervision", unit: "Lump sum", qty: 1, rate: 3000, gstRate: 18 },
        { orderLineId: null, itemId: pipeId, description: "GI pipe UOM test (spare)", unit: "", qty: 2, rate: 450, gstRate: 18 },
      ]),
    })));
    expect(url).toMatch(/\?ok=/);
    manualId = invoiceIdFrom(url);
    const lines = await t.db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, manualId)).orderBy(salesInvoiceLines.id);
    expect(lines.map((l) => l.unit)).toEqual(["Mtr", "Kg", "LS", null]);
  });

  it("a unit longer than 20 characters is refused with a plain message", async () => {
    as("accounts");
    const url = await redirectOf(createInvoice(fd({
      customerId: String(customerId), invoiceDate: today,
      lines: JSON.stringify([{ orderLineId: null, itemId: null, description: "Odd unit", unit: "x".repeat(21), qty: 1, rate: 10, gstRate: 18 }]),
    })));
    expect(url).toContain("err=A unit can be at most 20 characters");
  });
});

describe("customer PO on invoices", () => {
  it("a manual invoice keeps the PO number and date typed on the form", async () => {
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, manualId));
    expect([inv.orderId, inv.customerPoNumber, inv.customerPoDate]).toEqual([null, "PO/2026/0457", "2026-12-20"]);
  });

  it("the print shows the PO in Buyer's Order No. and the chosen units", async () => {
    const html = await printHtml(manualId);
    expect(html).toContain("PO/2026/0457");
    expect(html).toContain("20-Dec-26");
    expect(html).toMatch(/18 Mtr/);
    expect(html).toMatch(/12\.5 Kg/);
    expect(html).toContain("Lump sum");
    // blank unit: the item's unit
    expect(html).toMatch(/>2 Nos</);
  });

  it("a PO date without a PO number is refused", async () => {
    as("accounts");
    const url = await redirectOf(createInvoice(fd({
      customerId: String(customerId), invoiceDate: today, customerPoDate: "2026-12-20",
      lines: JSON.stringify([{ orderLineId: null, itemId: null, description: "Transport", qty: 1, rate: 500, gstRate: 18 }]),
    })));
    expect(url).toContain("err=Enter the customer's PO number with the PO date");
  });

  it("an order invoice takes the order's PO, or the PO typed over it, and an order line can change its unit", async () => {
    as("accounts");
    const ols = await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, orderId)).orderBy(salesOrderLines.sortOrder);
    // no PO field posted (older form): the order's PO is copied
    const a = invoiceIdFrom(await redirectOf(createInvoice(fd({
      orderId: String(orderId), customerId: String(customerId), invoiceDate: today,
      lines: JSON.stringify([{ orderLineId: ols[0].id, itemId: null, description: ols[0].description, unit: "Job", qty: 1, rate: 5000, gstRate: 18 }]),
    }))));
    // the form prefilled with the order's PO, changed by accounts
    const b = invoiceIdFrom(await redirectOf(createInvoice(fd({
      orderId: String(orderId), customerId: String(customerId), invoiceDate: today, customerPoNumber: "PO-ORDER-11/A", customerPoDate: "2026-12-05",
      lines: JSON.stringify([{ orderLineId: ols[1].id, itemId: null, description: ols[1].description, unit: "Nos", qty: 2, rate: 2000, gstRate: 18 }]),
    }))));
    const got = await t.db.select().from(salesInvoices).where(eq(salesInvoices.orderId, orderId)).orderBy(salesInvoices.id);
    expect(got.map((i) => [i.id, i.customerPoNumber, i.customerPoDate])).toEqual([[a, "PO-ORDER-11", "2026-12-01"], [b, "PO-ORDER-11/A", "2026-12-05"]]);
    const [lb] = await t.db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, b));
    expect(lb.unit).toBe("Nos");
    const html = await printHtml(b);
    expect(html).toContain("PO-ORDER-11/A");
    expect(html).not.toContain("PO-ORDER-11<");
  });
});

describe("editing an invoice: unit and customer PO", () => {
  it("unchanged unit and PO are not a change", async () => {
    as("admin");
    const before = (await currentProposal(t.db, manualId))!;
    expect(before.lines.map((l) => l.unit)).toEqual(["Mtr", "Kg", "LS", "Nos"]);
    expect([before.customerPoNumber, before.customerPoDate]).toEqual(["PO/2026/0457", "2026-12-20"]);
    const url = await redirectOf(saveInvoiceEdit(fd({
      invoiceId: String(manualId), invoiceDate: before.invoiceDate, dueDate: before.dueDate, notes: before.notes ?? "", paymentTerms: before.paymentTerms ?? "",
      customerPoNumber: "PO/2026/0457", customerPoDate: "2026-12-20", reason: "",
      lines: JSON.stringify(before.lines),
    })));
    expect(url).toContain("err=Nothing was changed");
  });

  it("the owner changes a unit and the PO; both are saved and listed in the changes", async () => {
    as("admin");
    const before = (await currentProposal(t.db, manualId))!;
    const lines = before.lines.map((l, i) => (i === 3 ? { ...l, unit: "Rmt" } : l));
    const url = await redirectOf(saveInvoiceEdit(fd({
      invoiceId: String(manualId), invoiceDate: before.invoiceDate, dueDate: addDays(before.invoiceDate, 30), notes: before.notes ?? "", paymentTerms: before.paymentTerms ?? "",
      customerPoNumber: "PO/2026/0457-R1", customerPoDate: "2026-12-22", reason: "Customer revised the PO",
      lines: JSON.stringify(lines),
    })));
    expect(url).toMatch(/\?ok=Invoice .* updated/);
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, manualId));
    expect([inv.customerPoNumber, inv.customerPoDate]).toEqual(["PO/2026/0457-R1", "2026-12-22"]);
    const saved = await t.db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, manualId)).orderBy(salesInvoiceLines.id);
    expect(saved.map((l) => l.unit)).toEqual(["Mtr", "Kg", "LS", "Rmt"]);
    const changes = summariseInvoiceEdit({ ...before, total: before.total }, { ...before, lines, customerPoNumber: "PO/2026/0457-R1", customerPoDate: "2026-12-22", total: before.total });
    expect(changes).toContain("Customer PO PO/2026/0457 dated 2026-12-20 to PO/2026/0457-R1 dated 2026-12-22");
    expect(changes.some((c) => c.startsWith("Added: GI pipe UOM test (spare): 2 Rmt x 450"))).toBe(true);
  });

  it("a request saved before units and PO existed still applies without touching them", () => {
    const base = { invoiceDate: today, dueDate: today, notes: null, total: 100, lines: [{ orderLineId: null, itemId: null, description: "Transport", unit: "Job", qty: 1, rate: 100, gstRate: 0 }] };
    const old = { invoiceDate: today, dueDate: today, notes: null, total: 100, lines: [{ orderLineId: null, itemId: null, description: "Transport", qty: 1, rate: 100, gstRate: 0 }] };
    expect(summariseInvoiceEdit({ ...base, customerPoNumber: "X" }, old)).toEqual([]);
  });
});
