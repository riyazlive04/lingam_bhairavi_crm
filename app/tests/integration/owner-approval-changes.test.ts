/**
 * Owner approval flow (owner meeting 17 Dec 2026) through the real server actions:
 * request changes with a note → the team gets it on Home and as their own alert → they edit and send it back with a
 * reply (history keeps the totals before and after) → the owner approves → it can be sent. Also: the owner may approve
 * directly while changes are open, and refill quotations always need the owner's approval.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq, like } from "drizzle-orm";
import { alerts, auditLog, customers, items, quotations, settings, users } from "@/db/schema";
import { todayIST } from "@/lib/format";
import { myPriorities } from "@/lib/my-priorities";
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

const { saveQuotation, markSent, requestApproval, approveQuotation, requestQuoteChanges } = await import("@/app/(app)/quotations/actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };

let customerId = 0;
let itemId = 0;

async function save(project: string, supplyRate: number, opts: { id?: number; back?: string; system?: string } = {}) {
  const f = fd({
    id: opts.id ?? "", customerId, templateId: "", projectName: project, siteLocation: "", system: opts.system ?? "", quoteDate: "2026-12-17",
    validUntil: "", markupPct: "40", discountPct: 0, gstPct: "18", terms: "", notes: "", back: opts.back ?? "/quotations/new",
  });
  f.set("lines", JSON.stringify([{ itemId, description: "Hydrant valve", uom: "Nos", qty: 10, supplyRate, erectionRate: 0 }]));
  return redirectOf(saveQuotation(f));
}
const byProject = async (p: string) => (await t.db.select().from(quotations).where(eq(quotations.projectName, p)))[0];
const quote = async (id: number) => (await t.db.select().from(quotations).where(eq(quotations.id, id)))[0];
const openAlert = async (key: string) => (await t.db.select().from(alerts).where(and(eq(alerts.dedupeKey, key), eq(alerts.status, "open"))))[0];

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  const [p] = await t.db.select().from(settings).where(eq(settings.key, "pricing"));
  await t.db.update(settings).set({ value: { ...(p.value as Record<string, unknown>), approvalMode: "below_margin", minMarginPct: 15, noApprovalBelow: 0 } }).where(eq(settings.key, "pricing"));
  const [c] = await t.db.insert(customers).values({ name: "Owner Flow Industries", type: "customer" }).returning({ id: customers.id });
  customerId = c.id;
  const [it] = await t.db.insert(items).values({
    code: "OWN-FLOW-1", name: "Owner flow valve", system: "hydrant_sprinkler", groupName: "Owner flow", uom: "Nos", lastPurchaseRate: 1000, lastPurchaseDate: "2026-12-01",
  }).returning({ id: items.id });
  itemId = it.id;
});
afterAll(async () => { await t?.close(); });

describe("request changes, update, send back, approve", () => {
  it("runs the whole loop with notes, alerts, Home priority and history", async () => {
    as("sales");
    await save("Owner flow A", 1050); // 5% margin, under the 15% minimum
    const q = await byProject("Owner flow A");
    as("sales");
    expect(await redirectOf(requestApproval(fd({ id: q.id, note: "Customer is price sensitive" })))).toContain("ok=");
    const ownerAlert = await openAlert(`approve:quote:${q.id}`);
    expect(ownerAlert.assignedRole).toBe("admin");
    expect(ownerAlert.message).toContain("Estimate: cost");

    // the owner asks for changes: a note is required
    as("admin");
    expect(await redirectOf(requestQuoteChanges(fd({ id: q.id, note: "" })))).toContain("err=");
    expect(await redirectOf(requestQuoteChanges(fd({ id: q.id, note: "Raise the valve rate to at least 1,250" })))).toContain("Changes requested");
    let row = await quote(q.id);
    expect(row.approvalStatus).toBe("changes_requested");
    expect(row.approvalNote).toBe("Raise the valve rate to at least 1,250");
    expect(await openAlert(`approve:quote:${q.id}`)).toBeUndefined();

    // the requester gets an alert assigned to them, and it is at the top of their Home as the quotation itself
    const mine = await openAlert(`changes:quote:${q.id}:${ids.sales}`);
    expect(mine.assignedUserId).toBe(ids.sales);
    expect(mine.assignedRole).toBeNull();
    expect(mine.message).toContain("Raise the valve rate");
    const home = await myPriorities(t.db, { id: ids.sales!, role: "sales" }, todayIST(), 50);
    const item = home.items.find((i) => i.key === `qdec:${q.id}`)!;
    expect(item.kind).toBe("Changes requested");
    expect(item.severity).toBe("critical");
    expect(item.due).toBe(todayIST());
    expect(item.sub).toContain("Raise the valve rate");
    expect(home.items.some((i) => i.key === `alert:${mine.id}`)).toBe(false);

    // still locked for sending; editing keeps the request open until it is sent back
    as("sales");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toContain("asked for changes");
    expect(await save("Owner flow A", 1300, { id: q.id })).toContain("Send back for approval");
    expect((await quote(q.id)).approvalStatus).toBe("changes_requested");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toContain("asked for changes");

    // send back: a reply is required; the history keeps what changed
    expect(await redirectOf(requestApproval(fd({ id: q.id, note: "" })))).toContain("say what you changed");
    expect(await redirectOf(requestApproval(fd({ id: q.id, note: "Rate raised to 1,300" })))).toContain("Sent back to the owner");
    row = await quote(q.id);
    expect(row.approvalStatus).toBe("pending");
    expect(await openAlert(`changes:quote:${q.id}:${ids.sales}`)).toBeUndefined();
    const back = await openAlert(`approve:quote:${q.id}`);
    expect(back.title).toContain("sent back for approval");
    expect(back.message).toContain("Rate raised to 1,300");
    const [hist] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "quotation"), eq(auditLog.entityId, q.id)))
      .orderBy(desc(auditLog.id)).limit(1);
    const d = hist.details as Record<string, unknown>;
    expect(d.reason).toBe("sent back after changes");
    expect(d.changed).toMatch(/total .*12,390.* to .*15,340/);

    // the owner approves; the team hears about it and can send
    as("admin");
    expect(await redirectOf(approveQuotation(fd({ id: q.id, note: "" })))).toContain("Approved");
    expect((await quote(q.id)).approvalStatus).toBe("approved");
    const told = await t.db.select().from(alerts).where(and(eq(alerts.assignedUserId, ids.sales!), like(alerts.dedupeKey, `approve:quote:${q.id}:decided:%`)));
    expect(told.length).toBeGreaterThan(0);
    as("sales");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toContain("ok=");
  });

  it("the owner can still approve directly while changes are open (with the warning popup for a low margin)", async () => {
    as("sales");
    await save("Owner flow B", 1050);
    const q = await byProject("Owner flow B");
    as("sales");
    await redirectOf(requestApproval(fd({ id: q.id, note: "" })));
    as("admin");
    await redirectOf(requestQuoteChanges(fd({ id: q.id, note: "Check the rate" })));
    expect(await redirectOf(approveQuotation(fd({ id: q.id, note: "" })))).toContain("Please confirm before approving");
    expect(await redirectOf(approveQuotation(fd({ id: q.id, note: "Fine as it is", ownerOverride: "1" })))).toContain("Approved anyway");
    expect((await quote(q.id)).approvalStatus).toBe("approved");
    expect(await openAlert(`changes:quote:${q.id}:${ids.sales}`)).toBeUndefined();
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "quotation"), eq(auditLog.entityId, q.id))).orderBy(desc(auditLog.id)).limit(1);
    expect(((a.details as { override?: string[] }).override ?? []).some((w) => w.startsWith("Margin"))).toBe(true);
  });

  it("only the owner requests changes or approves", async () => {
    as("sales");
    await save("Owner flow C", 1050);
    const q = await byProject("Owner flow C");
    as("sales");
    await redirectOf(requestApproval(fd({ id: q.id, note: "" })));
    as("operations");
    await expect(requestQuoteChanges(fd({ id: q.id, note: "Change it" }))).rejects.toThrow(/Only the owner/);
  });
});

describe("refill quotations", () => {
  it("always need the owner's approval, even at a healthy price; they stay refill quotations when edited", async () => {
    as("sales");
    const to = await save("Refill job", 2000, { back: `/quotations/new?customerId=${customerId}&source=refill&assetIds=1` });
    expect(to).toContain("needs approval before it can be sent");
    const q = await byProject("Refill job");
    expect(q.system).toBe("extinguisher_refill");
    as("sales");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toMatch(/refill quotations always need the owner/i);
    await save("Refill job", 2100, { id: q.id, system: "" });
    expect((await quote(q.id)).system).toBe("extinguisher_refill");
    as("admin");
    expect(await redirectOf(approveQuotation(fd({ id: q.id, note: "" })))).toContain("Approved");
    as("sales");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toContain("ok=");
  });

  it("a refill quotation the owner makes can be approved by them directly", async () => {
    as("admin");
    await save("Refill by owner", 2000, { back: `/quotations/new?customerId=${customerId}&source=refill&assetIds=1` });
    const q = await byProject("Refill by owner");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toMatch(/refill quotations always need the owner/i);
    expect(await redirectOf(approveQuotation(fd({ id: q.id, note: "" })))).toContain("Approved");
    expect(await redirectOf(markSent(fd({ id: q.id })))).toContain("ok=");
  });
});
