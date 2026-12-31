/**
 * v5 price controls through the real server actions (Quotation Reference Pack acceptance points):
 * floors need the owner's approval, the owner may approve any discount (after confirming warnings), discount authority
 * tiers, issued quotes are locked, no delete by sales,
 * PO number and credit limit on won, and the owner-only settings.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { desc, eq } from "drizzle-orm";
import { auditLog, customers, items, priceCategories, quotationLines, quotationNegotiations, quotations, settings, users } from "@/db/schema";
import { parsePricingSettings } from "@/lib/pricing";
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

const { saveQuotation, markSent, markWon, deleteDraft, reviseQuotation, emailQuotation, approveQuotation } = await import("@/app/(app)/quotations/actions");
const {
  requestDiscount, approveDiscount, rejectDiscount, withdrawDiscount, saveDiscountPolicy, savePriceCategory, setItemPriceCategory, setProjectFloorInputs,
} = await import("@/app/(app)/quotations/pricing-actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };

// pack sample: [cost, quoted supply, floor %] (qty 1 each)
const SAMPLE: [number, number, number][] = [
  [100000, 115000, 8], [30000, 39000, 18], [20000, 25000, 15], [15000, 19500, 18], [10000, 12500, 15],
  [100000, 118000, 10], [30000, 39000, 20], [40000, 58000, 30], [10000, 15000, 30],
];
let itemIds: number[] = [];
let customerId = 0;

async function newQuote(opts: { project: string; rates?: number[]; discountPct?: number; id?: number } ) {
  const lines = SAMPLE.map(([, quote], i) => ({
    itemId: itemIds[i], description: `Package ${i + 1}`, uom: "Lot", qty: 1, supplyRate: opts.rates?.[i] ?? quote, erectionRate: 0,
  }));
  const f = fd({
    id: opts.id ?? "", customerId, templateId: "", projectName: opts.project, siteLocation: "", system: "", quoteDate: "2026-12-11",
    validUntil: "", markupPct: "40", discountPct: opts.discountPct ?? 0, gstPct: "18", terms: "", notes: "",
  });
  f.set("lines", JSON.stringify(lines));
  return redirectOf(saveQuotation(f));
}
const quoteByProject = async (p: string) => (await t.db.select().from(quotations).where(eq(quotations.projectName, p)))[0];
const quote = async (id: number) => (await t.db.select().from(quotations).where(eq(quotations.id, id)))[0];
const negs = (id: number) => t.db.select().from(quotationNegotiations).where(eq(quotationNegotiations.quotationId, id));
const request = (id: number, discountPct: number, extra: Record<string, string> = {}) => redirectOf(requestDiscount(fd({
  id, discountPct, customerRequest: "Asked for a better price", reason: "Confirmed order this week", paymentTerms: "50% advance with PO", ...extra,
})));
const confirmed = { ownerOverride: "1" };

let mainId = 0;

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  // rule 11 approval off, so these tests only exercise the v5 price controls
  const [p] = await t.db.select().from(settings).where(eq(settings.key, "pricing"));
  await t.db.update(settings).set({ value: { ...(p.value as Record<string, unknown>), approvalMode: "off" } }).where(eq(settings.key, "pricing"));
  const [c] = await t.db.insert(customers).values({ name: "V5 Test Industries", type: "customer" }).returning({ id: customers.id });
  customerId = c.id;
  const made = await t.db.insert(items).values(SAMPLE.map(([cost, , floor], i) => ({
    code: `V5PC-${i + 1}`, name: `V5 package ${i + 1}`, system: "hydrant_sprinkler", groupName: "V5 test", uom: "Lot",
    lastPurchaseRate: cost, lastPurchaseDate: "2026-12-01", floorMarkupPct: floor,
  }))).returning({ id: items.id });
  itemIds = made.map((m) => m.id);
  as("sales"); // sales owns its quotations (record scope)
  const to = await newQuote({ project: "V5 sample hydrant" });
  expect(to).toMatch(/^\/quotations\/\d+\?ok=/);
  mainId = (await quoteByProject("V5 sample hydrant")).id;
  as("admin");
  expect(await redirectOf(setProjectFloorInputs(fd({ id: mainId, fixedOverheadAmount: 20000, targetMarginPct: "" })))).toContain("ok=");
});
afterAll(async () => { await t?.close(); });

describe("floors", () => {
  it("stores line floor = cost x (1 + floor%) on save", async () => {
    const ls = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, mainId));
    expect(ls.reduce((s, l) => s + (l.lineFloor ?? 0), 0)).toBe(406600);
    expect(ls.find((l) => l.itemId === itemIds[0])?.lineFloor).toBe(108000);
    expect((await quote(mainId)).fixedOverheadAmount).toBe(20000);
  });

  it("a quote with a line below its floor needs the owner's approval before anyone can send it", async () => {
    const rates = SAMPLE.map(([, q]) => q);
    rates[0] = 105000; // under the 108,000 floor, while the project total still clears its floor
    as("sales");
    await newQuote({ project: "V5 below floor", rates });
    const q = await quoteByProject("V5 below floor");
    for (const role of ["sales", "admin"] as Role[]) {
      as(role);
      const to = await redirectOf(markSent(fd({ id: q.id })));
      expect(to).toContain("err=");
      expect(to).toContain("owner's approval");
      expect(to).toContain("1 line is below the minimum allowed price");
      expect(to).not.toMatch(/108,?000/);
    }
    const after = await quote(q.id);
    expect(after.status).toBe("draft");
    expect(after.issuedAt).toBeNull();
    as("admin");
    expect(await redirectOf(emailQuotation(fd({ id: q.id, to: "buyer@example.com" })))).toContain("below the minimum allowed price");
    // the owner approves it as it is: first the warnings, then "Approve anyway", saved in the history
    expect(await redirectOf(approveQuotation(fd({ id: q.id, note: "" })))).toContain("Please confirm before approving");
    expect((await quote(q.id)).approvalStatus).toBe("not_required");
    expect(await redirectOf(approveQuotation(fd({ id: q.id, note: "Strategic customer", ...confirmed })))).toContain("Approved anyway");
    const [a] = await t.db.select().from(auditLog).where(eq(auditLog.entityId, q.id)).orderBy(desc(auditLog.id)).limit(1);
    expect((a.details as { override?: string[] }).override).toContain("1 line below the minimum price for the item");
    as("sales");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toContain("ok=");
  });

  it("an item floor set by the owner is used; purchase cannot change it", async () => {
    const [cat] = await t.db.select().from(priceCategories).limit(1);
    as("purchase");
    expect(await redirectOf(setItemPriceCategory(fd({ itemId: itemIds[0], categoryId: cat.id, floorMarkupPct: "" })))).toContain("Only the owner");
    as("admin");
    expect(await redirectOf(setItemPriceCategory(fd({ itemId: itemIds[0], categoryId: cat.id, floorMarkupPct: 8 })))).toContain("ok=");
    const [it] = await t.db.select().from(items).where(eq(items.id, itemIds[0]));
    expect([it.categoryId, it.floorMarkupPct]).toEqual([cat.id, 8]);
    const [a] = await t.db.select().from(auditLog).where(eq(auditLog.entityType, "item")).orderBy(auditLog.id);
    expect(a.changes).toMatchObject({ categoryId: [null, cat.id] });
  });
});

describe("discount authority", () => {
  it("7% is never blocked: it goes to the owner, who approves it after confirming the warnings", async () => {
    as("sales");
    await newQuote({ project: "V5 owner decides" });
    const q = await quoteByProject("V5 owner decides");
    as("sales");
    expect(await request(q.id, 7)).toContain("owner approval");
    const n = (await negs(q.id)).find((x) => x.status === "pending")!;
    expect(n.approverTier).toBe("owner");
    as("operations");
    expect(await redirectOf(approveDiscount(fd({ id: q.id, negotiationId: n.id, note: "" })))).toContain("Only the owner");
    as("admin");
    const ask = await redirectOf(approveDiscount(fd({ id: q.id, negotiationId: n.id, note: "" })));
    expect(ask).toContain("Please confirm before approving");
    expect(ask).toContain("Discount 7% is above the usual 6% limit");
    const ok = await redirectOf(approveDiscount(fd({ id: q.id, negotiationId: n.id, note: "Big order", ...confirmed })));
    expect(ok).toContain("approved and applied");
    expect(ok).toContain("The quotation is approved too");
    const after = await quote(q.id);
    expect([after.discountPct, after.approvalStatus]).toEqual([7, "approved"]);
    as("sales");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toContain("ok=");
  });

  it("4% under the project floor goes to the owner; sales never sees the maximum; the owner can give it", async () => {
    as("sales");
    const sales = await request(mainId, 4);
    expect(sales).toContain("owner approval");
    expect(sales).toContain("under the minimum");
    expect(sales).not.toContain("3.37");
    const pending = (await negs(mainId)).find((x) => x.status === "pending")!;
    expect(await redirectOf(withdrawDiscount(fd({ id: mainId, negotiationId: pending.id })))).toContain("withdrawn");
    await t.db.delete(quotationNegotiations).where(eq(quotationNegotiations.quotationId, mainId));
    as("sales");
    await newQuote({ project: "V5 owner gives" });
    const q = await quoteByProject("V5 owner gives");
    as("admin");
    expect(await redirectOf(setProjectFloorInputs(fd({ id: q.id, fixedOverheadAmount: 20000, targetMarginPct: "" })))).toContain("ok=");
    const ask = await request(q.id, 4);
    expect(ask).toContain("Please confirm before approving");
    expect(ask).toContain("The total is below the project's minimum price");
    expect(await negs(q.id)).toHaveLength(0);
    expect(await request(q.id, 4, confirmed)).toContain("4% discount applied and the quotation approved");
    expect((await quote(q.id)).approvalStatus).toBe("approved");
  });

  it("sales at 3% needs operations approval; sales cannot approve it, operations can", async () => {
    as("sales");
    expect(await request(mainId, 3)).toContain("operations approval");
    const [n] = await negs(mainId);
    expect([n.status, n.approverTier, n.proposedPrice]).toEqual(["pending", "operations", 427770]);
    expect(n.paymentTerms).toBe("50% advance with PO");
    expect((await quote(mainId)).discountPct).toBe(0);
    expect(await redirectOf(approveDiscount(fd({ id: mainId, negotiationId: n.id, note: "" })))).toContain("Only operations or the owner");
    as("sales");
    expect(await request(mainId, 2)).toContain("already waiting");
    as("operations");
    expect(await redirectOf(approveDiscount(fd({ id: mainId, negotiationId: n.id, note: "Volume confirmed" })))).toContain("approved and applied");
    const q = await quote(mainId);
    expect(q.discountPct).toBe(3);
    expect(q.grandTotal).toBe(504768.6); // 427,770 + 18% GST
  });

  it("sales up to 2% is automatic; with the kill-switch off it needs operations", async () => {
    as("sales");
    await newQuote({ project: "V5 small discount" });
    const q = await quoteByProject("V5 small discount");
    as("sales");
    expect(await request(q.id, 2)).toContain("2% discount applied");
    expect((await negs(q.id))[0].status).toBe("auto");
    as("admin");
    expect(await redirectOf(saveDiscountPolicy(fd({ sales: 2, operations: 4, owner: 6, targetMarginPct: 12, defaultFixedOverhead: 0 })))).toContain("no longer give any discount");
    const [p] = await t.db.select().from(settings).where(eq(settings.key, "pricing"));
    expect(parsePricingSettings(p.value).salesDiscountEnabled).toBe(false);
    as("sales");
    expect(await request(q.id, 1)).toContain("operations approval");
    as("operations");
    const pending = (await negs(q.id)).find((n) => n.status === "pending")!;
    expect(await redirectOf(rejectDiscount(fd({ id: q.id, negotiationId: pending.id, note: "Not now" })))).toContain("rejected");
    as("admin");
    await redirectOf(saveDiscountPolicy(fd({ sales: 2, operations: 4, owner: 6, salesDiscountEnabled: "on", targetMarginPct: 12, defaultFixedOverhead: 0 })));
  });

  it("a discount typed in the editor above the user's limit is refused; an unapproved discount cannot be sent", async () => {
    as("sales");
    expect(await newQuote({ project: "V5 editor discount", discountPct: 3 })).toContain("needs operations approval");
    expect(await quoteByProject("V5 editor discount")).toBeUndefined();
    // a discount slipped in directly (not through the actions) still cannot go out
    as("admin");
    await newQuote({ project: "V5 sneaky" });
    const q = await quoteByProject("V5 sneaky");
    await t.db.update(quotations).set({ discountPct: 3 }).where(eq(quotations.id, q.id));
    expect(await redirectOf(markSent(fd({ id: q.id })))).toContain("has not been approved");
  });

  it("only the owner edits the discount policy and categories", async () => {
    as("operations");
    expect(await redirectOf(saveDiscountPolicy(fd({ sales: 5, operations: 5, owner: 10, targetMarginPct: 5, defaultFixedOverhead: 0 })))).toContain("Only the owner");
    as("admin");
    expect(await redirectOf(savePriceCategory(fd({ categoryId: "", name: "V5 test category", markupPct: 20, floorMarkupPct: 25, sortOrder: 99, active: "on" }))))
      .toContain("floor markup cannot be higher");
    expect(await redirectOf(savePriceCategory(fd({ categoryId: "", name: "V5 test category", markupPct: 20, floorMarkupPct: 10, sortOrder: 99, active: "on" })))).toContain("ok=");
  });
});

describe("issue, lock and revise", () => {
  it("the approved quote can be sent; it is then locked against editing", async () => {
    as("sales");
    const to = await redirectOf(markSent(fd({ id: mainId })));
    expect(to).toContain("ok=");
    const q = await quote(mainId);
    expect(q.status).toBe("sent");
    expect(q.issuedAt).not.toBeNull();
    expect(await newQuote({ project: "V5 sample hydrant", id: mainId, discountPct: 3 })).toContain("locked");
  });

  it("an approval on an issued quote waits for Revise, which carries it to the new revision", async () => {
    as("admin");
    expect(await request(mainId, 3.3, confirmed)).toContain("Use Revise");
    expect((await quote(mainId)).discountPct).toBe(3);
    const to = await redirectOf(reviseQuotation(fd({ id: mainId })));
    const newId = Number(/\/quotations\/(\d+)\/edit/.exec(to)![1]);
    const [old, rev] = [await quote(mainId), await quote(newId)];
    expect(old.status).toBe("expired");
    expect(rev.revision).toBe(old.revision + 1);
    expect(rev.status).toBe("draft");
    expect(rev.issuedAt).toBeNull();
    expect(rev.discountPct).toBe(3.3);
    expect((await negs(newId)).length).toBeGreaterThan(0);
    const ls = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, newId));
    expect(ls.every((l) => l.lineFloor != null)).toBe(true);
    expect(await redirectOf(markSent(fd({ id: newId })))).toContain("ok=");
  });
});

describe("delete, PO and credit", () => {
  it("sales cannot delete a draft; the owner can", async () => {
    as("sales");
    await newQuote({ project: "V5 to delete" });
    const q = await quoteByProject("V5 to delete");
    for (const role of ["sales", "operations"] as Role[]) {
      as(role);
      expect(await redirectOf(deleteDraft(fd({ id: q.id })))).toContain("Only the owner can delete");
    }
    expect(await quote(q.id)).toBeDefined();
    as("admin");
    expect(await redirectOf(deleteDraft(fd({ id: q.id })))).toContain("deleted");
    expect(await quote(q.id)).toBeUndefined();
  });

  it("mark won needs a PO number and respects the credit limit", async () => {
    as("sales");
    await newQuote({ project: "V5 win" });
    const q = await quoteByProject("V5 win");
    await t.db.update(customers).set({ creditLimit: 1000 }).where(eq(customers.id, customerId));
    const won = (extra: Record<string, string> = {}) => redirectOf(markWon(fd({ id: q.id, customerPoNumber: "", customerPoDate: "2026-04-01", ...extra })));
    as("sales");
    expect(await won()).toContain("PO number");
    expect(await won({ customerPoNumber: "PO-77" })).toContain("credit limit. Only the owner");
    as("admin");
    expect(await won({ customerPoNumber: "PO-77" })).toContain("Confirm over credit limit");
    expect(await won({ customerPoNumber: "PO-77", creditOverride: "on" })).toContain("Won!");
    expect((await quote(q.id)).status).toBe("won");
    await t.db.update(customers).set({ creditLimit: 0 }).where(eq(customers.id, customerId));
  });
});
