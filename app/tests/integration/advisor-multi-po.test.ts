/**
 * v10 client meeting (31 Dec 2026): "I want all these to be ordered in one order."
 * What to buy, Short now: tick items (or a whole customer order), pick the vendor per item, raise one PO per vendor.
 *  - groupForPos: ticked rows + chosen vendors → one PO prefill link per vendor (qty = short qty)
 *  - a PO is linked to a customer order only when all its lines are short for that one order
 *  - rates never reach the browser rows when costs are hidden
 *  - the page shows tick boxes, the vendor choice and the bar only to people who can raise POs
 * Fictional data only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { eq } from "drizzle-orm";
import { customers, items, salesOrders, users, vendorItems, vendors } from "@/db/schema";
import type { Role } from "@/lib/constants";
import type { SessionUser } from "@/lib/session";
import { todayIST } from "@/lib/format";
import { parsePrefillLines } from "@/lib/advisor-core";
import type { ItemShortfall, VendorAdvice } from "@/lib/advisor";
import { MAX_PO_LINES, chosenVendor, groupForPos, ordersOf, toMultiPoRows, type MultiPoRow } from "@/app/(app)/purchase-advisor/_components/multi-po";
import { freshSeededDb, type TestDb } from "./helpers";

// ------------------------------------------------------------------ pure grouping
const row = (itemId: number, orderIds: number[], options: [number, string, number | null][], q = 5): MultiPoRow => ({
  itemId, name: `Test item ${itemId}`, code: `T-${itemId}`, uom: "Nos", qty: q,
  orders: orderIds.map((id) => ({ id, number: `LBE/SO/T${id}`, customerName: `Fictional Customer ${id}` })),
  options: options.map(([vendorId, vendorName, rate]) => ({ vendorId, vendorName, rate })),
});
const query = (href: string) => new URL(href, "https://crm.example.in").searchParams;

describe("groupForPos (one PO per vendor)", () => {
  const rows = [
    row(1, [10], [[100, "Alpha Fire Supplies", 200], [200, "Beta Safety Traders", 180]], 4),
    row(2, [10], [[100, "Alpha Fire Supplies", 50]], 10),
    row(3, [10], [[200, "Beta Safety Traders", 75]], 2),
    row(4, [10], [], 3),
  ];

  it("groups ticked items of one order by the suggested vendor and links each PO to that order", () => {
    const g = groupForPos(rows, [1, 2, 3, 4]);
    expect(g.map((x) => [x.vendorId, x.lines.map((l) => l.itemId)])).toEqual([[100, [1, 2]], [200, [3]], [null, [4]]]);
    expect(g[0].href).toBe("/purchase-orders/new?vendor=100&so=10&lines=1:4,2:10");
    expect(g[1].href).toBe("/purchase-orders/new?vendor=200&so=10&lines=3:2");
    expect(g[2].href).toBe("/purchase-orders/new?so=10&lines=4:3"); // "No vendor yet" comes last, no vendor
    expect(g[0].total).toBe(4 * 200 + 10 * 50);
    expect(parsePrefillLines(query(g[0].href).get("lines"))).toEqual([{ itemId: 1, qty: 4 }, { itemId: 2, qty: 10 }]);
  });

  it("follows the vendor chosen per item; an unknown choice falls back to the suggested vendor", () => {
    const g = groupForPos(rows, [1, 2, 3], { 1: 200, 2: 999 });
    expect(g.map((x) => [x.vendorName, x.lines.map((l) => l.itemId)])).toEqual([["Beta Safety Traders", [1, 3]], ["Alpha Fire Supplies", [2]]]);
    expect(g[0].total).toBe(4 * 180 + 2 * 75);
    // null = choose the vendor on the PO form
    expect(groupForPos(rows, [1], { 1: null }).map((x) => [x.vendorId, query(x.href).get("vendor")])).toEqual([[null, null]]);
    expect(chosenVendor(rows[0], {})?.vendorId).toBe(100);
  });

  it("only ticked rows count; nothing ticked gives no PO", () => {
    expect(groupForPos(rows, [])).toEqual([]);
    expect(groupForPos(rows, [2]).flatMap((x) => x.lines.map((l) => l.itemId))).toEqual([2]);
  });

  it("mixed orders: the PO is not linked to a customer order", () => {
    const mixed = [row(1, [10], [[100, "Alpha Fire Supplies", 200]]), row(2, [11], [[100, "Alpha Fire Supplies", 50]]), row(3, [10, 11], [[200, "Beta Safety Traders", 75]])];
    const g = groupForPos(mixed, [1, 2, 3]);
    expect(g.map((x) => x.salesOrderId)).toEqual([null, null]);
    expect(query(g[0].href).has("so")).toBe(false);
    expect(query(g[1].href).has("so")).toBe(false); // one item short for two orders
    expect(g[0].href).toBe("/purchase-orders/new?vendor=100&lines=1:5,2:5");
  });

  it("hidden costs: no total, same links", () => {
    const hidden = rows.map((r) => ({ ...r, options: r.options.map((o) => ({ ...o, rate: null })) }));
    const g = groupForPos(hidden, [1, 2]);
    expect(g[0].total).toBeNull();
    expect(g[0].href).toBe("/purchase-orders/new?vendor=100&so=10&lines=1:4,2:10");
  });

  it("splits one vendor's PO when it has more lines than the PO form reads", () => {
    const many = Array.from({ length: MAX_PO_LINES + 3 }, (_, i) => row(i + 1, [10], [[100, "Alpha Fire Supplies", 10]], 1));
    const g = groupForPos(many, many.map((r) => r.itemId));
    expect(g.map((x) => [x.lines.length, x.part])).toEqual([[MAX_PO_LINES, { n: 1, of: 2 }], [3, { n: 2, of: 2 }]]);
    expect(parsePrefillLines(query(g[0].href).get("lines"))).toHaveLength(MAX_PO_LINES);
  });

  it("ordersOf lists each customer order with its short items (tick an order to tick its items)", () => {
    const mixed = [row(1, [10], []), row(2, [11, 10], []), row(3, [11], [])];
    expect(ordersOf(mixed).map((o) => [o.id, o.itemIds])).toEqual([[10, [1, 2]], [11, [2, 3]]]);
  });
});

describe("toMultiPoRows", () => {
  const sf = {
    item: { id: 7, code: "T-7", name: "Test valve", size: null, uom: "Nos", groupName: "Test", lastPurchaseRate: null, lastPurchaseDate: null, lastPurchaseVendorId: null, listPrice: null },
    alloc: { onHand: 0, blocked: 0, incoming: 0, demand: 6, short: 6, freeAfter: 0, lines: [
      { orderId: 10, orderNumber: "LBE/SO/T10", customerName: "Fictional Customer", short: 4 },
      { orderId: 11, orderNumber: "LBE/SO/T11", customerName: null, short: 2 },
      { orderId: 12, orderNumber: "LBE/SO/T12", customerName: null, short: 0 },
    ] },
    incomingLines: [],
  } as unknown as ItemShortfall;
  const advice = new Map<number, VendorAdvice>([[7, {
    itemId: 7, trendPct: null, noHistory: false, fallbackRate: null, fallbackSource: null,
    options: [
      { vendorId: 1, vendorName: "Alpha Fire Supplies", lastRate: 120, refRate: 110 },
      { vendorId: 2, vendorName: "Beta Safety Traders", lastRate: null, refRate: null },
    ],
  } as unknown as VendorAdvice]]);

  it("keeps every vendor with its last rate, and only the orders the item is short for", () => {
    const [r] = toMultiPoRows([sf], advice, true);
    expect(r.qty).toBe(6);
    expect(r.orders.map((o) => o.id)).toEqual([10, 11]);
    expect(r.options).toEqual([{ vendorId: 1, vendorName: "Alpha Fire Supplies", rate: 120 }, { vendorId: 2, vendorName: "Beta Safety Traders", rate: null }]);
  });

  it("drops rates when costs are hidden", () => {
    const [r] = toMultiPoRows([sf], advice, false);
    expect(r.options.map((o) => o.rate)).toEqual([null, null]);
    expect(JSON.stringify(r)).not.toContain("120");
  });
});

// ------------------------------------------------------------------ page render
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
async function render(searchParams: Record<string, string> = {}): Promise<string> {
  const Page = (await import("@/app/(app)/purchase-advisor/page")).default as unknown as (p: Record<string, unknown>) => Promise<ReactElement>;
  return renderToStaticMarkup(await resolveTree(createElement(Page, { params: Promise.resolve({}), searchParams: Promise.resolve(searchParams) })) as ReactElement);
}
async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

let itemA = 0;
let itemB = 0;
let orderId = 0;

beforeAll(async () => {
  t = await freshSeededDb();
  for (const r of await t.db.select({ id: users.id, role: users.role }).from(users)) ids[r.role as Role] ??= r.id;
  const [{ id: custId }] = await t.db.insert(customers).values({ name: "Multi PO Test Works", paymentTermsDays: 30, state: "Tamil Nadu" }).returning({ id: customers.id });
  [{ id: itemA }] = await t.db.insert(items).values({ code: "MPO-T-1", name: "Multi PO test sprinkler", system: "general", groupName: "Multi PO test", hsn: "8424" }).returning({ id: items.id });
  [{ id: itemB }] = await t.db.insert(items).values({ code: "MPO-T-2", name: "Multi PO test valve", system: "general", groupName: "Multi PO test", hsn: "8481" }).returning({ id: items.id });
  const [{ id: v1 }] = await t.db.insert(vendors).values({ name: "Zeta Test Fire Traders" }).returning({ id: vendors.id });
  const [{ id: v2 }] = await t.db.insert(vendors).values({ name: "Omega Test Safety Co" }).returning({ id: vendors.id });
  const today = todayIST();
  await t.db.insert(vendorItems).values([
    { vendorId: v1, itemId: itemA, lastRate: 410, lastDate: today },
    { vendorId: v2, itemId: itemA, lastRate: 395, lastDate: today },
    { vendorId: v1, itemId: itemB, lastRate: 1250, lastDate: today },
  ]);
  as("sales");
  const { createOrder } = await import("@/app/(app)/orders/actions");
  const f = fd({ customerId: String(custId), customerPoNumber: "PO-MPO-1", customerPoDate: today, orderDate: today });
  f.set("lines", JSON.stringify([
    { itemId: itemA, description: "Multi PO test sprinkler", qty: 12, uom: "Nos", rate: 600, expectedDate: "", partNo: "" },
    { itemId: itemB, description: "Multi PO test valve", qty: 3, uom: "Nos", rate: 1800, expectedDate: "", partNo: "" },
  ]));
  orderId = Number(/\/orders\/(\d+)\?ok=/.exec(await redirectOf(createOrder(f)))?.[1]);
  expect(orderId).toBeGreaterThan(0);
  // counts in What to buy like an order made before the order acceptance step
  await t.db.update(salesOrders).set({ acceptanceRequired: false }).where(eq(salesOrders.id, orderId));
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("What to buy page: tick and raise one PO per vendor", () => {
  it("purchase sees tick boxes, the order tick, the vendor choice with rates and the PO bar", async () => {
    as("purchase");
    const html = await render();
    expect(html).toContain('aria-label="Select Multi PO test sprinkler"');
    expect(html).toContain('aria-label="Select Multi PO test valve"');
    expect(html).toContain("Select all (");
    expect(html).toMatch(/aria-label="Select all short items of LBE\/SO\/[^"]+"/);
    expect(html).toContain('aria-label="Vendor for Multi PO test sprinkler"');
    expect(html).toContain("Omega Test Safety Co · ₹395");
    expect(html).toContain("Zeta Test Fire Traders · ₹410");
    expect(html).toContain("Another vendor (choose on the PO)");
    expect(html).toContain('data-help="advisor-po-bar"');
    expect(html).toContain("Tick the items to buy together");
    for (const id of ["advisor-select", "advisor-select-order", "advisor-buy-from"]) expect(html).toContain(`data-help="${id}"`);
    // the single-row button still works
    expect(html).toMatch(new RegExp(`href="/purchase-orders/new\\?vendor=\\d+&amp;so=${orderId}&amp;lines=${itemB}:3"`));
  });

  it("people who cannot raise POs see the list without tick boxes", async () => {
    as("sales");
    const html = await render();
    expect(html).toContain("Multi PO test sprinkler");
    expect(html).not.toContain('aria-label="Select Multi PO test sprinkler"');
    expect(html).not.toContain('data-help="advisor-po-bar"');
    expect(html).not.toContain("₹395");
  });
});
