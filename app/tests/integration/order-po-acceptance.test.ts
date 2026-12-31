/**
 * v10 client meeting (31 Dec 2026): "after the quotation is approved Sales sends the sales order; the given PO and the
 * sales order are cross-checked; the order acceptance is sent to the customer; then it comes to What to buy".
 *  - a new order needs the PO copy and Sales' check (5 ticks, PO value); a PO value that differs waits for the owner
 *  - the order acceptance (print, email, or marked sent by WhatsApp / by hand) is available only after the check
 *  - What to buy counts a new order only after the order acceptance is sent; older orders count as before
 *  - free-text order lines are linked to an item automatically when the text matches one item, or from What to buy
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { and, desc, eq } from "drizzle-orm";
import { alerts, auditLog, customers, emailOutbox, items, salesOrderFiles, salesOrderLines, salesOrders, users } from "@/db/schema";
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
const po = await import("@/app/(app)/orders/po-actions");
const { shortfalls } = await import("@/lib/advisor");
const { orderLinesToLink, ordersAwaitingAcceptance } = await import("@/lib/orders");
const { buyReady } = await import("@/lib/order-acceptance");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | Blob | undefined>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v !== undefined) f.set(k, v); return f; };
const today = todayIST();
const TICKS = { chkItems: "on", chkQty: "on", chkRates: "on", chkGst: "on", chkTerms: "on" };
const pdf = () => new File([new TextEncoder().encode("%PDF-1.4\n% customer PO test\n")], "Customer PO.pdf", { type: "application/pdf" });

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

let custId = 0;
let itemId = 0;
let n = 0;
/** A new order with one line typed as the item's exact name (auto-linked) and one service line. Returns the order id. */
async function newOrder(rate = 1000, quantity = 5): Promise<number> {
  as("sales");
  n++;
  const f = fd({ customerId: String(custId), customerPoNumber: `PO-ACC-${n}`, customerPoDate: today, orderDate: today });
  f.set("lines", JSON.stringify([
    { itemId: null, description: "  Acceptance  test   HOSE reel ", qty: quantity, uom: "Nos", rate, expectedDate: "", partNo: "HR-9" },
    { itemId: null, description: "Installation of acceptance test hose reel", qty: 1, uom: "Job", rate: 0, expectedDate: "", partNo: "" },
  ]));
  const url = await redirectOf(createOrder(f));
  const id = Number(/\/orders\/(\d+)\?ok=/.exec(url)?.[1]);
  expect(id).toBeGreaterThan(0);
  return id;
}
const orderRow = async (id: number) => (await t.db.select().from(salesOrders).where(eq(salesOrders.id, id)))[0];
const demandFor = async (orderId: number) => {
  const [s] = await shortfalls(t.db, [itemId]);
  return s ? s.alloc.lines.filter((l) => l.orderId === orderId).reduce((a, l) => a + l.need, 0) : 0;
};

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  [{ id: custId }] = await t.db.insert(customers).values({ name: "PO Acceptance Test Works", paymentTermsDays: 30, state: "Tamil Nadu", email: "buyer@example.in" }).returning({ id: customers.id });
  [{ id: itemId }] = await t.db.insert(items).values({ code: "ACC-HR-1", name: "Acceptance test hose reel", system: "general", groupName: "Acceptance test", hsn: "8424" }).returning({ id: items.id });
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("new order: auto-link and What to buy gating", () => {
  it("links a line whose text matches one item's name (case and spaces ignored), leaves the service line free, and needs the acceptance", async () => {
    const id = await newOrder();
    const o = await orderRow(id);
    expect(o.acceptanceRequired).toBe(true);
    const ls = await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, id)).orderBy(salesOrderLines.sortOrder);
    expect(ls.map((l) => l.itemId)).toEqual([itemId, null]);
    expect(await demandFor(id)).toBe(0);
    expect((await ordersAwaitingAcceptance(t.db)).map((w) => w.id)).toContain(id);
    // not buy-ready yet, so its free line is not listed to link either
    expect((await orderLinesToLink(t.db, buyReady())).some((l) => l.orderId === id)).toBe(false);
  });

  it("an order made before this step (acceptance not required) still counts", async () => {
    const id = await newOrder();
    await t.db.update(salesOrders).set({ acceptanceRequired: false }).where(eq(salesOrders.id, id));
    expect(await demandFor(id)).toBe(5);
  });
});

describe("PO check and order acceptance", () => {
  let id = 0;
  beforeAll(async () => { id = await newOrder(1000, 5); }); // order value 5,000 before GST

  it("Store cannot check the PO; Sales must upload the PO copy first", async () => {
    as("store");
    expect(await redirectOf(po.checkCustomerPo(fd({ orderId: String(id), poValue: "5000", ...TICKS })))).toContain("err=Only Sales, Accounts or the Owner can check the customer PO");
    as("sales");
    expect(await redirectOf(po.checkCustomerPo(fd({ orderId: String(id), poValue: "5000", ...TICKS })))).toContain("err=Upload the customer's PO copy first");
    expect(await po.uploadOrderFile(fd({ id: String(id), file: new File([new Uint8Array([1, 2, 3])], "x.txt") }))).toEqual({ error: expect.stringContaining("Only PDF") });
    expect(await po.uploadOrderFile(fd({ id: String(id), file: pdf() }))).toEqual({});
  });

  it("the order acceptance is blocked until the PO is checked", async () => {
    as("sales");
    expect(await redirectOf(po.markAcceptanceSent(fd({ orderId: String(id), via: "whatsapp" })))).toContain("err=Check the customer's PO first");
    expect(await render("@/app/(app)/orders/[id]/acceptance/page", { id: String(id) })).toContain("Not ready yet");
  });

  it("needs every tick, and a note when the PO value differs; then it waits for the owner", async () => {
    as("sales");
    const fourTicks: Record<string, string> = { ...TICKS };
    delete fourTicks.chkGst;
    expect(await redirectOf(po.checkCustomerPo(fd({ orderId: String(id), poValue: "5000", ...fourTicks })))).toContain("err=Tick every check: gst");
    expect(await redirectOf(po.checkCustomerPo(fd({ orderId: String(id), poValue: "5,400", ...TICKS })))).toContain("err=The PO value differs from the order");
    const ok = await redirectOf(po.checkCustomerPo(fd({ orderId: String(id), poValue: "₹ 5,400", note: "PO has 400 freight", ...TICKS })));
    expect(ok).toContain("waits for the owner's approval");
    const o = await orderRow(id);
    expect([o.poValue, o.poCheckedBy, o.poApprovedAt]).toEqual([5400, ids.sales, null]);
    expect(await redirectOf(po.markAcceptanceSent(fd({ orderId: String(id), via: "whatsapp" })))).toContain("err=The PO value differs: the owner must approve it first");
    expect(await redirectOf(po.approvePoDifference(fd({ orderId: String(id) })))).toContain("err=Only the owner");
  });

  it("the owner approves; the acceptance prints with the part number; marking it sent puts the order in What to buy", async () => {
    as("admin");
    expect(await redirectOf(po.approvePoDifference(fd({ orderId: String(id) })))).toContain("ok=PO difference approved");
    const html = await render("@/app/(app)/orders/[id]/acceptance/page", { id: String(id) });
    expect(html).toContain("Order Acceptance");
    expect(html).toContain("Customer Part No. HR-9");
    expect(html).toContain("Part No. ACC-HR-1"); // the auto-linked item's code
    expect(html).toContain("PO-ACC-");
    as("sales");
    expect(await redirectOf(po.markAcceptanceSent(fd({ orderId: String(id), via: "email" })))).toContain("err=Choose how");
    expect(await redirectOf(po.markAcceptanceSent(fd({ orderId: String(id), via: "whatsapp" })))).toContain("ok=Order acceptance marked as sent (WhatsApp)");
    const o = await orderRow(id);
    expect([o.acceptanceSentVia, o.acceptanceSentBy]).toEqual(["whatsapp", ids.sales]);
    expect(await demandFor(id)).toBe(5);
    expect((await ordersAwaitingAcceptance(t.db)).map((w) => w.id)).not.toContain(id);
    // the PO cannot be checked again, and only the owner can remove the PO copy now
    expect(await redirectOf(po.checkCustomerPo(fd({ orderId: String(id), poValue: "5000", ...TICKS })))).toContain("err=The order acceptance has already been sent");
    const [f] = await t.db.select({ id: salesOrderFiles.id }).from(salesOrderFiles).where(eq(salesOrderFiles.orderId, id));
    expect(await redirectOf(po.removeOrderFile(fd({ id: String(id), fileId: String(f.id) })))).toContain("err=The order acceptance has been sent");
  });

  it("the order page shows the card with who checked and sent it", async () => {
    as("admin");
    const html = await render("@/app/(app)/orders/[id]/page", { id: String(id) }, {});
    expect(html).toContain("Customer PO and order acceptance");
    expect(html).toContain("Order acceptance sent");
    expect(html).toContain("Customer PO.pdf");
  });

  it("a matching PO needs no approval and the acceptance can be emailed (queued in the outbox)", async () => {
    const id2 = await newOrder(200, 10); // 2,000
    as("sales");
    await po.uploadOrderFile(fd({ id: String(id2), file: pdf() }));
    expect(await redirectOf(po.checkCustomerPo(fd({ orderId: String(id2), poValue: "2000.50", ...TICKS })))).toContain("ok=PO checked. You can send the order acceptance now");
    expect(await redirectOf(po.emailOrderAcceptance(fd({ orderId: String(id2), to: "not-an-email" })))).toContain("err=Enter a valid email address");
    expect(await redirectOf(po.emailOrderAcceptance(fd({ orderId: String(id2), to: "buyer@example.in", cc: "", message: "" })))).toContain("ok=Order acceptance emailed to buyer@example.in");
    const [m] = await t.db.select().from(emailOutbox).where(and(eq(emailOutbox.entityType, "sales_order"), eq(emailOutbox.entityId, id2))).orderBy(desc(emailOutbox.id));
    expect(m.to).toBe("buyer@example.in");
    expect(m.subject).toContain("Order acceptance");
    expect(m.body).toContain("Customer Part No. HR-9");
    expect((await orderRow(id2)).acceptanceSentVia).toBe("email");
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "sales_order"), eq(auditLog.entityId, id2), eq(auditLog.action, "acceptance_sent")));
    expect(a.details).toMatchObject({ via: "email", to: "buyer@example.in" });
  });
});

describe("Accounts checks the customer PO (meeting 31 Dec: Sales and Accounts)", () => {
  it("Accounts can upload the PO copy and check it, but only Sales or the Owner send the order acceptance", async () => {
    const id3 = await newOrder(100, 3); // 300
    as("accounts");
    expect(await po.uploadOrderFile(fd({ id: String(id3), file: pdf() }))).toEqual({});
    expect(await redirectOf(po.checkCustomerPo(fd({ orderId: String(id3), poValue: "300", ...TICKS })))).toContain("ok=PO checked");
    expect((await orderRow(id3)).poCheckedBy).toBe(ids.accounts);
    expect(await redirectOf(po.markAcceptanceSent(fd({ orderId: String(id3), via: "hand" })))).toContain("err=You do not have permission");
    const html = await render("@/app/(app)/orders/[id]/page", { id: String(id3) }, {});
    expect(html).toContain("Customer PO and order acceptance");
    expect(html).not.toContain("Mark as sent");
    as("sales");
    expect(await redirectOf(po.markAcceptanceSent(fd({ orderId: String(id3), via: "hand" })))).toContain("ok=Order acceptance marked as sent");
  });
});

describe("order alerts (meeting 31 Dec: 'as soon as he punches it has to come to me')", () => {
  it("a new order alerts the owner; sending the order acceptance closes it and tells the owner and Purchase it is ready to buy", async () => {
    const id4 = await newOrder(50, 2);
    const keyed = async (k: string) => (await t.db.select().from(alerts).where(eq(alerts.dedupeKey, k)))[0];
    const punched = await keyed(`order:punched:${id4}`);
    expect([punched.agent, punched.assignedRole, punched.status, punched.link]).toEqual(["order_flow", "admin", "open", `/orders/${id4}#po-acceptance`]);
    expect(punched.title).toContain("New customer order");
    as("sales");
    await po.uploadOrderFile(fd({ id: String(id4), file: pdf() }));
    await redirectOf(po.checkCustomerPo(fd({ orderId: String(id4), poValue: "100", ...TICKS })));
    expect(await redirectOf(po.markAcceptanceSent(fd({ orderId: String(id4), via: "whatsapp" })))).toContain("ok=");
    expect((await keyed(`order:punched:${id4}`)).status).toBe("done");
    for (const role of ["admin", "purchase"]) {
      const r = await keyed(`order:ready:${id4}:${role}`);
      expect([r.status, r.assignedRole, r.link]).toEqual(["open", role, "/purchase-advisor"]);
      expect(r.message).toContain("WhatsApp");
    }
  });
});

describe("What to buy: order lines to link", () => {
  it("lists free-text lines of buy-ready orders; Link (code in any case) and Service, nothing to buy remove them", async () => {
    const sent = await t.db.select({ id: salesOrders.id }).from(salesOrders).where(eq(salesOrders.acceptanceSentVia, "whatsapp"));
    const orderId = sent[0].id;
    const listed = (await orderLinesToLink(t.db, buyReady())).filter((l) => l.orderId === orderId);
    expect(listed.map((l) => l.description)).toEqual(["Installation of acceptance test hose reel"]);
    const lineId = listed[0].lineId;

    as("purchase");
    expect(await redirectOf(po.linkOrderLineItem(fd({ lineId: String(lineId), item: "nope · Nothing" })))).toContain("err=Pick the item from the list");
    expect(await redirectOf(po.markLineNoPurchase(fd({ lineId: String(lineId) })))).toContain("ok=Marked as a service line");
    expect((await orderLinesToLink(t.db, buyReady())).some((l) => l.lineId === lineId)).toBe(false);

    // another order's free line: link it to the item by a lowercase code
    const other = (await orderLinesToLink(t.db, buyReady())).find((l) => l.orderId !== orderId)!;
    expect(other).toBeTruthy();
    expect(await redirectOf(po.linkOrderLineItem(fd({ lineId: String(other.lineId), item: "acc-hr-1 · Acceptance test hose reel" })))).toContain("ok=Linked to Acceptance test hose reel");
    expect((await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.id, other.lineId)))[0].itemId).toBe(itemId);
    expect(await redirectOf(po.linkOrderLineItem(fd({ lineId: String(other.lineId), item: "ACC-HR-1" })))).toContain("err=That line is already linked");

    as("engineer");
    expect(await redirectOf(po.linkOrderLineItem(fd({ lineId: String(other.lineId), item: "ACC-HR-1" })))).toContain("err=You do not have permission");
  });

  it("the What to buy page shows the two lists", async () => {
    as("admin");
    const html = await render("@/app/(app)/purchase-advisor/page", {}, {});
    expect(html).toContain("Waiting for the order acceptance");
  });
});
