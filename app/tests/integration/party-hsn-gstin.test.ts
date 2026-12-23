/**
 * v9 on PGlite with the real server actions: "+ New customer" and "+ New supplier" (same rules as the masters,
 * duplicate name, GSTIN check, audit, permission), the GST lookup (no key, cache, rate limit, failures that never
 * block saving, key never stored in plain text), HSN on invoice lines (saved, printed, in the GST report HSN summary,
 * "Also save to the item master"), Mode/Terms of payment, and the accounts role editing only HSN and GST %.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { and, desc, eq } from "drizzle-orm";
import { auditLog, customers, gstLookups, items, salesInvoiceLines, salesInvoices, settings, users, vendors } from "@/db/schema";
import type { DB } from "@/db";
import type { Role } from "@/lib/constants";
import type { SessionUser } from "@/lib/session";
import { addDays, todayIST } from "@/lib/format";
import { getCustomerDefaults } from "@/lib/document-settings";
import { GST_LOOKUP_KEY, NO_KEY_MESSAGE, RATE_PER_MINUTE, gstLookupStatus, lookupGstin, saveGstLookupConfig } from "@/lib/gst-lookup";
import { prefillHsn, saveHsnToItems, suggestHsnMany } from "@/lib/hsn-server";
import { hsnSummary, loadHsnLines } from "@/lib/gst-reports";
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

const party = await import("@/app/(app)/party-actions");
const { createInvoice } = await import("@/app/(app)/billing/actions");
const itemActions = await import("@/app/(app)/items/actions");
const { saveGstLookup } = await import("@/app/(app)/settings/gst-lookup-actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | undefined>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v !== undefined) f.set(k, v); return f; };
const invoiceIdFrom = (url: string) => Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);
const today = todayIST();

/** Resolves async server components so renderToStaticMarkup can print the page (as in print-pages.test.ts). */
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

const GSTIN_TN = "33BOAPS0323D1ZM";
const GSTIN_TN_2 = "33AAACK6751B1ZZ";
const GSTIN_KA = "29ABHCS0797B1Z5";
const found = (gstin: string, name = "SAMPLE TRADERS PRIVATE LIMITED") => ({
  success: true, gstin,
  data: { legal_name: name, trade_name: "", status: "Active", taxpayer_type: "Regular", address_details: { street: "Bagalur Road", city: "Hosur", state: "Tamil Nadu", pincode: "635109" } },
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let customerId = 0;
const item = { noHsn: 0, valve: 0, pipe: 0 };

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  const [c] = await t.db.insert(customers).values({ name: "HSN Terms Test Industries", paymentTermsDays: 30, state: "Tamil Nadu" }).returning({ id: customers.id });
  customerId = c.id;
  const mk = async (code: string, name: string, hsn: string | null) =>
    (await t.db.insert(items).values({ code, name, system: "general", groupName: "V9 test", hsn }).returning({ id: items.id }))[0].id;
  item.noHsn = await mk("V9-HRD", "Hose reel drum V9", null);
  item.valve = await mk("V9-LV", "Landing valve V9", "8481");
  item.pipe = await mk("V9-GI", "GI pipe V9", "7306");
}, 180_000);
afterAll(async () => { vi.unstubAllGlobals(); await t?.close(); });

// ================================================================ + New customer / + New supplier

describe("+ New customer and + New supplier", () => {
  it("adds a customer with the customers module's rules: GSTIN state wins, default credit limit, audited with where it came from", async () => {
    as("sales");
    const r = await party.createCustomerInline({
      name: "Inline Fire Works", gstin: GSTIN_TN.toLowerCase(), contactPerson: "Ravi", phone: "9876543210", email: "ravi@example.in",
      address: "12 Bagalur Road", city: "Hosur", state: "Karnataka", paymentTermsDays: "45", via: "invoice",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.party).toMatchObject({ name: "Inline Fire Works", gstin: GSTIN_TN, state: "Tamil Nadu", paymentTermsDays: 45, city: "Hosur" });
    const [c] = await t.db.select().from(customers).where(eq(customers.id, r.party.id));
    expect(c.state).toBe("Tamil Nadu");
    expect(Number(c.creditLimit)).toBe((await getCustomerDefaults(t.db)).creditLimit);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "customer"), eq(auditLog.entityId, r.party.id)));
    expect(a).toMatchObject({ action: "create", userId: ids.sales });
    expect(a.details).toMatchObject({ name: "Inline Fire Works", via: "invoice" });
  });

  it("refuses a duplicate name (any case) and a mistyped GSTIN, saying which field", async () => {
    as("accounts");
    expect(await party.createCustomerInline({ name: "inline FIRE works" })).toMatchObject({ ok: false, field: "name", error: expect.stringContaining("already exists") });
    expect(await party.createCustomerInline({ name: "Typo GSTIN Co", gstin: "33BOAPS0323D1ZN" })).toMatchObject({ ok: false, field: "gstin", error: expect.stringContaining("should be M") });
    expect(await party.createCustomerInline({ name: "" })).toMatchObject({ ok: false });
    expect(await t.db.select().from(customers).where(eq(customers.name, "Typo GSTIN Co"))).toHaveLength(0);
  });

  it("people who may not add customers are told so, and nothing is added", async () => {
    as("store");
    expect(await party.createCustomerInline({ name: "Store Added Co" })).toMatchObject({ ok: false, error: expect.stringContaining("cannot add customers") });
    expect(await t.db.select().from(customers).where(eq(customers.name, "Store Added Co"))).toHaveLength(0);
  });

  it("suppliers: only the owner adds them; same name and GSTIN rules; audited", async () => {
    as("purchase");
    expect(await party.createVendorInline({ name: "Purchase Added Supplier" })).toMatchObject({ ok: false, error: expect.stringContaining("cannot add suppliers") });
    as("admin");
    const r = await party.createVendorInline({ name: "Inline Valve Suppliers", gstin: GSTIN_KA, phone: "9000000001", city: "Bengaluru", via: "purchase_order" });
    expect(r).toMatchObject({ ok: true, party: { name: "Inline Valve Suppliers", state: "Karnataka" } });
    if (!r.ok) return;
    const [v] = await t.db.select().from(vendors).where(eq(vendors.id, r.party.id));
    expect(v.gstin).toBe(GSTIN_KA);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "vendor"), eq(auditLog.entityId, r.party.id)));
    expect(a.details).toMatchObject({ via: "purchase_order" });
    expect(await party.createVendorInline({ name: "INLINE valve suppliers" })).toMatchObject({ ok: false, field: "name" });
  });

  it("saving a party never waits for the GST lookup, even when the service is down", async () => {
    const fetchMock = vi.fn(async () => { throw new Error("network down"); });
    vi.stubGlobal("fetch", fetchMock);
    as("sales");
    expect(await party.createCustomerInline({ name: "Saved Without Lookup", gstin: GSTIN_TN_2 })).toMatchObject({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

// ================================================================ GST lookup

describe("GST lookup", () => {
  it("without a key: the state and PAN still come from the GSTIN, and the form says how to add a key", async () => {
    const fetchImpl = vi.fn(async () => json(found(GSTIN_TN)));
    expect(await lookupGstin(t.db, ids.sales!, GSTIN_TN, { fetchImpl })).toEqual({ ok: false, code: "no_key", message: NO_KEY_MESSAGE });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(NO_KEY_MESSAGE).toBe("Add a GST lookup key in Settings to fill the name and address automatically");
    expect(await lookupGstin(t.db, ids.sales!, "33BOAPS0323D1ZN", { fetchImpl })).toMatchObject({ ok: false, code: "invalid" });
  });

  it("the owner saves the key from Settings: sealed, last 4 shown, never in the audit log; others cannot", async () => {
    as("accounts");
    await expect(saveGstLookup({ seq: 0 }, fd({ enabled: "on", provider: "gstinapi", apiKey: "gak_secret9876" }))).rejects.toThrow(/permission/);
    as("admin");
    const url = await redirectOf(saveGstLookup({ seq: 0 }, fd({ enabled: "on", provider: "gstinapi", apiKey: "gak_secret9876" })));
    expect(url).toContain("ok=Saved. Typing a GSTIN now fills the name and address");
    const [row] = await t.db.select().from(settings).where(eq(settings.key, GST_LOOKUP_KEY));
    expect(JSON.stringify(row.value)).not.toContain("gak_secret9876");
    const s = await gstLookupStatus(t.db);
    expect(s).toMatchObject({ enabled: true, provider: "gstinapi", hasKey: true, keyReadable: true, ready: true });
    expect(s.hint.endsWith("9876")).toBe(true);
    expect(JSON.stringify(s)).not.toContain("gak_secret9876");
    const [a] = await t.db.select().from(auditLog).where(eq(auditLog.entityType, "settings")).orderBy(desc(auditLog.id)).limit(1);
    expect(JSON.stringify(a)).not.toContain("gak_secret9876");
    expect(a.details).toMatchObject({ key: GST_LOOKUP_KEY, apiKey: "added" });
  });

  it("looks a GSTIN up once and serves it from the cache for 30 days", async () => {
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>)["x-api-key"]).toBe("gak_secret9876");
      return json(found(url.split("/").pop()!));
    });
    const first = await lookupGstin(t.db, ids.sales!, GSTIN_TN, { fetchImpl });
    expect(first).toMatchObject({ ok: true, cached: false, provider: "gstinapi", data: { legalName: "SAMPLE TRADERS PRIVATE LIMITED", city: "Hosur", active: true } });
    const again = await lookupGstin(t.db, ids.accounts!, GSTIN_TN.toLowerCase(), { fetchImpl });
    expect(again).toMatchObject({ ok: true, cached: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const later = await lookupGstin(t.db, ids.sales!, GSTIN_TN, { fetchImpl, now: new Date(Date.now() + 31 * 86_400_000) });
    expect(later).toMatchObject({ ok: true, cached: false });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const rows = await t.db.select().from(gstLookups).where(eq(gstLookups.gstin, GSTIN_TN));
    expect(rows.map((r) => r.result)).toEqual(["found", "found"]);
  });

  it("a 'not found' answer is kept for a day; errors are not cached and come back as a message", async () => {
    const notFound = vi.fn(async () => json({ success: false, error: "GSTIN not found" }, 404));
    expect(await lookupGstin(t.db, ids.sales!, GSTIN_TN_2, { fetchImpl: notFound })).toMatchObject({ ok: false, code: "not_found" });
    expect(await lookupGstin(t.db, ids.sales!, GSTIN_TN_2, { fetchImpl: notFound })).toMatchObject({ ok: false, code: "not_found" });
    expect(notFound).toHaveBeenCalledTimes(1);
    const refused = vi.fn(async () => json({ success: false, error: "Invalid API key" }, 401));
    expect(await lookupGstin(t.db, ids.sales!, GSTIN_KA, { fetchImpl: refused })).toMatchObject({ ok: false, code: "bad_key", message: expect.stringContaining("Settings, System") });
    expect(await lookupGstin(t.db, ids.sales!, GSTIN_KA, { fetchImpl: refused })).toMatchObject({ ok: false, code: "bad_key" });
    expect(refused).toHaveBeenCalledTimes(2);
  });

  it("limits each user to a few lookups a minute, without blocking other users", async () => {
    const now = new Date();
    await t.db.insert(gstLookups).values(Array.from({ length: RATE_PER_MINUTE }, (_, i) => ({ gstin: `33AAAAA000${i}A1Z5`.slice(0, 15), userId: ids.engineer!, provider: "gstinapi", result: "error", at: now })));
    const fetchImpl = vi.fn(async () => json(found(GSTIN_KA)));
    expect(await lookupGstin(t.db, ids.engineer!, GSTIN_KA, { fetchImpl, now })).toMatchObject({ ok: false, code: "rate_limited" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await lookupGstin(t.db, ids.purchase!, GSTIN_KA, { fetchImpl, now })).toMatchObject({ ok: true, cached: false });
  });

  it("never throws: a database or network failure is a message, and switching off keeps cached details", async () => {
    const broken = { select: () => { throw new Error("db down"); } } as unknown as DB;
    expect(await lookupGstin(broken, 1, GSTIN_TN)).toMatchObject({ ok: false, code: "failed" });
    const net = vi.fn(async () => { throw new Error("ECONNRESET"); });
    expect(await lookupGstin(t.db, ids.sales!, "33ABCDE1234F1Z7", { fetchImpl: net })).toMatchObject({ ok: false, code: "failed" });
    await saveGstLookupConfig(t.db, { enabled: false, provider: "gstinapi" });
    expect(await lookupGstin(t.db, ids.sales!, GSTIN_TN)).toMatchObject({ ok: true, cached: true });
    expect(await lookupGstin(t.db, ids.sales!, "33AABCS1234F1ZY")).toMatchObject({ ok: false, code: "no_key" });
    await saveGstLookupConfig(t.db, { enabled: true, provider: "gstinapi" });
    expect((await gstLookupStatus(t.db)).ready).toBe(true);
  });

  it("the form's lookup is only for people who may add customers or suppliers", async () => {
    as("store");
    expect(await party.lookupGstinDetails(GSTIN_TN)).toMatchObject({ ok: false, message: "You cannot look up GSTIN details" });
    as("sales");
    expect(await party.lookupGstinDetails(GSTIN_TN)).toMatchObject({ ok: true, cached: true });
  });
});

// ================================================================ HSN on invoice lines, terms of payment

describe("HSN and Mode/Terms of payment on a tax invoice", () => {
  let invoiceId = 0;
  let number = "";

  it("saves each line's HSN, the terms, and an N days due date; ticked item lines update the item master", async () => {
    as("accounts");
    const f = fd({
      customerId: String(customerId), invoiceDate: today, paymentTerms: "45 days",
      lines: JSON.stringify([
        { orderLineId: null, itemId: item.noHsn, description: "Hose reel drum V9", qty: 1, rate: 4000, gstRate: 18, hsn: "8424 90 00", hsnToItem: true },
        { orderLineId: null, itemId: item.valve, description: "Landing valve V9", qty: 2, rate: 1500, gstRate: 18 },
        { orderLineId: null, itemId: null, description: "Hydrant valve servicing kit", qty: 1, rate: 800, gstRate: 18, hsn: "84819090" },
        { orderLineId: null, itemId: item.pipe, description: "GI pipe V9", qty: 6, rate: 900, gstRate: 18, hsn: "73069090", hsnToItem: false },
      ]),
    });
    const url = await redirectOf(createInvoice(f));
    expect(url).toContain("HSN saved to 1 item in the item master");
    invoiceId = invoiceIdFrom(url);
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
    number = inv.number;
    expect(inv.paymentTerms).toBe("45 days");
    expect(inv.dueDate).toBe(addDays(today, 45));
    const lines = await t.db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId)).orderBy(salesInvoiceLines.id);
    expect(lines.map((l) => l.hsn)).toEqual(["84249000", null, "84819090", "73069090"]);
    const its = await t.db.select({ id: items.id, hsn: items.hsn }).from(items).where(eq(items.groupName, "V9 test"));
    expect(Object.fromEntries(its.map((i) => [i.id, i.hsn]))).toEqual({ [item.noHsn]: "84249000", [item.valve]: "8481", [item.pipe]: "7306" });
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "item"), eq(auditLog.entityId, item.noHsn)));
    expect(a).toMatchObject({ action: "update", userId: ids.accounts, changes: { hsn: [null, "84249000"] } });
    expect(a.details).toMatchObject({ hsnFrom: "sales_invoice", refId: invoiceId });
  });

  it("other terms keep the old due date rule; a typed due date wins; a bad HSN stops the invoice", async () => {
    as("accounts");
    const line = JSON.stringify([{ orderLineId: null, itemId: null, description: "Transport", qty: 1, rate: 500, gstRate: 18 }]);
    const a = invoiceIdFrom(await redirectOf(createInvoice(fd({ customerId: String(customerId), invoiceDate: today, paymentTerms: "Against delivery", lines: line }))));
    const b = invoiceIdFrom(await redirectOf(createInvoice(fd({ customerId: String(customerId), invoiceDate: today, paymentTerms: "15 days", dueDate: addDays(today, 3), lines: line }))));
    const [ia] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, a));
    const [ib] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, b));
    expect([ia.paymentTerms, ia.dueDate]).toEqual(["Against delivery", addDays(today, 30)]);
    expect([ib.paymentTerms, ib.dueDate]).toEqual(["15 days", addDays(today, 3)]);
    const bad = JSON.stringify([{ orderLineId: null, itemId: null, description: "Odd code", qty: 1, rate: 100, gstRate: 18, hsn: "84A" }]);
    expect(await redirectOf(createInvoice(fd({ customerId: String(customerId), invoiceDate: today, lines: bad })))).toMatch(/err=HSN\/SAC/);
  });

  it("the print shows the line's HSN, else the item's, and the saved terms", async () => {
    const Page = (await import("@/app/(app)/billing/invoices/[id]/print/page")).default as unknown as (p: Record<string, unknown>) => Promise<ReactElement>;
    const html = renderToStaticMarkup(await resolveTree(createElement(Page, { params: Promise.resolve({ id: String(invoiceId) }), searchParams: Promise.resolve({}) })) as ReactElement);
    for (const h of ["84249000", "8481", "84819090", "73069090"]) expect(html, h).toContain(`>${h}<`);
    expect(html).not.toContain(">7306<");
    expect(html).toContain("45 days");
  });

  it("the GST report HSN summary uses the line HSN, then the item's", async () => {
    const lines = (await loadHsnLines(t.db, { from: today, to: today }, "Tamil Nadu")).filter((l) => l.invoiceId === invoiceId);
    expect(lines.map((l) => l.hsn)).toEqual(["84249000", "8481", "84819090", "73069090"]);
    expect(lines.every((l) => !l.interState)).toBe(true);
    const s = hsnSummary(lines);
    expect(s.rows.find((r) => r.hsn === "8481")).toMatchObject({ taxable: 3000, cgst: 270, sgst: 270, igst: 0 });
    expect(s.noHsn.lines).toBe(0);
  });

  it("suggests from the item, then from earlier lines, then from keywords", async () => {
    const pre = await prefillHsn(t.db, [
      { itemId: item.valve, description: "anything" },
      { itemId: null, description: "Hydrant valve servicing kit" },
      { itemId: null, description: "Refilling of CO2 4.5 kg" },
      { itemId: null, description: "Transport" },
    ]);
    expect(pre[0]).toEqual({ hsn: "8481", source: "item" });
    expect(pre[1]).toMatchObject({ hsn: "84819090", source: "history", note: `Same as ${number}` });
    expect(pre[2]).toMatchObject({ hsn: "998719", source: "keyword" });
    expect(pre[3]).toBeNull();
    const many = await suggestHsnMany(t.db, ["hydrant valve servicing kit", "Hose reel drum V9", "x"]);
    expect(many.map((m) => m?.hsn ?? null)).toEqual(["84819090", "84249000", null]);
  });

  it("the item master tick does nothing for people who may not edit HSN", async () => {
    const n = await saveHsnToItems(t.db, { id: ids.sales!, role: "sales" }, [{ itemId: item.pipe, hsn: "73061900", hsnToItem: true }], { type: "quotation", id: 1 });
    expect(n).toBe(0);
    const [p] = await t.db.select({ hsn: items.hsn }).from(items).where(eq(items.id, item.pipe));
    expect(p.hsn).toBe("7306");
  });
});

// ================================================================ accounts edits HSN and GST % only

describe("accounts role: HSN and GST % only", () => {
  it("accounts can change an item's HSN and GST %, audited with before and after", async () => {
    as("accounts");
    const url = await redirectOf(itemActions.updateItemTax(fd({ id: String(item.pipe), hsn: "73063090", gstRate: "12", back: "/items?hsn=missing" })));
    expect(url).toMatch(/^\/items\?hsn=missing&ok=V9-GI: HSN 73063090, GST 12% saved/);
    const [p] = await t.db.select({ hsn: items.hsn, gstRate: items.gstRate }).from(items).where(eq(items.id, item.pipe));
    expect([p.hsn, Number(p.gstRate)]).toEqual(["73063090", 12]);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "item"), eq(auditLog.entityId, item.pipe))).orderBy(desc(auditLog.id)).limit(1);
    expect(a).toMatchObject({ userId: ids.accounts, changes: { hsn: ["7306", "73063090"], gstRate: [18, 12] } });
    expect(a.details).toMatchObject({ via: "hsn_gst_edit" });
  });

  it("other fields are refused, a bad HSN is refused, and the full item edit stays owner only", async () => {
    as("accounts");
    expect(await redirectOf(itemActions.updateItemTax(fd({ id: String(item.pipe), hsn: "7306", name: "Renamed pipe" })))).toMatch(/err=Only the HSN and GST % can be changed here/);
    expect(await redirectOf(itemActions.updateItemTax(fd({ id: String(item.pipe), hsn: "73A6" })))).toMatch(/err=HSN\/SAC/);
    const [p] = await t.db.select({ name: items.name, hsn: items.hsn }).from(items).where(eq(items.id, item.pipe));
    expect(p).toEqual({ name: "GI pipe V9", hsn: "73063090" });
    await expect(itemActions.updateItem(item.pipe, fd({ name: "Renamed pipe", hsn: "7306" }))).rejects.toThrow(/permission/);
  });

  it("sales and store cannot change HSN at all", async () => {
    for (const r of ["sales", "store"] as Role[]) {
      as(r);
      await expect(itemActions.updateItemTax(fd({ id: String(item.pipe), hsn: "7306" }))).rejects.toThrow(/permission/);
    }
    as("admin");
    expect(await redirectOf(itemActions.updateItemTax(fd({ id: String(item.pipe), hsn: "7306" })))).toMatch(/ok=V9-GI: HSN 7306 saved/);
  });
});
