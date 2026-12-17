/**
 * v5 Round 2 slice D: customer verification link + QR, and landed cost from purchase bills.
 * Runs the real actions / loaders against an in-memory PGlite (same setup as v5-cost-visibility).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import React from "react";
import { asc, eq } from "drizzle-orm";
import { items, quotations, users, vendors } from "@/db/schema";
import { todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { freshSeededDb, type TestDb } from "./helpers";

// vitest compiles TSX with the classic runtime: the server components below need a global React
(globalThis as { React?: typeof React }).React = React;

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role, number>> = {};
const as = (role: Role) => { session = { id: ids[role]!, role, name: role, email: `${role}@lbe.demo` }; };

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "crm.example.test", "x-forwarded-proto": "https" }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const { ensureVerifyToken, getVerifyView } = await import("@/lib/verify-token");
const { reviseQuotation } = await import("@/app/(app)/quotations/actions");
const { createPurchase } = await import("@/app/(app)/purchases/actions");
const { loadCatalog } = await import("@/app/(app)/quotations/_lib/data");
const { recordLatestCost } = await import("@/lib/items");
const { VerifyQr } = await import("@/app/(app)/quotations/_components/verify-qr");
const { default: VerifyPage } = await import("@/app/verify/[token]/page");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };

let quoteId: number;

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  as("admin");
  const [q] = await t.db.select({ id: quotations.id }).from(quotations).orderBy(asc(quotations.id)).limit(1);
  quoteId = q.id;
  // a fresh, issued, unrevised quote valid for a month
  await t.db.update(quotations).set({ status: "sent", validUntil: "2099-12-31", number: "LBE/Q/TEST/0001", revision: 0, verifyToken: null })
    .where(eq(quotations.id, quoteId));
});
afterAll(async () => { await t?.close(); });

describe("verification token", () => {
  it("is created once and stays stable, also under concurrent prints", async () => {
    const [a, b, c] = await Promise.all([ensureVerifyToken(t.db, quoteId), ensureVerifyToken(t.db, quoteId), ensureVerifyToken(t.db, quoteId)]);
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(await ensureVerifyToken(t.db, quoteId)).toBe(a);
    const [row] = await t.db.select({ token: quotations.verifyToken }).from(quotations).where(eq(quotations.id, quoteId));
    expect(row.token).toBe(a);
    expect(await ensureVerifyToken(t.db, 99_999_999)).toBeNull();
  });

  it("the public view carries no cost, margin, lines or salesperson", async () => {
    const token = (await ensureVerifyToken(t.db, quoteId))!;
    const v = (await getVerifyView(t.db, token, todayIST()))!;
    expect(v).not.toBeNull();
    expect(Object.keys(v).sort()).toEqual(
      ["brand", "companyKey", "companyName", "contact", "customer", "grandTotal", "issueDate", "number", "revision", "status", "supersededBy", "validUntil"]);
    expect(Object.keys(v.contact).sort()).toEqual(["centralContact", "email", "phone", "website"]);
    const json = JSON.stringify(v).toLowerCase();
    for (const banned of ["cost", "margin", "markup", "supplyrate", "preparedby", "lines", "floor"]) expect(json).not.toContain(banned);
    expect(v.status).toBe("valid");
    expect(v.number).toBe("LBE/Q/TEST/0001");
    expect(v.brand).toBe("Chakraa Fire");
  });

  it("unknown and malformed tokens are simply not found", async () => {
    expect(await getVerifyView(t.db, "A".repeat(24), todayIST())).toBeNull();
    expect(await getVerifyView(t.db, "../../etc", todayIST())).toBeNull();
    const el = await VerifyPage({ params: Promise.resolve({ token: "B".repeat(24) }) });
    expect(JSON.stringify(el)).toContain("Quotation not found");
  });

  it("the print QR points at the public verify URL", async () => {
    const [q] = await t.db.select().from(quotations).where(eq(quotations.id, quoteId));
    const token = q.verifyToken!;
    const el = await VerifyQr({ quotation: q });
    const s = JSON.stringify(el);
    expect(s).toContain(`https://crm.example.test/verify/${token}`);
    expect(s).toContain("<svg");
    expect(await VerifyQr({ quotation: { ...q, status: "draft", issuedAt: null } })).toBeNull();
  });

  it("an older revision shows as superseded once a revision exists", async () => {
    const token = (await ensureVerifyToken(t.db, quoteId))!;
    const target = await redirectOf(reviseQuotation(fd({ id: quoteId })));
    expect(target).toMatch(/^\/quotations\/\d+\/edit\?ok=/);
    const newId = Number(/\/quotations\/(\d+)\//.exec(target)![1]);
    let v = (await getVerifyView(t.db, token, todayIST()))!;
    expect(v.status).toBe("superseded");
    expect(v.supersededBy).toBeNull(); // the new revision is still a draft
    await t.db.update(quotations).set({ status: "sent" }).where(eq(quotations.id, newId));
    v = (await getVerifyView(t.db, token, todayIST()))!;
    expect(v.supersededBy).toBe("LBE/Q/TEST/0001-R1");
    // the new revision gets its own token and is valid
    const newToken = (await ensureVerifyToken(t.db, newId))!;
    expect(newToken).not.toBe(token);
    expect((await getVerifyView(t.db, newToken, todayIST()))!.status).toBe("valid");
  });
});

describe("landed cost", () => {
  it("a posted bill with freight, handling and non-recoverable tax sets items.landed_cost by line value", async () => {
    const [v] = await t.db.select({ id: vendors.id }).from(vendors).orderBy(asc(vendors.id)).limit(1);
    const [i1, i2] = await t.db.select({ id: items.id }).from(items).where(eq(items.active, true)).orderBy(asc(items.id)).limit(2);
    const lines = [
      { itemId: i1.id, qty: 10, rate: 100, gstRate: 18 }, // value 1000
      { itemId: i2.id, qty: 5, rate: 600, gstRate: 18 }, // value 3000
    ];
    const target = await redirectOf(createPurchase(fd({
      vendorId: v.id, invoiceNo: "TEST-LANDED-1", invoiceDate: todayIST(), intent: "post", lines: JSON.stringify(lines),
      freightAmount: 120, handlingAmount: 50, nonRecoverableTaxAmount: 30,
    })));
    expect(target).toMatch(/^\/purchases\/\d+\?ok=/);
    const rows = await t.db.select({ id: items.id, landed: items.landedCost, rate: items.lastPurchaseRate }).from(items).where(eq(items.id, i1.id))
      .union(t.db.select({ id: items.id, landed: items.landedCost, rate: items.lastPurchaseRate }).from(items).where(eq(items.id, i2.id)));
    const by = new Map(rows.map((r) => [r.id, r]));
    // 200 of add-ons split 1:3 -> 50 and 150 -> +5.00 and +30.00 per unit
    expect(by.get(i1.id)).toMatchObject({ rate: 100, landed: 105 });
    expect(by.get(i2.id)).toMatchObject({ rate: 600, landed: 630 });

    // quotations price from the landed cost
    const cat = await loadCatalog(t.db, { withCost: true, markupPct: 40 });
    expect(cat.find((c) => c.id === i1.id)!.cost).toBe(105);
    expect(cat.find((c) => c.id === i1.id)!.supply).toBe(147);

    // a newer non-invoice price (vendor quote / typed list price) clears the stale landed cost
    expect(await recordLatestCost(t.db, i1.id, 110, todayIST(), null)).toBe(true);
    const [after] = await t.db.select({ landed: items.landedCost }).from(items).where(eq(items.id, i1.id));
    expect(after.landed).toBeNull();
    expect((await loadCatalog(t.db, { withCost: true, markupPct: 40 })).find((c) => c.id === i1.id)!.cost).toBe(110);
  });

  it("rejects negative add-ons", async () => {
    const [v] = await t.db.select({ id: vendors.id }).from(vendors).orderBy(asc(vendors.id)).limit(1);
    const [i1] = await t.db.select({ id: items.id }).from(items).orderBy(asc(items.id)).limit(1);
    const target = await redirectOf(createPurchase(fd({
      vendorId: v.id, invoiceNo: "TEST-LANDED-2", invoiceDate: todayIST(), intent: "draft",
      lines: JSON.stringify([{ itemId: i1.id, qty: 1, rate: 10, gstRate: 18 }]), freightAmount: -5,
    })));
    expect(target).toMatch(/err=/);
  });
});
