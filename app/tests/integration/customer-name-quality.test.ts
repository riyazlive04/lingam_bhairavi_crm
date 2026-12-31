/**
 * Client meeting (31 Dec 2026): invoices showed a customer name that did not match Tally, because customers were added
 * from the quotation or invoice screen with a short or misspelt name and no GSTIN. On PGlite with the real actions:
 *  - a GSTIN already on a customer is refused (inline panel, Customers screen, quotation step 1)
 *  - a name like an existing customer's is refused with the similar customers named, then saved with "Create anyway"
 *  - a GSTIN typed in the inline panel or on quotation step 1 is saved on the customer
 *  - trailing commas and spaces are trimmed from a new customer's name
 * Fictional names and GSTINs only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { and, desc, eq } from "drizzle-orm";
import { auditLog, customers, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import type { SessionUser } from "@/lib/session";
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

const party = await import("@/app/(app)/party-actions");
const { createCustomer } = await import("@/app/(app)/customers/actions");
const { startQuotation } = await import("@/app/(app)/quotations/actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | undefined>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v !== undefined) f.set(k, v); return f; };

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
async function render(path: string, searchParams: Record<string, string> = {}): Promise<string> {
  const Page = (await import(path)).default as unknown as (p: Record<string, unknown>) => Promise<ReactElement>;
  return renderToStaticMarkup(await resolveTree(createElement(Page, { params: Promise.resolve({}), searchParams: Promise.resolve(searchParams) })) as ReactElement);
}

/** A fictional GSTIN with the right check character: Tamil Nadu, PAN <pan>, entity 1. */
const gstin = (pan: string) => { const first = `33${pan}1Z`; return first + gstinCheckChar(first); };
const GST_LOTUS = gstin("LOTUS1234A");
const GST_NORTHWIND = gstin("NORTH1234C");
const GST_QUOTE = gstin("QUOTE1234D");
const GST_OTHER = gstin("OTHER1234E");

let lotusId = 0;
let vasanthiId = 0;

const customerByName = async (name: string) => (await t.db.select().from(customers).where(eq(customers.name, name)))[0];
const lastAudit = async (id: number) => (await t.db.select().from(auditLog)
  .where(and(eq(auditLog.entityType, "customer"), eq(auditLog.entityId, id))).orderBy(desc(auditLog.id)).limit(1))[0];

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  [{ id: lotusId }] = await t.db.insert(customers).values({ name: "Lotus Fields Club Pvt Ltd", city: "Hosur", gstin: GST_LOTUS, paymentTermsDays: 30 }).returning({ id: customers.id });
  [{ id: vasanthiId }] = await t.db.insert(customers).values({ name: "Vasanthi Papers Ltd.,", city: "Krishnagiri", paymentTermsDays: 30 }).returning({ id: customers.id });
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("one GSTIN, one customer", () => {
  it("the inline panel refuses a GSTIN already on a customer and names that customer", async () => {
    as("accounts");
    const r = await party.createCustomerInline({ name: "Quite Another Name", gstin: GST_LOTUS.toLowerCase(), via: "invoice" });
    expect(r).toMatchObject({ ok: false, field: "gstin", error: expect.stringContaining("This GSTIN is already on customer “Lotus Fields Club Pvt Ltd”") });
    expect(await customerByName("Quite Another Name")).toBeUndefined();
  });

  it("the Customers screen and quotation step 1 refuse it too", async () => {
    as("sales");
    const url = await redirectOf(createCustomer(fd({ name: "Quite Another Name", type: "customer", paymentTermsDays: "30", gstin: GST_LOTUS })));
    expect(url).toMatch(/^\/customers\/new\?err=This GSTIN is already on customer “Lotus Fields Club Pvt Ltd”/);
    expect(url).not.toMatch(/similar=1/);
    const q = await redirectOf(startQuotation(fd({ newName: "Quite Another Name", newGstin: GST_LOTUS, validityDays: "30", startMode: "blank" })));
    expect(q).toMatch(/^\/quotations\/new\?err=This GSTIN is already on customer/);
    expect(await customerByName("Quite Another Name")).toBeUndefined();
  });
});

describe("similar names need Create anyway", () => {
  it("inline: a short name is refused with the similar customer listed, then added with confirmSimilar", async () => {
    as("accounts");
    const r = await party.createCustomerInline({ name: "vasanthi", city: "Krishnagiri", via: "invoice" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.field).toBe("name");
    expect(r.error).toContain("“Vasanthi Papers Ltd.,” (Krishnagiri)");
    expect(r.error).toContain("Create anyway");
    expect(r.similar).toEqual([{ id: vasanthiId, name: "Vasanthi Papers Ltd.,", city: "Krishnagiri" }]);
    expect(await customerByName("vasanthi")).toBeUndefined();

    const ok = await party.createCustomerInline({ name: "vasanthi", city: "Krishnagiri", via: "invoice", confirmSimilar: true });
    expect(ok).toMatchObject({ ok: true, party: { name: "vasanthi" } });
    if (!ok.ok) return;
    expect((await lastAudit(ok.party.id)).details).toMatchObject({ via: "invoice", confirmedSimilar: true });
  });

  it("a misspelt name is caught; a customer with its own different GSTIN is a different business and is not", async () => {
    as("accounts");
    expect(await party.createCustomerInline({ name: "lotus flied" })).toMatchObject({ ok: false, similar: [{ id: lotusId }] });
    // Lotus Fields Club has its own GSTIN, so a new one with a different GSTIN is not the same company
    expect(await party.createCustomerInline({ name: "Lotus Fields Club Annexe", gstin: GST_OTHER })).toMatchObject({ ok: true });
  });

  it("Customers screen: refused with similar=1, then created with confirmSimilar=1", async () => {
    as("sales");
    const form = { name: "Lotus Feilds Club", type: "customer", paymentTermsDays: "30", city: "Hosur" };
    const url = await redirectOf(createCustomer(fd(form)));
    expect(url).toMatch(/^\/customers\/new\?err=.*Lotus Fields Club Pvt Ltd.*&similar=1$/);
    const html = await render("@/app/(app)/customers/new/page", { err: "x", similar: "1" });
    expect(html).toContain("Create anyway");
    expect(html).toContain('name="confirmSimilar"');
    expect(html).toContain("Type the full company name as in Tally / on their GST certificate");
    expect(await render("@/app/(app)/customers/new/page", {})).not.toContain("Create anyway");

    const done = await redirectOf(createCustomer(fd({ ...form, confirmSimilar: "1" })));
    expect(done).toMatch(/^\/customers\/\d+\?ok=Customer created/);
    expect(await customerByName("Lotus Feilds Club")).toBeTruthy();
  });

  it("quotation step 1: refused with similar=1 (lead kept), then created with GSTIN and address on Create anyway", async () => {
    as("sales");
    const form = {
      newName: "Vasanthi Paper Mills ,", newCity: "Krishnagiri", newGstin: GST_QUOTE.toLowerCase(), newAddress: "12, Mill Road",
      validityDays: "30", startMode: "blank", leadId: "987654",
    };
    const url = await redirectOf(startQuotation(fd(form)));
    expect(url).toMatch(/^\/quotations\/new\?err=.*Vasanthi Papers Ltd\.,.*&similar=1&leadId=987654$/);
    const html = await render("@/app/(app)/quotations/new/page", { err: "x", similar: "1" });
    expect(html).toContain("Create anyway");
    expect(html).toContain('name="newGstin"');
    expect(html).toContain('name="newAddress"');
    expect(html).toMatch(/<details[^>]*open/);

    const next = await redirectOf(startQuotation(fd({ ...form, confirmSimilar: "1" })));
    expect(next).toMatch(/^\/quotations\/new\?step=2&customerId=\d+/);
    const c = await customerByName("Vasanthi Paper Mills"); // trailing comma and space trimmed
    expect(c).toMatchObject({ gstin: GST_QUOTE, address: "12, Mill Road", city: "Krishnagiri", state: "Tamil Nadu" });
    expect(next).toContain(`customerId=${c.id}`);
    expect((await lastAudit(c.id)).details).toMatchObject({ via: "quotation", confirmedSimilar: true, gstin: GST_QUOTE });
  });
});

describe("inline creation keeps the GSTIN and a clean name", () => {
  it("saves the GSTIN (upper case) and its state, and trims trailing commas and spaces", async () => {
    as("accounts");
    const r = await party.createCustomerInline({ name: "  Northwind Valve Works Ltd., ", gstin: GST_NORTHWIND.toLowerCase(), address: "4, Bagalur Road", city: "Hosur", via: "invoice" });
    expect(r).toMatchObject({ ok: true, party: { name: "Northwind Valve Works Ltd.", gstin: GST_NORTHWIND, state: "Tamil Nadu" } });
    const c = await customerByName("Northwind Valve Works Ltd.");
    expect(c).toMatchObject({ gstin: GST_NORTHWIND, address: "4, Bagalur Road", city: "Hosur" });
  });

  it("the Customers screen trims the name too", async () => {
    as("sales");
    const url = await redirectOf(createCustomer(fd({ name: "Saffron Hall Trust ,, ", type: "customer", paymentTermsDays: "30" })));
    expect(url).toMatch(/^\/customers\/\d+\?ok=/);
    expect(await customerByName("Saffron Hall Trust")).toBeTruthy();
  });
});
