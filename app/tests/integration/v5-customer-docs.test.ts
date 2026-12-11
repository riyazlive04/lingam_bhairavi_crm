/**
 * v5 customer documents (FA / FE techno-commercial offers): Annexure B AMC options, Annexure C refill
 * schedule, customer-safe print data with the central contact, and the technical BOQ engineer approval.
 * Runs the real server actions and loaders against PGlite.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { and, eq } from "drizzle-orm";
import { customers, quotationAmcOptions, quotationLines, quotationRefillSchedule, quotations, settings, users } from "@/db/schema";
import { computeQuoteTotals } from "@/lib/pricing";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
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
// vitest compiles page JSX with the classic runtime: give it React so the pages return their element tree
vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const docs = await import("@/app/(app)/quotations/document-actions");
const { loadOfferDocument } = await import("@/app/(app)/quotations/_lib/offer-document");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number | boolean | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== false) f.set(k, v === true ? "on" : String(v));
  return f;
};

const SALES_PHONE = "9000011111";
const SALES_EMAIL = "sales.person@example.com";
const CENTRAL = "Central office: 1800 000 0000, office@example.com";
let qid = 0;

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  await t.db.update(users).set({ phone: SALES_PHONE, email: SALES_EMAIL }).where(eq(users.id, ids.sales!));
  const [c] = await t.db.select().from(settings).where(eq(settings.key, "company"));
  await t.db.update(settings).set({ value: { ...(c.value as Record<string, unknown>), centralContact: CENTRAL } }).where(eq(settings.key, "company"));
  const [cust] = await t.db.insert(customers).values({ name: "Sample Industrial Client", type: "customer" }).returning({ id: customers.id });
  const [q] = await t.db.insert(quotations).values({
    number: "LBE/Q/TEST/0001", customerId: cust.id, status: "draft", quoteDate: "2026-12-11", preparedBy: ids.sales!,
    markupPct: 40, discountPct: 0, gstPct: 18, offerType: "extinguisher",
  }).returning({ id: quotations.id });
  qid = q.id;
  await t.db.insert(quotationLines).values([
    { quotationId: qid, sortOrder: 1, description: "ABC 6 kg", qty: 30, uom: "Nos", costRate: 1500, supplyRate: 2150, erectionRate: 0, lineFloor: 1620 },
    { quotationId: qid, sortOrder: 2, description: "CO2 4.5 kg", qty: 10, uom: "Nos", costRate: 3900, supplyRate: 5200, erectionRate: 0 },
  ]);
});
afterAll(async () => { await t?.close(); });

describe("Annexure B: AMC options", () => {
  it("adds the template defaults, edits one, and keeps only one selected", async () => {
    as("sales");
    expect(await redirectOf(docs.loadDefaultAmcOptions(fd({ id: qid })))).toContain("ok=3 standard AMC options added");
    let opts = await t.db.select().from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, qid));
    expect(opts.map((o) => o.annualFee).sort()).toEqual([84000, 87000, 90000]);
    expect(await redirectOf(docs.loadDefaultAmcOptions(fd({ id: qid })))).toContain("err=");

    const two = opts.find((o) => o.termYears === 2)!;
    await redirectOf(docs.saveAmcOption(fd({ id: qid, optionId: two.id, termYears: 2, annualFee: 80000, visitsPerYear: 6, reports: true, qrRegister: true })));
    const [edited] = await t.db.select().from(quotationAmcOptions).where(eq(quotationAmcOptions.id, two.id));
    expect([edited.annualFee, edited.total, edited.visitsPerYear, edited.staffDemo]).toEqual([80000, 160000, 6, false]);

    const one = opts.find((o) => o.termYears === 1)!;
    const three = opts.find((o) => o.termYears === 3)!;
    await redirectOf(docs.selectAmcOption(fd({ id: qid, optionId: one.id })));
    await redirectOf(docs.selectAmcOption(fd({ id: qid, optionId: three.id })));
    opts = await t.db.select().from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, qid));
    expect(opts.filter((o) => o.selected).map((o) => o.id)).toEqual([three.id]);

    await redirectOf(docs.deleteAmcOption(fd({ id: qid, optionId: one.id })));
    expect(await t.db.select().from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, qid))).toHaveLength(2);
    // a hand-added option
    expect(await redirectOf(docs.saveAmcOption(fd({ id: qid, termYears: 1, annualFee: 50000, visitsPerYear: 2, reports: true })))).toContain("AMC option added");
  });

  it("is refused for a role that cannot write quotations", async () => {
    as("engineer");
    await expect(docs.saveAmcOption(fd({ id: qid, termYears: 1, annualFee: 1, visitsPerYear: 1 }))).rejects.toThrow(/permission/);
  });
});

describe("Annexure C: refill schedule", () => {
  it("adds standard rows, edits and removes one, and stays out of the quotation totals", async () => {
    as("sales");
    const before = await loadOfferDocument(t.db, qid);
    expect(await redirectOf(docs.addStandardRefillRows(fd({ id: qid })))).toContain("8 standard refill rows added");
    let rows = await t.db.select().from(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, qid));
    expect(rows).toHaveLength(8);
    const abc6 = rows.find((r) => r.extinguisherType === "ABC" && r.capacity === "6 kg")!;
    await redirectOf(docs.saveRefillRow(fd({ id: qid, rowId: abc6.id, extinguisherType: "ABC", capacity: "6 kg", qty: 40, refillRate: 700, hptRate: 100, frequencyMonths: 12 })));
    const water = rows.find((r) => r.extinguisherType === "Water")!;
    await redirectOf(docs.deleteRefillRow(fd({ id: qid, rowId: water.id })));
    expect(await redirectOf(docs.saveRefillRow(fd({ id: qid, extinguisherType: "", qty: 1, refillRate: 1 })))).toContain("err=");
    rows = await t.db.select().from(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, qid));
    expect(rows).toHaveLength(7);

    const doc = (await loadOfferDocument(t.db, qid))!;
    expect(doc.refillRows.find((r) => r.id === abc6.id)?.qty).toBe(40);
    expect(doc.refillTotals.total).toBeGreaterThan(40 * 800 - 1);
    // the BOQ totals come from the quote lines only
    const lines = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, qid));
    const expected = computeQuoteTotals(lines, 0, 18);
    expect(doc.totals.grand).toBe(expected.grand);
    expect(doc.totals.grand).toBe(before!.totals.grand);
    expect(doc.totals.supply).toBe(30 * 2150 + 10 * 5200);
  });
});

describe("customer print data", () => {
  it("carries no cost, markup or floor and uses the central contact, not the salesperson", async () => {
    const doc = (await loadOfferDocument(t.db, qid))!;
    const json = JSON.stringify(doc);
    for (const k of ["costRate", "costTotal", "markupPct", "lineFloor", "costVendorId", "marginPct", "\"cost\""]) expect(json).not.toContain(k);
    expect(json).not.toContain(SALES_PHONE);
    expect(json).not.toContain(SALES_EMAIL);
    expect(doc.contact).toBe(CENTRAL);
    expect(doc.brand).toBe("Chakraa Fire");
    expect(doc.template.title).toBe("Extinguisher | Techno-commercial offer");
    expect(doc.lines.every((l) => Object.keys(l).every((k) => !/cost|floor|categor/i.test(k)))).toBe(true);
  });

  it("the print page passes only customer-safe data and the central contact", async () => {
    as("sales");
    const { default: PrintQuotationPage } = await import("@/app/(app)/quotations/[id]/print/page");
    const el = await PrintQuotationPage({ params: Promise.resolve({ id: String(qid) }) });
    const json = JSON.stringify(el);
    expect(json).not.toContain("costRate");
    expect(json).not.toContain("lineFloor");
    expect(json).not.toContain(SALES_PHONE);
    expect(json).not.toContain(SALES_EMAIL);
    expect(json).toContain(CENTRAL);
    expect(json).toContain("Extinguisher | Techno-commercial offer");
  });

  it("offer type and brand are saved from the quote", async () => {
    as("sales");
    await redirectOf(docs.saveOfferSettings(fd({ id: qid, offerType: "fire_alarm", brand: "Chakraa Fire Systems" })));
    const doc = (await loadOfferDocument(t.db, qid))!;
    expect(doc.offerType).toBe("fire_alarm");
    expect(doc.brand).toBe("Chakraa Fire Systems");
    expect(await redirectOf(docs.saveOfferSettings(fd({ id: qid, offerType: "bogus" })))).toContain("err=");
  });
});

describe("technical BOQ: spec to confirm and engineer approval", () => {
  it("flagging a line sets pending, blocks sending, and the engineer approves", async () => {
    const [l1] = await t.db.select().from(quotationLines).where(and(eq(quotationLines.quotationId, qid), eq(quotationLines.sortOrder, 1)));
    as("sales");
    const f = fd({ id: qid });
    f.append("spec", String(l1.id));
    expect(await redirectOf(docs.saveSpecFlags(f))).toContain("waits for engineer approval");
    let [q] = await t.db.select().from(quotations).where(eq(quotations.id, qid));
    expect(q.techBoqStatus).toBe("pending");
    const [flagged] = await t.db.select().from(quotationLines).where(eq(quotationLines.id, l1.id));
    expect(flagged.specToConfirm).toBe(true);

    // sending is blocked on the server while pending
    const { markSent } = await import("@/app/(app)/quotations/actions");
    expect(await redirectOf(markSent(fd({ id: qid })))).toMatch(/technical BOQ/i);

    // sales cannot decide; a rejection needs a note
    expect(await redirectOf(docs.decideTechBoq(fd({ quotationId: qid, decision: "approve" })))).toMatch(/Only the site engineer/);
    as("engineer");
    expect(await redirectOf(docs.decideTechBoq(fd({ quotationId: qid, decision: "reject" })))).toMatch(/Say what needs to change/);
    expect(await redirectOf(docs.decideTechBoq(fd({ quotationId: qid, decision: "approve", note: "Make and rating confirmed" })))).toContain("Technical BOQ approved");
    [q] = await t.db.select().from(quotations).where(eq(quotations.id, qid));
    expect(q.techBoqStatus).toBe("approved");
    expect(q.techBoqApprovedBy).toBe(ids.engineer);
    expect(q.techBoqNote).toBe("Make and rating confirmed");

    // unflagging every line clears the requirement
    as("sales");
    await redirectOf(docs.saveSpecFlags(fd({ id: qid })));
    [q] = await t.db.select().from(quotations).where(eq(quotations.id, qid));
    expect(q.techBoqStatus).toBe("not_required");
  });

  it("the technical BOQ page opens for the engineer and shows no prices", async () => {
    const [l1] = await t.db.select().from(quotationLines).where(and(eq(quotationLines.quotationId, qid), eq(quotationLines.sortOrder, 1)));
    as("sales");
    const f = fd({ id: qid });
    f.append("spec", String(l1.id));
    await redirectOf(docs.saveSpecFlags(f));
    as("engineer");
    const { default: TechBoqPage } = await import("@/app/(app)/tech-boq/[id]/page");
    const el = await TechBoqPage({ params: Promise.resolve({ id: String(qid) }), searchParams: Promise.resolve({}) });
    const json = JSON.stringify(el);
    expect(json).toContain("ABC 6 kg");
    expect(json).not.toContain("2150");
    expect(json).not.toContain("costRate");
    as("store");
    await expect(TechBoqPage({ params: Promise.resolve({ id: String(qid) }), searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT /forbidden");
  });

  it("editing the quote keeps the flag and sends a changed technical BOQ back to the engineer", async () => {
    as("engineer");
    await redirectOf(docs.decideTechBoq(fd({ quotationId: qid, decision: "approve" })));
    as("sales");
    const { saveQuotation } = await import("@/app/(app)/quotations/actions");
    const [q0] = await t.db.select().from(quotations).where(eq(quotations.id, qid));
    const ls = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, qid));
    const form = fd({ id: qid, customerId: q0.customerId, quoteDate: q0.quoteDate, markupPct: 40, discountPct: 0, gstPct: 18, projectName: "", siteLocation: "", system: "", templateId: "", validUntil: "", terms: "", notes: "" });
    form.set("lines", JSON.stringify(ls.map((l) => ({
      lineId: l.id, description: l.description, uom: l.uom, qty: l.sortOrder === 1 ? l.qty + 5 : l.qty, supplyRate: l.supplyRate, erectionRate: 0,
    }))));
    expect(await redirectOf(saveQuotation(form))).toMatch(/^\/quotations\/\d+\?ok=/);
    const [q1] = await t.db.select().from(quotations).where(eq(quotations.id, qid));
    expect(q1.techBoqStatus).toBe("pending");
    const after = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, qid));
    expect(after.filter((l) => l.specToConfirm).map((l) => l.description)).toEqual(["ABC 6 kg"]);
  });
});
