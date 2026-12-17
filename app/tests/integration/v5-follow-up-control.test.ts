/**
 * v5 (Quotation Reference Pack) slice B: independent follow-up on days 1, 5 and 15, lost verification, sales scoped
 * to its own records, audit diffs and the discount & loss watch agent. Tested through the real actions and pages.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { auditLog, customers, followUps, leads, quotationNegotiations, quotations, users } from "@/db/schema";
import { addDays, todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role | "sales2", number>> = {};
const as = (role: Role | "sales2") => {
  session = { id: ids[role]!, role: role === "sales2" ? "sales" : role, name: role, email: `${role}@lbe.demo` };
};

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const { saveQuotation, markSent, markLost } = await import("@/app/(app)/quotations/actions");
const { logFollowUp } = await import("@/app/(app)/follow-ups/actions");
const { recordCadenceFollowUp } = await import("@/app/(app)/follow-ups/cadence-actions");
const { verifyLost } = await import("@/app/(app)/leads/lost-actions");
const { markLeadLost, updateLead } = await import("@/app/(app)/leads/actions");
const { default: QuotationDetailPage } = await import("@/app/(app)/quotations/[id]/page");
const { scheduleQuoteFollowUps } = await import("@/lib/follow-up-cadence");
const { quoteScope, leadScope } = await import("@/lib/record-scope");
const { controlAgent } = await import("@/lib/agents/control");
const { controlMetrics } = await import("@/lib/control-metrics");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };

let customerId: number;
async function newDraft(role: Role | "sales2", projectName: string): Promise<number> {
  as(role);
  const form = fd({
    id: "", customerId, templateId: "", projectName, siteLocation: "Hosur", system: "", quoteDate: todayIST(), validUntil: "",
    markupPct: "40", discountPct: "0", gstPct: "18", terms: "", notes: "",
  });
  form.set("lines", JSON.stringify([{ description: "Hydrant valve (test)", uom: "Nos", qty: 2, supplyRate: 1000, erectionRate: 100, costRate: 0 }]));
  const to = await redirectOf(saveQuotation(form));
  const m = /^\/quotations\/(\d+)/.exec(to);
  if (!m) throw new Error(`save failed: ${to}`);
  return Number(m[1]);
}

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users).orderBy(users.id);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  const [s2] = await t.db.insert(users).values({ name: "Second Salesperson", email: "sales2@lbe.test", role: "sales", passwordHash: "x" }).returning({ id: users.id });
  ids.sales2 = s2.id;
  [{ id: customerId }] = await t.db.select({ id: customers.id }).from(customers).limit(1);
});
afterAll(async () => { await t?.close(); });

describe("independent follow-up on days 1, 5 and 15", () => {
  let qid: number;
  it("issuing a quotation plans three coordinator follow-ups", async () => {
    qid = await newDraft("sales", "v5B cadence");
    as("sales");
    const to = await redirectOf(markSent(fd({ id: qid })));
    expect(to).toContain("ok=");
    const slots = await t.db.select().from(followUps).where(and(eq(followUps.quotationId, qid), isNotNull(followUps.dayOffset))).orderBy(followUps.dayOffset);
    expect(slots.map((s) => s.dayOffset)).toEqual([1, 5, 15]);
    const today = todayIST();
    expect(slots.map((s) => s.date)).toEqual([addDays(today, 1), addDays(today, 5), addDays(today, 15)]);
    for (const s of slots) {
      expect(s.independent).toBe(true);
      expect(s.outcome).toBeNull();
      expect(s.outcomeVerified).toBe(false);
      expect(s.userId).toBe(ids.coordinator);
    }
    const [q] = await t.db.select({ issuedAt: quotations.issuedAt }).from(quotations).where(eq(quotations.id, qid));
    expect(q.issuedAt).not.toBeNull();
  });

  it("is idempotent: planning again adds nothing", async () => {
    expect(await scheduleQuoteFollowUps(t.db, qid, ids.admin!)).toBe(0);
    expect(await t.db.$count(followUps, and(eq(followUps.quotationId, qid), isNotNull(followUps.dayOffset)))).toBe(3);
  });

  it("sales cannot record the independent call; the coordinator can, and it is verified", async () => {
    const [slot] = await t.db.select().from(followUps).where(and(eq(followUps.quotationId, qid), eq(followUps.dayOffset, 1)));
    as("sales");
    expect(await redirectOf(recordCadenceFollowUp(fd({ id: slot.id, mode: "call", outcome: "positive", received: "yes" })))).toContain("err=");
    as("coordinator");
    expect(await redirectOf(recordCadenceFollowUp(fd({ id: slot.id, mode: "call", outcome: "positive", received: "yes", notes: "Reviewing with consultant" })))).toContain("ok=");
    const [after] = await t.db.select().from(followUps).where(eq(followUps.id, slot.id));
    expect(after.outcome).toBe("positive");
    expect(after.outcomeVerified).toBe(true);
    expect(after.userId).toBe(ids.coordinator);
    expect(after.notes).toContain("received the quotation");
  });

  it("a follow-up logged by operations is independent and fills the slot that is due", async () => {
    const [slot5] = await t.db.select().from(followUps).where(and(eq(followUps.quotationId, qid), eq(followUps.dayOffset, 5)));
    await t.db.update(followUps).set({ date: addDays(todayIST(), -1) }).where(eq(followUps.id, slot5.id)); // pretend day 5 has come
    as("operations");
    expect(await redirectOf(logFollowUp(fd({ quotationId: qid, mode: "call", outcome: "neutral", notes: "Customer comparing offers" })))).toContain("ok=");
    const [after] = await t.db.select().from(followUps).where(eq(followUps.id, slot5.id));
    expect([after.outcome, after.independent, after.outcomeVerified, after.userId]).toEqual(["neutral", true, true, ids.operations]);
    // a salesperson's own call stays a normal (not independent) follow-up
    as("sales");
    expect(await redirectOf(logFollowUp(fd({ quotationId: qid, mode: "call", outcome: "positive", notes: "Sales call" })))).toContain("ok=");
    const [own] = await t.db.select().from(followUps).where(and(eq(followUps.quotationId, qid), eq(followUps.notes, "Sales call")));
    expect([own.independent, own.outcomeVerified, own.dayOffset]).toEqual([false, false, null]);
  });
});

describe("lost verification", () => {
  it("sales marks a quotation lost: pending; sales cannot verify; the coordinator can", async () => {
    const qid = await newDraft("sales", "v5B lost quote");
    as("sales");
    await redirectOf(markSent(fd({ id: qid })));
    expect(await redirectOf(markLost(fd({ id: qid, category: "price_cost", reason: "Customer went with a cheaper vendor" })))).toContain("ok=");
    const read = async () => (await t.db.select().from(quotations).where(eq(quotations.id, qid)))[0];
    expect((await read()).lostVerificationStatus).toBe("pending");

    expect(await redirectOf(verifyLost(fd({ entity: "quotation", id: qid, decision: "verified", note: "I checked it myself" })))).toContain("err=");
    expect((await read()).lostVerificationStatus).toBe("pending");

    as("coordinator");
    expect(await redirectOf(verifyLost(fd({ entity: "quotation", id: qid, decision: "verified", note: "Customer confirmed the other vendor" })))).toContain("ok=");
    const q = await read();
    expect([q.lostVerificationStatus, q.lostVerifiedBy, q.lostVerificationNote]).toEqual(["verified", ids.coordinator, "Customer confirmed the other vendor"]);
    expect(q.lostVerifiedAt).not.toBeNull();
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "quotation"), eq(auditLog.entityId, qid))).orderBy(desc(auditLog.id)).limit(1);
    expect(a.changes).toMatchObject({ lostVerificationStatus: ["pending", "verified"] });
  });

  it("a lost lead goes to pending and operations can flag it as an exception; reopening clears it", async () => {
    const [l] = await t.db.insert(leads).values({ number: "LBE/LD/TEST/B1", name: "Test enquiry", phone: "9000000001", source: "phone", ownerId: ids.sales, createdBy: ids.sales }).returning({ id: leads.id });
    as("sales");
    expect(await redirectOf(markLeadLost(fd({ id: l.id, category: "price_cost", reason: "No budget this year" })))).toContain("ok=");
    expect((await t.db.select().from(leads).where(eq(leads.id, l.id)))[0].lostVerificationStatus).toBe("pending");
    expect(await redirectOf(verifyLost(fd({ entity: "lead", id: l.id, decision: "verified", note: "trying" })))).toContain("err=");
    as("operations");
    expect(await redirectOf(verifyLost(fd({ entity: "lead", id: l.id, decision: "exception", note: "Customer says they are still waiting for a price" })))).toContain("ok=");
    expect((await t.db.select().from(leads).where(eq(leads.id, l.id)))[0].lostVerificationStatus).toBe("exception");
  });
});

describe("sales sees only its own records", () => {
  it("cannot open, act on or list another salesperson's quotation; coordinator can open it", async () => {
    const other = await newDraft("sales2", "v5B other salesperson");
    as("sales");
    await expect(QuotationDetailPage({ params: Promise.resolve({ id: String(other) }), searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
    expect(await redirectOf(markLost(fd({ id: other, category: "other", reason: "Not mine to lose" })))).toContain("belongs to another salesperson");
    expect((await t.db.select({ s: quotations.status }).from(quotations).where(eq(quotations.id, other)))[0].s).toBe("draft");
    expect(await redirectOf(logFollowUp(fd({ quotationId: other, mode: "call", outcome: "positive" })))).toContain("err=");
    const visible = await t.db.select({ id: quotations.id }).from(quotations).where(quoteScope(session));
    expect(visible.some((r) => r.id === other)).toBe(false);
    expect(visible.length).toBeGreaterThan(0);

    // the owner and the coordinator pass the gate (rendering JSX outside Next may fail later, but never with NOT_FOUND)
    const gate = (id: number) => QuotationDetailPage({ params: Promise.resolve({ id: String(id) }), searchParams: Promise.resolve({}) })
      .then(() => "ok", (e: Error) => e.message);
    as("sales2");
    expect(await gate(other)).not.toBe("NOT_FOUND");
    as("coordinator");
    expect(await gate(other)).not.toBe("NOT_FOUND");
    expect(quoteScope(session)).toBeUndefined();
  });

  it("lead lists and actions are limited to the owner", async () => {
    const [l] = await t.db.insert(leads).values({ number: "LBE/LD/TEST/B2", name: "Other enquiry", phone: "9000000002", source: "phone", ownerId: ids.sales2, createdBy: ids.sales2 }).returning({ id: leads.id });
    as("sales");
    const visible = await t.db.select({ id: leads.id }).from(leads).where(leadScope(session));
    expect(visible.some((r) => r.id === l.id)).toBe(false);
    expect(await redirectOf(markLeadLost(fd({ id: l.id, category: "price_cost", reason: "Not mine" })))).toContain("belongs to another salesperson");
  });
});

describe("audit diffs", () => {
  it("saving a quotation records the old and new values of what changed", async () => {
    const qid = await newDraft("sales", "v5B audit before");
    as("sales");
    const form = fd({
      id: qid, customerId, templateId: "", projectName: "v5B audit after", siteLocation: "Hosur", system: "", quoteDate: todayIST(), validUntil: "",
      markupPct: "40", discountPct: "0", gstPct: "18", terms: "", notes: "",
    });
    form.set("lines", JSON.stringify([{ description: "Hydrant valve (test)", uom: "Nos", qty: 3, supplyRate: 1000, erectionRate: 100, costRate: 0 }]));
    expect(await redirectOf(saveQuotation(form))).toMatch(new RegExp(`^/quotations/${qid}\\?ok=`));
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "quotation"), eq(auditLog.entityId, qid), eq(auditLog.action, "update")))
      .orderBy(desc(auditLog.id)).limit(1);
    expect(a.changes).toMatchObject({ projectName: ["v5B audit before", "v5B audit after"], subtotalSupply: [2000, 3000] });
    expect(a.changes).not.toHaveProperty("gstPct");
  });

  it("updating a lead records the field diff", async () => {
    const [l] = await t.db.insert(leads).values({ number: "LBE/LD/TEST/B3", name: "Diff enquiry", phone: "9000000003", city: "Hosur", source: "walk_in", ownerId: ids.sales, createdBy: ids.sales }).returning({ id: leads.id });
    as("sales");
    const to = await redirectOf(updateLead(fd({ id: l.id, name: "Diff enquiry", phone: "9000000003", city: "Krishnagiri", source: "walk_in", interest: "product", estValue: "0", ownerId: ids.sales! })));
    expect(to).toContain("ok=");
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "lead"), eq(auditLog.entityId, l.id))).orderBy(desc(auditLog.id)).limit(1);
    expect(a.changes).toMatchObject({ city: ["Hosur", "Krishnagiri"] });
    expect(a.changes).not.toHaveProperty("name");
  });
});

describe("discount & loss watch agent and control metrics", () => {
  it("flags repeated discount requests and losses waiting too long", async () => {
    const qid = await newDraft("sales", "v5B discount watch");
    await t.db.insert(quotationNegotiations).values([2, 3, 5].map((d) => ({ quotationId: qid, discountPct: d, status: "pending", requestedBy: ids.sales })));
    const [l] = await t.db.insert(leads).values({
      number: "LBE/LD/TEST/B4", name: "Old loss", phone: "9000000004", source: "phone", ownerId: ids.sales, status: "lost",
      lostVerificationStatus: "pending", closedAt: new Date(Date.now() - 10 * 86400e3),
    }).returning({ id: leads.id });
    const res = await controlAgent.run({ db: t.db, today: todayIST(), params: controlAgent.defaultParams, trigger: "manual", company: { name: "Test" } });
    const keys = res.alerts.map((a) => a.dedupeKey);
    expect(keys).toContain(`ctl:disc:${qid}`);
    expect(keys).toContain(`ctl:lost:lead:${l.id}`);
    expect(res.alerts.find((a) => a.dedupeKey === `ctl:lost:lead:${l.id}`)?.assignedRole).toBe("coordinator");
  });

  it("dashboard metrics count pending verification and hide margin without cost access", async () => {
    const noCost = await controlMetrics(t.db, { showCost: false });
    expect(noCost.lostVerification.pending).toBeGreaterThan(0);
    expect(noCost.quotedMargin).toBeNull();
    expect(noCost.pendingApprovals).toBeGreaterThanOrEqual(3);
    const owner = await controlMetrics(t.db, { showCost: true });
    expect(owner.bySalesperson.length).toBeGreaterThan(0);
  });
});
