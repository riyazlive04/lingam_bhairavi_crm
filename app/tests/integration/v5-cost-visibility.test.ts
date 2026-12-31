/**
 * v5 (Quotation Reference Pack) foundation: cost visibility split, new roles, migration 0008 and its seeds.
 * Server-side enforcement is tested through the real actions, routes and data loaders, not just the UI.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { customers, items, priceCategories, purchaseOrders, quotationLines, quotations, settings, users } from "@/db/schema";
import { MIGRATIONS } from "@/db/migrations.generated";
import { PRICE_CATEGORIES, seedV5DemoUsers, seedV5Reference } from "@/db/seed-v5";
import { parsePricingSettings } from "@/lib/pricing";
import { parseCompanySettings } from "@/lib/quotations";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role, number>> = {};
const as = (role: Role) => { session = { id: ids[role]!, role, name: role, email: `${role}@lbe.demo` }; };

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const { saveQuotation, startQuotation } = await import("@/app/(app)/quotations/actions");
const { recheckPrices } = await import("@/app/(app)/quotations/estimate-actions");
const { loadCatalog } = await import("@/app/(app)/quotations/_lib/data");
const { quotationGridLines } = await import("@/app/(app)/quotations/_lib/grid");
const { GET: exportItems } = await import("@/app/(app)/items/export/route");
const { default: PrintPurchaseOrderPage } = await import("@/app/(app)/purchase-orders/[id]/print/page");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
});
afterAll(async () => { await t?.close(); });

describe("migration 0008_v5_pricing_controls", () => {
  it("only adds (no drop, rename or type change)", () => {
    const m = MIGRATIONS.find((x) => x.name === "0008_v5_pricing_controls.sql");
    expect(m).toBeDefined();
    expect(m!.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN/i);
  });
  it("0009_v5_amc_billing_periods only adds", () => {
    const m = MIGRATIONS.find((x) => x.name === "0009_v5_amc_billing_periods.sql");
    expect(m).toBeDefined();
    expect(m!.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN/i);
  });
  it("0010_v5_amc_visit_calls to 0015_v6_quotation_project, 0016_v6_user_access, 0017_v6_quotes_and_visits, 0018_v7_companies_password_expiry and 0019_v7_amc_extinguisher_register only add", () => {
    for (const name of ["0010_v5_amc_visit_calls.sql", "0011_v6_bill_of_supply.sql", "0012_v6_tally_connector.sql", "0013_v6_session_version.sql", "0014_v6_quotation_files.sql", "0015_v6_quotation_project.sql", "0016_v6_user_access.sql", "0017_v6_quotes_and_visits.sql", "0018_v7_companies_password_expiry.sql", "0019_v7_amc_extinguisher_register.sql"]) {
      const m = MIGRATIONS.find((x) => x.name === name)!;
      expect(m).toBeTruthy();
      expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN/i);
    }
  });
  it("0021_v8_challan_expense_targets only adds, apart from letting an expense allocation have no project", () => {
    const m = MIGRATIONS.find((x) => x.name === "0021_v8_challan_expense_targets.sql")!;
    expect(m).toBeTruthy();
    // the only relaxing change allowed: project_id may now be empty (an order, AMC, service call or overhead row)
    const relaxed = 'ALTER TABLE "expense_allocations" ALTER COLUMN "project_id" DROP NOT NULL;';
    expect(m.sql).toContain(relaxed);
    expect(m.sql.replace(relaxed, "")).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN/i);
  });
  it("0022_v8_cash_bill_training_report only adds", () => {
    const m = MIGRATIONS.find((x) => x.name === "0022_v8_cash_bill_training_report.sql")!;
    expect(m).toBeTruthy();
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN/i);
  });
  it("0023_v8_proforma_invoice only adds", () => {
    const m = MIGRATIONS.find((x) => x.name === "0023_v8_proforma_invoice.sql")!;
    expect(m).toBeTruthy();
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN/i);
  });
  it("0024_v8_proforma_advance only adds a column", () => {
    const m = MIGRATIONS.find((x) => x.name === "0024_v8_proforma_advance.sql")!;
    expect(m.sql).toMatch(/ADD COLUMN "advance_amount"/);
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN/i);
  });
  it("0025_v8_invoice_line_refill_date only adds a column and is the last migration", () => {
    const m = MIGRATIONS.find((x) => x.name === "0025_v8_invoice_line_refill_date.sql")!;
    expect(m.sql).toMatch(/ADD COLUMN "next_refill_date"/);
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN/i);
  });
  it("0026_v9_salesperson only adds columns and indexes", () => {
    const m = MIGRATIONS.find((x) => x.name === "0026_v9_salesperson.sql")!;
    expect(m.sql).toMatch(/ADD COLUMN IF NOT EXISTS "salesperson_id"/);
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN|\bUPDATE\b|\bDELETE\b/i);
  });
  it("0027_v9_party_hsn_gstin only adds columns, a table and indexes", () => {
    const m = MIGRATIONS.find((x) => x.name === "0027_v9_party_hsn_gstin.sql")!;
    expect(m).toBeTruthy();
    for (const t of ["sales_invoice_lines", "quotation_lines", "purchase_order_lines"]) expect(m.sql).toContain(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "hsn" varchar(12)`);
    expect(m.sql).toMatch(/ADD COLUMN IF NOT EXISTS "payment_terms" varchar\(120\)/);
    expect(m.sql).toMatch(/CREATE TABLE IF NOT EXISTS "gst_lookups"/);
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN|\bUPDATE\b|\bDELETE\b/i);
  });
  it("0028_v9_lead_type only adds the nullable lead type and lead of columns", () => {
    const m = MIGRATIONS.find((x) => x.name === "0028_v9_lead_type.sql")!;
    expect(m).toBeTruthy();
    expect(m.sql).toContain('ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "lead_type" varchar(12)');
    expect(m.sql).toContain('ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "lead_of_id" integer');
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN|\bUPDATE\b|\bDELETE\b|NOT NULL/i);
  });
  it("0029_v9_invoice_customer_po only adds the nullable customer PO columns", () => {
    const m = MIGRATIONS.find((x) => x.name === "0029_v9_invoice_customer_po.sql")!;
    expect(m).toBeTruthy();
    expect(m.sql).toContain('ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "customer_po_number" varchar(80)');
    expect(m.sql).toContain('ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "customer_po_date" date');
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN|\bUPDATE\b|\bDELETE\b|NOT NULL/i);
  });
  it("0030_v10_master_boq_prices only adds nullable item columns and an index", () => {
    const m = MIGRATIONS.find((x) => x.name === "0030_v10_master_boq_prices.sql")!;
    expect(m).toBeTruthy();
    for (const col of ["boq_category", "boq_sort", "supplier_price", "customer_price"]) expect(m.sql).toContain(`ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "${col}"`);
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN|\bUPDATE\b|\bDELETE\b|NOT NULL/i);
  });
  it("0031_v10_order_po_acceptance is additive (new nullable or defaulted columns, one new table)", () => {
    const m = MIGRATIONS.find((x) => x.name === "0031_v10_order_po_acceptance.sql")!;
    expect(m).toBeTruthy();
    expect(m.sql).toContain('ALTER TABLE "sales_order_lines" ADD COLUMN IF NOT EXISTS "part_no" varchar(60)');
    expect(m.sql).toContain('CREATE TABLE IF NOT EXISTS "sales_order_files"');
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER COLUMN|\bUPDATE\b|\bDELETE\b(?! cascade)/i);
    // every NOT NULL added to an existing table comes with a DEFAULT, so existing rows stay valid
    for (const stmt of m.sql.split("--> statement-breakpoint").filter((x) => /ALTER TABLE/.test(x))) {
      if (/NOT NULL/.test(stmt)) expect(stmt).toMatch(/DEFAULT/);
    }
  });
  it("0032_v10_vendor_categories only adds one new table and its indexes, and is the last migration", () => {
    const m = MIGRATIONS.find((x) => x.name === "0032_v10_vendor_categories.sql")!;
    expect(m).toBeTruthy();
    expect(m.sql).toContain('CREATE TABLE IF NOT EXISTS "vendor_categories"');
    expect(m.sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS "vendor_categories_uq"');
    expect(m.sql).not.toMatch(/\bDROP\b|\bRENAME\b|ALTER TABLE|ALTER COLUMN|\bUPDATE\b|\bDELETE\b(?! cascade)/i);
    expect(MIGRATIONS[MIGRATIONS.length - 1].name).toBe("0032_v10_vendor_categories.sql");
  });
});

describe("v5 seed", () => {
  it("loads the pack's 13 price categories with markup and floor", async () => {
    const cats = await t.db.select().from(priceCategories);
    expect(cats).toHaveLength(13);
    const pipes = cats.find((c) => c.name === "MS/GI pipes")!;
    expect([pipes.markupPct, pipes.floorMarkupPct]).toEqual([15, 8]);
    for (const c of cats) expect(c.floorMarkupPct).toBeLessThan(c.markupPct);
  });
  it("adds the v5 pricing and company defaults", async () => {
    const [p] = await t.db.select().from(settings).where(eq(settings.key, "pricing"));
    const pricing = parsePricingSettings(p.value);
    expect(pricing.discountTiers).toEqual({ sales: 2, operations: 4, owner: 6 });
    expect(pricing.salesDiscountEnabled).toBe(true);
    expect(pricing.targetMarginPct).toBe(12);
    expect(pricing.defaultFixedOverhead).toBe(0);
    expect(pricing.defaultMarkupPct).toBe(40); // the older keys are kept
    const [c] = await t.db.select().from(settings).where(eq(settings.key, "company"));
    const company = parseCompanySettings(c.value);
    expect(company.brand).toBe("Chakraa Fire");
    expect(company.centralContact).toBe("");
  });
  it("creates the operations and coordinator demo logins", async () => {
    const rows = await t.db.select({ email: users.email, role: users.role }).from(users)
      .where(inArray(users.email, ["operations@lbe.demo", "coordinator@lbe.demo"]));
    expect(rows.map((r) => r.role).sort()).toEqual(["coordinator", "operations"]);
  });
  it("is idempotent and never overwrites a value the owner changed", async () => {
    const [p] = await t.db.select().from(settings).where(eq(settings.key, "pricing"));
    const changed = { ...(p.value as Record<string, unknown>), targetMarginPct: 18 };
    await t.db.update(settings).set({ value: changed }).where(eq(settings.key, "pricing"));
    await seedV5Reference(t.db);
    await seedV5DemoUsers(t.db);
    const [after] = await t.db.select().from(settings).where(eq(settings.key, "pricing"));
    expect(parsePricingSettings(after.value).targetMarginPct).toBe(18);
    expect(await t.db.$count(priceCategories)).toBe(PRICE_CATEGORIES.length);
    expect(await t.db.$count(users, inArray(users.email, ["operations@lbe.demo", "coordinator@lbe.demo"]))).toBe(2);
  });
});

describe("sales gets no buying cost", () => {
  it("quotation catalog and grid strip cost and per-item markup for sales", async () => {
    const sales = await loadCatalog(t.db, { withCost: false, markupPct: 40 });
    expect(sales.length).toBeGreaterThan(0);
    for (const c of sales) { expect(c.cost).toBeNull(); expect(c.markupPct).toBeNull(); }
    const owner = await loadCatalog(t.db, { withCost: true, markupPct: 40 });
    expect(owner.some((c) => c.cost != null && c.markupPct != null)).toBe(true);
    const [q] = await t.db.select().from(quotations).limit(1);
    for (const l of await quotationGridLines(t.db, q, false)) expect(l.costRate).toBeNull();
  });

  it("items export for sales has no cost, vendor or markup columns; purchase still gets them", async () => {
    const headersFor = async (role: Role) => {
      as(role);
      const res = await exportItems(new Request("http://x/items/export"));
      expect(res.status).toBe(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await res.arrayBuffer());
      const list = wb.worksheets[wb.worksheets.length - 1];
      return (list.getRow(1).values as unknown[]).filter(Boolean).map(String);
    };
    const sales = await headersFor("sales");
    expect(sales).toContain("Suggested sell");
    for (const h of ["Latest cost", "Last vendor", "List price", "Markup %"]) expect(sales).not.toContain(h);
    const purchase = await headersFor("purchase");
    expect(purchase).toContain("Latest cost");
    // markup % is our margin: admin and accounts only
    expect(purchase).not.toContain("Markup %");
    expect(await headersFor("admin")).toContain("Markup %");
    // store sees no selling rates either, and gets no price matrix sheet
    const store = await headersFor("store");
    for (const h of ["Suggested sell", "Last sale rate", "Erection rate", "Latest cost", "Markup %"]) expect(store).not.toContain(h);
    as("store");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await (await exportItems(new Request("http://x/items/export"))).arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Item Price List"]);
    // v10 (client, 26 Dec 2026): the site engineer has no item and price master at all
    as("engineer");
    expect((await exportItems(new Request("http://x/items/export"))).status).toBe(403);
  });

  it("starting a quotation never puts the markup in the address for sales; the owner's choice is kept", async () => {
    const [cust] = await t.db.select({ id: customers.id }).from(customers).limit(1);
    const start = (markup?: string) => {
      const f = new FormData();
      f.set("customerId", String(cust.id)); f.set("validityDays", "30");
      if (markup !== undefined) f.set("markupPct", markup);
      return redirectOf(startQuotation(f));
    };
    as("sales");
    expect(await start()).not.toMatch(/markup/);
    expect(await start("250")).not.toMatch(/markup/);
    as("admin");
    expect(await start("35")).toMatch(/markup=35/);
  });

  it("a cost typed by sales on a manual line and a changed markup are ignored by the server", async () => {
    as("sales");
    const [cust] = await t.db.select({ id: customers.id }).from(customers).limit(1);
    const form = new FormData();
    for (const [k, v] of Object.entries({
      id: "", customerId: String(cust.id), templateId: "", projectName: "v5 cost test", siteLocation: "", system: "",
      quoteDate: "2026-12-11", validUntil: "", markupPct: "250", discountPct: "0", gstPct: "18", terms: "", notes: "",
    })) form.set(k, v);
    form.set("lines", JSON.stringify([{ description: "Manual line", uom: "Nos", qty: 2, supplyRate: 1000, erectionRate: 0, costRate: 999 }]));
    const to = await redirectOf(saveQuotation(form));
    expect(to).toMatch(/^\/quotations\/\d+/);
    const [q] = await t.db.select().from(quotations).where(eq(quotations.projectName, "v5 cost test"));
    expect(q.markupPct).toBe(40); // default from settings, not the 250 sent
    const [l] = await t.db.select().from(quotationLines).where(and(eq(quotationLines.quotationId, q.id), isNull(quotationLines.itemId)));
    expect(l.costRate).toBe(0);
  });

  it("price re-check (shows buying prices) is refused for sales and purchase", async () => {
    const [q] = await t.db.select({ id: quotations.id }).from(quotations).where(eq(quotations.status, "draft")).limit(1);
    for (const role of ["sales", "purchase"] as Role[]) {
      as(role);
      const form = new FormData();
      form.set("id", String(q.id));
      expect(await redirectOf(recheckPrices(form))).toContain("You cannot see buying prices");
    }
  });

  it("the printed vendor PO (rates) is refused for sales and store, allowed for purchase", async () => {
    const [po] = await t.db.select({ id: purchaseOrders.id }).from(purchaseOrders).limit(1);
    const params = Promise.resolve({ id: String(po.id) });
    for (const role of ["sales", "store", "operations"] as Role[]) {
      as(role);
      expect(await redirectOf(PrintPurchaseOrderPage({ params }))).toBe("/forbidden");
    }
    // purchase passes the gate (rendering JSX outside Next may fail later, but never with a redirect)
    as("purchase");
    const r = await PrintPurchaseOrderPage({ params }).then(() => "rendered", (e: Error) => e.message);
    expect(r).not.toMatch(/^REDIRECT/);
  });
});

describe("items keep a nullable category, floor and landed cost", () => {
  it("existing items are untouched by the migration", async () => {
    const [it] = await t.db.select().from(items).limit(1);
    expect(it.categoryId).toBeNull();
    expect(it.floorMarkupPct).toBeNull();
    expect(it.landedCost).toBeNull();
  });
});
