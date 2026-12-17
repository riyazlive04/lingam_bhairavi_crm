/**
 * Owner-editable document and customer settings (settings JSON, no schema change): refill rate card, AMC package
 * inclusions, logo / signatory / signature / stamp, Form 3 divisions, default credit limit and the bulk credit update.
 * Runs the real server actions and loaders against PGlite, as admin and as non-admin roles.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { and, eq, inArray } from "drizzle-orm";
import { auditLog, customers, quotationAmcOptions, quotationRefillSchedule, quotations, settings, siteSurveys, users } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { DEFAULT_DIVISION } from "@/lib/form3";
import { STANDARD_REFILL_ROWS } from "@/lib/offer-templates";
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
vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const settingsActions = await import("@/app/(app)/settings/document-actions");
const docs = await import("@/app/(app)/quotations/document-actions");
const { loadForm3 } = await import("@/app/(app)/site-surveys/_lib/form3");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number | boolean | File | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== false) f.set(k, v instanceof File ? v : v === true ? "on" : String(v));
  return f;
};
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(7)]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(9)]);
const file = (bytes: Uint8Array, name: string, type: string) => new File([new Uint8Array(bytes)], name, { type });
const dataUrl = (mime: string, b: Uint8Array) => `data:${mime};base64,${Buffer.from(b).toString("base64")}`;
const setting = async (key: string) => (await t.db.select().from(settings).where(eq(settings.key, key)))[0]?.value as Record<string, unknown> | undefined;

let qid = 0;
let custA = 0;
let custB = 0;

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  const [a] = await t.db.insert(customers).values({ name: "Zeta Bulk Credit Industries", type: "customer", creditLimit: 100000, paymentTermsDays: 30 }).returning({ id: customers.id });
  const [b] = await t.db.insert(customers).values({ name: "Omega Bulk Credit Foods", type: "customer", creditLimit: 0, paymentTermsDays: 15 }).returning({ id: customers.id });
  custA = a.id; custB = b.id;
  const [q] = await t.db.insert(quotations).values({
    number: "LBE/Q/TEST/SETTINGS", customerId: a.id, status: "draft", quoteDate: "2026-12-11", preparedBy: ids.sales!,
    markupPct: 40, discountPct: 0, gstPct: 18, offerType: "extinguisher",
  }).returning({ id: quotations.id });
  qid = q.id;
});
afterAll(async () => { await t?.close(); });

describe("non-admin is refused on the server", () => {
  it("every settings action throws or returns an error for sales, operations and accounts", async () => {
    for (const role of ["sales", "operations", "accounts"] as Role[]) {
      as(role);
      await expect(settingsActions.saveDocBranding(fd({ signatoryName: "X" }))).rejects.toThrow(/permission/);
      await expect(settingsActions.saveRefillRateCard(fd({ count: 1, type_0: "ABC", refill_0: 1 }))).rejects.toThrow(/permission/);
      await expect(settingsActions.saveForm3Settings(fd({ defaultDivision: "X" }))).rejects.toThrow(/permission/);
      await expect(settingsActions.saveCustomerDefaults(fd({ creditLimit: 1 }))).rejects.toThrow(/permission/);
      await expect(settingsActions.applyCreditImport(fd({ payload: JSON.stringify([{ customerId: custA, creditLimit: 1, creditDays: null }]) }))).rejects.toThrow(/permission/);
      await expect(docs.saveOfferTemplates(fd({}))).rejects.toThrow(/permission/);
      const csv = file(new TextEncoder().encode("Customer name,Credit limit\nZeta Bulk Credit Industries,1"), "c.csv", "text/csv");
      const r = await settingsActions.previewCreditImport({ status: "idle" }, fd({ file: csv }));
      expect(r).toEqual({ status: "error", message: "You do not have permission for this action" });
    }
    for (const k of ["documentBranding", "refillRateCard", "form3", "customerDefaults"]) expect(await setting(k)).toBeUndefined();
    const [c] = await t.db.select().from(customers).where(eq(customers.id, custA));
    expect(c.creditLimit).toBe(100000);
  });
});

describe("refill rate card (Annexure C)", () => {
  it("without a saved card, the quote gets the standard rows", async () => {
    as("sales");
    expect(await redirectOf(docs.addStandardRefillRows(fd({ id: qid })))).toContain(`${STANDARD_REFILL_ROWS.length} standard refill rows added`);
    await t.db.delete(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, qid));
  });

  it("admin edits, adds and deletes rows; the saved card drives addStandardRefillRows", async () => {
    as("admin");
    const form = fd({
      count: 4,
      type_0: "ABC", capacity_0: "6 kg", refill_0: 750, hpt_0: 150, freq_0: 12, // edited
      type_1: "CO2", capacity_1: "2 kg", refill_1: 450, remove_1: true, // deleted
      type_2: "Modular ABC", capacity_2: "10 kg", refill_2: 1800, hpt_2: "", freq_2: 24, // added
      type_3: "", capacity_3: "", refill_3: "", // blank
    });
    expect(await redirectOf(settingsActions.saveRefillRateCard(form))).toContain("ok=Refill rate card saved (2 rows)");
    expect((await setting("refillRateCard"))?.rows).toHaveLength(2);
    expect(await redirectOf(settingsActions.saveRefillRateCard(fd({ count: 1, type_0: "ABC", refill_0: "" })))).toContain("err=Row 1");
    expect(await redirectOf(settingsActions.saveRefillRateCard(fd({ count: 2, type_0: "ABC", refill_0: 1, type_1: "abc", refill_1: 2 })))).toContain("listed twice");

    as("sales");
    expect(await redirectOf(docs.addStandardRefillRows(fd({ id: qid })))).toContain("2 standard refill rows added");
    const rows = await t.db.select().from(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, qid));
    expect(rows.map((r) => [r.extinguisherType, r.capacity, r.refillRate, r.hptRate, r.frequencyMonths, r.qty]).sort()).toEqual([
      ["ABC", "6 kg", 750, 150, 12, 1], ["Modular ABC", "10 kg", 1800, 0, 24, 1],
    ]);
    expect(await redirectOf(docs.addStandardRefillRows(fd({ id: qid })))).toContain("err=");

    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "settings"), eq(auditLog.userId, ids.admin!)));
    expect(a).toBeTruthy();
  });
});

describe("AMC package inclusions (Annexure B)", () => {
  it("saved inclusions per offer type and term drive loadDefaultAmcOptions", async () => {
    as("admin");
    const form = fd({
      fee_extinguisher_1: 95000, fee_extinguisher_2: 92000, fee_extinguisher_3: 89000,
      visits_extinguisher_1: 3, reports_extinguisher_1: true,
      visits_extinguisher_2: 6, reports_extinguisher_2: true, qr_extinguisher_2: true,
      visits_extinguisher_3: 24, reports_extinguisher_3: true, qr_extinguisher_3: true, demo_extinguisher_3: true, priority_extinguisher_3: true,
      // fire alarm: unchanged template packages
      visits_fire_alarm_1: 2, reports_fire_alarm_1: true,
      visits_fire_alarm_2: 4, reports_fire_alarm_2: true, qr_fire_alarm_2: true, demo_fire_alarm_2: true,
      visits_fire_alarm_3: 12, reports_fire_alarm_3: true, qr_fire_alarm_3: true, demo_fire_alarm_3: true, priority_fire_alarm_3: true,
    });
    expect(await redirectOf(docs.saveOfferTemplates(form))).toContain("ok=Offer templates saved");
    const saved = (await setting("offerTemplates")) as Record<string, Record<string, unknown>>;
    expect(saved.extinguisher.amcInclusions).toBeTruthy();
    expect(saved.fire_alarm).toBeUndefined(); // same as the template: nothing stored

    as("sales");
    expect(await redirectOf(docs.loadDefaultAmcOptions(fd({ id: qid })))).toContain("3 standard AMC options added");
    const opts = await t.db.select().from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, qid));
    expect(opts.sort((x, y) => x.termYears - y.termYears).map((o) => [o.termYears, o.annualFee, o.visitsPerYear, o.reports, o.qrRegister, o.staffDemo, o.prioritySupport]))
      .toEqual([[1, 95000, 3, true, false, false, false], [2, 92000, 6, true, true, false, false], [3, 89000, 24, true, true, true, true]]);
  });
});

describe("logo, signatory, signature and stamp", () => {
  it("rejects SVG, wrong magic bytes and oversize images, and stores nothing", async () => {
    as("admin");
    const svg = file(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"), "logo.svg", "image/svg+xml");
    expect(await redirectOf(settingsActions.saveDocBranding(fd({ logo: svg })))).toMatch(/err=Logo: Only PNG, JPEG or WebP/);
    const renamed = file(new TextEncoder().encode("%PDF-1.7 not an image"), "logo.png", "image/png");
    expect(await redirectOf(settingsActions.saveDocBranding(fd({ signature: renamed })))).toMatch(/err=Signature: Only PNG/);
    const big = new Uint8Array(300 * 1024 + 1); big.set(PNG);
    expect(await redirectOf(settingsActions.saveDocBranding(fd({ stamp: file(big, "stamp.png", "image/png") })))).toMatch(/err=Stamp: .*300 KB/);
    expect(await setting("documentBranding")).toBeUndefined();
  });

  it("prints the logo and signatory; the signature and stamp only with the toggle on", async () => {
    as("admin");
    const logoUrl = dataUrl("image/png", PNG);
    const sigUrl = dataUrl("image/jpeg", JPEG);
    const stampUrl = dataUrl("image/png", PNG.map((x, i) => (i < 8 ? x : 3)));
    expect(await redirectOf(settingsActions.saveDocBranding(fd({
      signatoryName: "R. Sundaram", signatoryDesignation: "Managing Director",
      logo: file(PNG, "logo.png", "image/png"), signature: file(JPEG, "sig.jpg", "image/jpeg"),
      stamp: file(PNG.map((x, i) => (i < 8 ? x : 3)), "stamp.png", "image/png"),
    })))).toContain("ok=Logo and signatory saved");
    const stored = (await setting("documentBranding"))!;
    expect(stored.logo).toBe(logoUrl);
    expect(stored.printSignature).toBe(false);
    // the audit entry records the change but never the image bytes
    const [entry] = await t.db.select().from(auditLog).where(eq(auditLog.entityType, "settings")).orderBy(auditLog.id).then((r) => r.slice(-1));
    expect(JSON.stringify(entry.changes)).toContain("R. Sundaram");
    expect(JSON.stringify(entry.changes)).not.toContain("base64");

    as("sales");
    const { default: PrintQuotationPage } = await import("@/app/(app)/quotations/[id]/print/page");
    let json = JSON.stringify(await PrintQuotationPage({ params: Promise.resolve({ id: String(qid) }) }));
    expect(json).toContain("/brand/chakraa-fire.png"); // owner 17 Dec 2026: every print carries the Chakraa Fire logo
    expect(json).toContain("R. Sundaram");
    expect(json).not.toContain(sigUrl);
    expect(json).not.toContain(stampUrl);

    as("admin");
    // keep the images (no new files), switch printing on
    await redirectOf(settingsActions.saveDocBranding(fd({ signatoryName: "R. Sundaram", signatoryDesignation: "Managing Director", printSignature: true })));
    as("sales");
    json = JSON.stringify(await PrintQuotationPage({ params: Promise.resolve({ id: String(qid) }) }));
    expect(json).toContain(sigUrl);
    expect(json).toContain(stampUrl);

    // removing the logo returns the letterhead to the company's default mark
    as("admin");
    await redirectOf(settingsActions.saveDocBranding(fd({ signatoryName: "R. Sundaram", remove_logo: true, printSignature: true })));
    as("sales");
    json = JSON.stringify(await PrintQuotationPage({ params: Promise.resolve({ id: String(qid) }) }));
    expect(json).not.toContain(logoUrl);
    expect(json).toContain('"src":"/brand/chakraa-fire.png"');
    expect(json).toContain(stampUrl); // the stamp is still printed
    expect((await setting("documentBranding"))!.logo).toBeNull();
  });
});

describe("Form 3 divisions", () => {
  it("the Form 3 default division comes from settings", async () => {
    const [s] = await t.db.insert(siteSurveys).values({ number: "SS/TEST/SET", projectName: "Godown", customerId: custA }).returning();
    expect((await loadForm3(t.db, s.id))!.values.division).toBe(DEFAULT_DIVISION);
    as("admin");
    expect(await redirectOf(settingsActions.saveForm3Settings(fd({ defaultDivision: "Vellore Division, Vellore", divisions: "Dharmapuri Division, Dharmapuri\nVellore Division, Vellore" }))))
      .toContain("ok=Form 3 divisions saved");
    const d = (await loadForm3(t.db, s.id))!;
    expect(d.values.division).toBe("Vellore Division, Vellore");
    expect(d.divisions).toEqual(["Vellore Division, Vellore", "Dharmapuri Division, Dharmapuri"]);
    expect(await redirectOf(settingsActions.saveForm3Settings(fd({ defaultDivision: "" })))).toContain("err=");
  });
});

describe("credit limits", () => {
  it("new customers get the default credit limit; only the owner can type a different one", async () => {
    as("admin");
    expect(await redirectOf(settingsActions.saveCustomerDefaults(fd({ creditLimit: 250000 })))).toContain("ok=Default credit limit saved");
    as("sales");
    const { createCustomer } = await import("@/app/(app)/customers/actions");
    await redirectOf(createCustomer(fd({ name: "Default Limit Traders", type: "customer", paymentTermsDays: 30, creditLimit: "" })));
    await redirectOf(createCustomer(fd({ name: "Typed Limit Traders", type: "customer", paymentTermsDays: 30, creditLimit: 0 })));
    const made = await t.db.select({ name: customers.name, creditLimit: customers.creditLimit }).from(customers)
      .where(inArray(customers.name, ["Default Limit Traders", "Typed Limit Traders"]));
    // a sales user cannot set the limit (0 would mean no limit), so the default applies
    expect(Object.fromEntries(made.map((m) => [m.name, m.creditLimit]))).toEqual({ "Default Limit Traders": 250000, "Typed Limit Traders": 250000 });
    as("admin");
    await redirectOf(createCustomer(fd({ name: "Owner Limit Traders", type: "customer", paymentTermsDays: 30, creditLimit: 0 })));
    const [own] = await t.db.select({ creditLimit: customers.creditLimit }).from(customers).where(inArray(customers.name, ["Owner Limit Traders"]));
    expect(own.creditLimit).toBe(0);
  });

  it("bulk update: preview shows matched and unmatched rows, apply changes only the matched ones and audits each", async () => {
    as("admin");
    const csv = [
      "Customer name,Credit limit,Credit days",
      "zeta bulk credit industries,\"₹3,00,000\",45",
      "OMEGA BULK CREDIT FOODS,75000,",
      "Nobody Pvt Ltd,1000,30",
    ].join("\n");
    const preview = await settingsActions.previewCreditImport({ status: "idle" }, fd({ file: file(new TextEncoder().encode(csv), "limits.csv", "text/csv") }));
    if (preview.status !== "ok") throw new Error(JSON.stringify(preview));
    expect(preview.matched.map((m) => [m.customerId, m.creditLimit, m.creditDays])).toEqual([[custA, 300000, 45], [custB, 75000, null]]);
    expect(preview.unmatched).toEqual([{ row: 4, name: "Nobody Pvt Ltd", reason: "No customer with this exact name" }]);
    // nothing changed by the preview
    expect((await t.db.select().from(customers).where(eq(customers.id, custA)))[0].creditLimit).toBe(100000);

    const bad = await settingsActions.previewCreditImport({ status: "idle" }, fd({ file: file(new TextEncoder().encode("<svg/>"), "limits.svg", "image/svg+xml") }));
    expect(bad.status).toBe("error");

    const payload = JSON.stringify(preview.matched.map((m) => ({ customerId: m.customerId, creditLimit: m.creditLimit, creditDays: m.creditDays })));
    expect(await redirectOf(settingsActions.applyCreditImport(fd({ payload })))).toContain("ok=Credit limits updated for 2 customers");
    const after = await t.db.select().from(customers).where(inArray(customers.id, [custA, custB]));
    const byId = Object.fromEntries(after.map((c) => [c.id, [c.creditLimit, c.paymentTermsDays]]));
    expect(byId[custA]).toEqual([300000, 45]);
    expect(byId[custB]).toEqual([75000, 15]);

    const audits = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "customer"), inArray(auditLog.entityId, [custA, custB])));
    const a = audits.find((x) => x.entityId === custA)!;
    expect(a.changes).toEqual({ creditLimit: [100000, 300000], paymentTermsDays: [30, 45] });
    expect(audits.find((x) => x.entityId === custB)!.changes).toEqual({ creditLimit: [0, 75000] });

    // applying the same file again changes nothing
    expect(await redirectOf(settingsActions.applyCreditImport(fd({ payload })))).toContain("Nothing changed");
    expect(await redirectOf(settingsActions.applyCreditImport(fd({ payload: "not json" })))).toContain("err=");
    expect(await redirectOf(settingsActions.applyCreditImport(fd({ payload: JSON.stringify([{ customerId: 999999, creditLimit: 1, creditDays: null }]) })))).toContain("err=");
  });
});
