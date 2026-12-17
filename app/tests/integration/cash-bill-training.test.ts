/**
 * v8 cash bill and fire fighting training report, end to end on a fresh database:
 *   - a cash bill is a bill of supply on the LBE/CB series, counts in receivables, payments and the GST register
 *     ("without GST" side), and goes to Tally once as a sales voucher without GST
 *   - training reports save, edit, delete (audited) and read attendee sheets
 *   - both print pages render from the real components (set PRINT_OUT=<folder> to also write the HTML for a
 *     Chrome headless print check)
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { and, eq } from "drizzle-orm";
import { auditLog, customers, items, payments, priceHistory, salesInvoiceLines, salesInvoices, salesOrders, settings, trainingAttendees, trainingReports, users } from "@/db/schema";
import { todayIST } from "@/lib/format";
import { loadOpenInvoices, loadRegister, registerTotals } from "@/lib/gst-reports";
import { CASH_BILL_DEFAULT_PAYMENT_NOTE, WALK_IN_CUSTOMER } from "@/lib/cash-bill";
import { TRAINING_DEFAULTS } from "@/lib/training-report";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/", useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams(),
}));

const { createCashBill } = await import("@/app/(app)/billing/cash-bill-actions");
const { createTrainingReport, deleteTrainingReport, readAttendeeFile, updateTrainingReport } = await import("@/app/(app)/training-reports/actions");
const CashBillPrint = (await import("@/app/(app)/billing/invoices/[id]/cash-bill/page")).default;
const TrainingPrint = (await import("@/app/(app)/training-reports/[id]/print/page")).default;

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const idFrom = (url: string, base: string) => Number(new RegExp(`${base}/(\\d+)\\?ok=`).exec(url)?.[1]);
const today = todayIST();
let customerId: number;
let itemId: number;

/** The print sheet with the real .pf-* rules from globals.css, for a Chrome print check. */
/** Resolves async server components (the QR) in the tree so renderToStaticMarkup can print them. */
async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveTree));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === "function") {
    let out: unknown;
    try { out = (el.type as (p: unknown) => unknown)(el.props); } catch { return el; }
    if (out instanceof Promise) return resolveTree(await out as ReactNode);
    return resolveTree(out as ReactNode);
  }
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(el.props)) props[k] = isValidElement(v) || Array.isArray(v) ? await resolveTree(v as ReactNode) : v;
  return createElement(el.type, { ...props, key: el.key });
}

async function writePrint(name: string, el: ReactElement) {
  const html = renderToStaticMarkup(await resolveTree(el) as ReactElement);
  const out = process.env.PRINT_OUT;
  if (out) {
    const css = fs.readFileSync(path.resolve("src/app/globals.css"), "utf8");
    const start = css.indexOf("/* ------------------------------------------------------------------ client-format prints");
    const end = css.indexOf("/* ======================================================================== Contextual help");
    const pf = css.slice(start, end);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `${name}.html`), `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 10mm; } body { margin: 0; } .no-print { display: none !important; }
${pf}</style></head><body>${html}</body></html>`);
  }
  return html;
}

function cashForm(p: Record<string, string>, lines: unknown[]) {
  const f = new FormData();
  f.set("invoiceDate", today);
  for (const [k, v] of Object.entries(p)) f.set(k, v);
  f.set("lines", JSON.stringify(lines));
  return f;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" } as SessionUser;
  const [c] = await t.db.insert(customers).values({ name: "Sri Balaji Textiles", phone: "0427 2345678", address: "12, Mill Road\nSalem", city: "Salem", paymentTermsDays: 30 }).returning({ id: customers.id });
  customerId = c.id;
  const [it] = await t.db.select({ id: items.id }).from(items).limit(1);
  itemId = it.id;
  // company profile with bank details, as the owner fills it in Settings
  await t.db.insert(settings).values({ key: "company", value: {
    name: "Linga Bhairavi Enterprise", address: "No. 5, Bagalur Road, Hosur, Tamil Nadu 635109", email: "info@lbe.example", gstin: "33ABCDE1234F1Z5", phone: "+91 98949 10094",
    bank: { accountName: "Linga Bhairavi Enterprise", bankName: "Karur Vysya Bank", accountNo: "1234567890", ifsc: "KVBL0001234", branch: "Hosur" },
  } }).onConflictDoUpdate({ target: settings.key, set: { value: {
    name: "Linga Bhairavi Enterprise", address: "No. 5, Bagalur Road, Hosur, Tamil Nadu 635109", email: "info@lbe.example", gstin: "33ABCDE1234F1Z5", phone: "+91 98949 10094",
    bank: { accountName: "Linga Bhairavi Enterprise", bankName: "Karur Vysya Bank", accountNo: "1234567890", ifsc: "KVBL0001234", branch: "Hosur" },
  } } });
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("cash bill", () => {
  let paidId: number;
  let unpaidId: number;

  it("a walk-in cash bill paid now: LBE/CB series, no GST, paid, units kept, price history written", async () => {
    const url = await redirectOf(createCashBill(cashForm(
      { customerMode: "walk_in", walkInName: "Ravi Kumar", walkInPhone: "98765 43210", paidNow: "on", mode: "upi", reference: "UPI 4411" },
      [
        { itemId: null, description: "ABC 6 kg extinguisher refilling", qty: 2, unit: "Nos", rate: 450 },
        { itemId, description: "Hose reel nozzle", qty: 1, unit: "Set", rate: 1250 },
      ],
    )));
    paidId = idFrom(url, "/billing/invoices");
    expect(paidId).toBeGreaterThan(0);
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, paidId));
    expect(inv.number).toMatch(/^LBE\/CB\/\d{4}-\d{2}\/0001$/);
    expect(inv).toMatchObject({ docType: "bill_of_supply", billFormat: "cash_bill", subtotal: 2150, taxAmount: 0, total: 2150, paidAmount: 2150, status: "paid", walkInName: "Ravi Kumar", walkInPhone: "98765 43210" });
    const [cust] = await t.db.select().from(customers).where(eq(customers.id, inv.customerId));
    expect(cust.name).toBe(WALK_IN_CUSTOMER);
    expect(cust.autoReminders).toBe(false);
    const lines = await t.db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, paidId));
    expect(lines.map((l) => [l.unit, Number(l.gstRate), Number(l.amount)])).toEqual([["Nos", 0, 900], ["Set", 0, 1250]]);
    const [pay] = await t.db.select().from(payments).where(eq(payments.salesInvoiceId, paidId));
    expect(pay).toMatchObject({ direction: "in", amount: 2150, mode: "upi", reference: "UPI 4411" });
    expect(await t.db.select().from(priceHistory).where(and(eq(priceHistory.refType, "sales_invoice"), eq(priceHistory.refId, paidId)))).toHaveLength(1);
    const logs = await t.db.select().from(auditLog).where(eq(auditLog.entityType, "sales_invoice"));
    expect(logs.some((l) => l.entityId === paidId && l.action === "create")).toBe(true);
  });

  it("a second walk-in reuses the walk-in customer; unpaid bills to a customer count as receivables and in the GST register", async () => {
    const walkUrl = await redirectOf(createCashBill(cashForm({ customerMode: "walk_in", walkInName: "Meena" }, [{ itemId: null, description: "CO2 4.5 kg refilling", qty: 1, unit: "Nos", rate: 900 }])));
    const walkId = idFrom(walkUrl, "/billing/invoices");
    const walk = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, walkId));
    const first = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, paidId));
    expect(walk[0].customerId).toBe(first[0].customerId);
    expect(walk[0].number).toMatch(/\/0002$/);
    expect(await t.db.select().from(customers).where(eq(customers.name, WALK_IN_CUSTOMER))).toHaveLength(1);

    unpaidId = idFrom(await redirectOf(createCashBill(cashForm({ customerMode: "existing", customerId: String(customerId) }, [{ itemId: null, description: "Fire safety training", qty: 1, unit: "Job", rate: 5000 }]))), "/billing/invoices");
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, unpaidId));
    expect(inv).toMatchObject({ customerId, status: "issued", paidAmount: 0, total: 5000, walkInName: null });
    const open = (await loadOpenInvoices(t.db)).filter((r) => r.customerId === customerId);
    expect(open.map((o) => o.id)).toContain(unpaidId);
    const tot = registerTotals((await loadRegister(t.db, { from: today, to: today })).filter((r) => [paidId, unpaidId].includes(r.id)));
    expect(tot.without).toMatchObject({ count: 2, total: 7150, received: 2150, outstanding: 5000, gst: 0 });
  });

  it("refuses a walk-in without a name, a customer bill without a customer, and empty lines", async () => {
    expect(await redirectOf(createCashBill(cashForm({ customerMode: "walk_in" }, [{ itemId: null, description: "x", qty: 1, unit: "Nos", rate: 1 }])))).toMatch(/err=Enter the buyer's name/);
    expect(await redirectOf(createCashBill(cashForm({ customerMode: "existing" }, [{ itemId: null, description: "x", qty: 1, unit: "Nos", rate: 1 }])))).toMatch(/err=Pick a customer/);
    expect(await redirectOf(createCashBill(cashForm({ customerMode: "walk_in", walkInName: "A" }, [])))).toMatch(/err=/);
  });

  it("prints in the cash bill format with words that match the total", async () => {
    const html = await writePrint("cash-bill", await CashBillPrint({ params: Promise.resolve({ id: String(paidId) }) }));
    expect(html).toContain("CASH BILL");
    expect(html).toContain("M/s. LINGA BHAIRAVI ENTERPRISE");
    expect(html).toContain("GSTIN/UIN: 33ABCDE1234F1Z5");
    expect(html).toContain("Ravi Kumar");
    expect(html).toContain("98765 43210");
    expect(html).toMatch(/Ref\. No: <b>LBE\/CB\//);
    expect(html).toContain(`${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}`);
    expect(html).toContain("Two Thousand One Hundred Fifty Rupees only.");
    expect(html).toContain(CASH_BILL_DEFAULT_PAYMENT_NOTE);
    expect(html).toContain("Karur Vysya Bank");
    expect(html).toContain("Authorized Signatory");
    expect(html).toContain("2,150.00");
    await writePrint("cash-bill-customer", await CashBillPrint({ params: Promise.resolve({ id: String(unpaidId) }) }));
  });

  it("a tax invoice is sent to its own print instead", async () => {
    const [tax] = await t.db.select({ id: salesInvoices.id }).from(salesInvoices).where(eq(salesInvoices.docType, "tax_invoice")).limit(1);
    if (!tax) return;
    await expect(CashBillPrint({ params: Promise.resolve({ id: String(tax.id) }) })).rejects.toThrow(`REDIRECT /billing/invoices/${tax.id}/print`);
  });

  it("goes to Tally once, as a sales voucher without GST, and is not sent again", async () => {
    const { loadTallyConfig, saveTallyConfig } = await import("@/lib/tally/config");
    const { simulateTally } = await import("@/lib/tally/simulator");
    const { runTallySync } = await import("@/lib/tally/sync");
    await saveTallyConfig(t.db, { ...(await loadTallyConfig(t.db)), enabled: true, mode: "demo", direction: "both" });
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, paidId));
    const run = async () => {
      const sent: string[] = [];
      await runTallySync(t.db, { trigger: "manual", transport: async (xml) => { sent.push(xml); return simulateTally(t.db, xml); } });
      return sent.filter((x) => x.includes(`<VOUCHERNUMBER>${inv.number}</VOUCHERNUMBER>`));
    };
    const first = await run();
    expect(first).toHaveLength(1);
    expect(first[0]).not.toMatch(/CGST|SGST|IGST/);
    expect(await run()).toHaveLength(0);
  }, 120_000);
});

describe("training report", () => {
  let reportId: number;
  let orderId: number;

  function reportForm(p: Record<string, string>, attendees: unknown[]) {
    const f = new FormData();
    f.set("customerId", String(customerId));
    f.set("reportDate", "2026-12-12");
    f.set("trainerName", "S. Murugan");
    f.set("clientRepresentative", "K. Ramesh, HR Manager");
    f.set("sec_objective", TRAINING_DEFAULTS.objective);
    f.set("sec_topics", TRAINING_DEFAULTS.topics.join("\n"));
    f.set("sec_practicalIntro", TRAINING_DEFAULTS.practicalIntro);
    f.set("sec_practical", TRAINING_DEFAULTS.practical.join("\n"));
    f.set("sec_participation", TRAINING_DEFAULTS.participation);
    f.set("sec_observations", TRAINING_DEFAULTS.observations.join("\n"));
    f.set("sec_conclusion", TRAINING_DEFAULTS.conclusion);
    f.set("sec_recommendations", TRAINING_DEFAULTS.recommendations.join("\n"));
    for (const [k, v] of Object.entries(p)) f.set(k, v);
    f.set("attendees", JSON.stringify(attendees));
    return f;
  }

  it("reads an attendee sheet (CSV)", async () => {
    const f = new FormData();
    f.set("file", new File(["S. no,Emp No,Name,Department,Plant,ID Number\n1,1001,Arun K,Production,Plant 1,9876543210\n2,1002,Priya S,Stores,Plant 2,9876543211\n"], "attendees.csv", { type: "text/csv" }));
    const r = await readAttendeeFile(f);
    expect(r.ok && r.rows.map((a) => a.name)).toEqual(["Arun K", "Priya S"]);
    const bad = new FormData();
    bad.set("file", new File(["hello"], "list.txt"));
    expect(await readAttendeeFile(bad)).toMatchObject({ ok: false });
  });

  it("saves against the customer's order with attendees, numbered on the LBE/TR series", async () => {
    const [o] = await t.db.insert(salesOrders).values({ number: "LBE/SO/TEST/TR1", customerId, orderDate: today, customerPoNumber: "PO-778", status: "open" } as typeof salesOrders.$inferInsert).returning({ id: salesOrders.id });
    orderId = o.id;
    const people = Array.from({ length: 64 }, (_, i) => ({ empNo: String(2000 + i), name: `Employee ${i + 1}`, department: i % 2 ? "Production" : "Maintenance", plant: `Plant ${(i % 3) + 1}`, phone: `98400${String(10000 + i)}` }));
    const url = await redirectOf(createTrainingReport(reportForm({ orderId: String(orderId), customerPo: "" }, [...people, { name: "  " }])));
    reportId = idFrom(url, "/training-reports");
    expect(reportId).toBeGreaterThan(0);
    const [r] = await t.db.select().from(trainingReports).where(eq(trainingReports.id, reportId));
    expect(r.number).toMatch(/^LBE\/TR\/2026-27\/0001$/);
    expect(r).toMatchObject({ customerId, orderId, trainerName: "S. Murugan", reportDate: "2026-12-12" });
    expect((r.sections as { topics: string[] }).topics).toHaveLength(8);
    expect(await t.db.select().from(trainingAttendees).where(eq(trainingAttendees.reportId, reportId))).toHaveLength(64);
    const [log] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "training_report"), eq(auditLog.entityId, reportId)));
    expect(log.action).toBe("create");
  });

  it("refuses an order of another customer", async () => {
    const [other] = await t.db.insert(customers).values({ name: "Other Co" }).returning({ id: customers.id });
    const url = await redirectOf(createTrainingReport(reportForm({ customerId: String(other.id), orderId: String(orderId) }, [{ name: "A" }])));
    expect(url).toMatch(/err=Order LBE\/SO\/TEST\/TR1 belongs to a different customer/);
  });

  it("prints on the letterhead with the sections, sign-off and attendee list", async () => {
    const html = await writePrint("training-report", await TrainingPrint({ params: Promise.resolve({ id: String(reportId) }) }));
    expect(html).toContain("FIRE FIGHTING TRAINING REPORT");
    expect(html).toContain("Date: 12.12.2026");
    expect(html).toContain("Sri Balaji Textiles");
    expect(html).toContain("Ref: Your PO No. PO-778");
    for (const h of ["1. Objective", "2. Topics Covered", "3. Practical Demonstration", "4. Participation", "5. Observations", "6. Conclusion", "Recommendations"]) expect(html).toContain(h);
    expect(html).toContain("PASS technique (Pull, Aim, Squeeze, Sweep) for operating fire extinguishers");
    expect(html).toContain("Conducted By:");
    expect(html).toContain("Encl: List of Attendees");
    expect(html).toContain("Phone / ID");
    expect(html).toContain("Employee 64");
  });

  it("edits text and attendees (audited with the changes); a cleared section is left out of the print", async () => {
    const url = await redirectOf(updateTrainingReport(reportForm({ id: String(reportId), orderId: String(orderId), sec_observations: "" }, [{ empNo: "1", name: "Only One", department: "QA", plant: "P1", phone: "1" }])));
    expect(url).toMatch(/ok=/);
    expect(await t.db.select().from(trainingAttendees).where(eq(trainingAttendees.reportId, reportId))).toHaveLength(1);
    const logs = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "training_report"), eq(auditLog.action, "update")));
    const changes = logs[0].changes as Record<string, unknown>;
    expect(Object.keys(changes).sort()).toEqual(["attendees", "sections"]);
    const html = renderToStaticMarkup(await TrainingPrint({ params: Promise.resolve({ id: String(reportId) }) }));
    expect(html).not.toContain("Observations");
    expect(html).toContain("5. Conclusion");
  });

  it("deletes the report and its attendees", async () => {
    expect(await redirectOf(deleteTrainingReport((() => { const f = new FormData(); f.set("id", String(reportId)); return f; })()))).toMatch(/ok=/);
    expect(await t.db.select().from(trainingReports).where(eq(trainingReports.id, reportId))).toHaveLength(0);
    expect(await t.db.select().from(trainingAttendees).where(eq(trainingAttendees.reportId, reportId))).toHaveLength(0);
  });
});
