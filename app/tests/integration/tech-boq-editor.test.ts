/**
 * v10 (client meeting, 26 Dec 2026) on the Technical BOQ editor:
 *  - category lines come in with an empty remark (no "Quantity to be measured");
 *  - saving returns a result instead of redirecting (a redirect scrolled to the top and reset the form), and a failed
 *    save changes nothing;
 *  - the engineer's Technical BOQ page and its print show no prices; the description gets the wide column.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { asc, eq, like } from "drizzle-orm";
import * as schema from "@/db/schema";
import { loadMasterBoq } from "@/db/seed-master-boq";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "crm.example.in" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/", useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams(),
}));

let quoteId = 0;
let tplId = 0;

/** Resolves async server components so renderToStaticMarkup can print them (same as print-pages.test.ts). */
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

beforeAll(async () => {
  t = await freshSeededDb();
  await loadMasterBoq(t.db);
  let [eng] = await t.db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.role, "engineer")).limit(1);
  if (!eng) [eng] = await t.db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).limit(1);
  session = { id: eng.id, role: "engineer", name: eng.name, email: "engineer@x" } as SessionUser;
  const [src] = await t.db.select().from(schema.quotations).orderBy(asc(schema.quotations.id)).limit(1);
  const { id: _id, ...rest } = src;
  void _id;
  const [q] = await t.db.insert(schema.quotations).values({ ...rest, number: "LBE/Q/TEST-BOQ", status: "draft", issuedAt: null, revision: 0 })
    .returning({ id: schema.quotations.id });
  quoteId = q.id;
  await t.db.insert(schema.quotationLines).values({
    quotationId: quoteId, sortOrder: 1, description: "Existing hydrant valve", qty: 2, uom: "Nos", costRate: 1000, supplyRate: 98765, erectionRate: 4321, remarks: null,
  });
  const [tpl] = await t.db.select({ id: schema.boqTemplates.id }).from(schema.boqTemplates).where(like(schema.boqTemplates.name, "Master BOQ:%")).orderBy(asc(schema.boqTemplates.id)).limit(1);
  tplId = tpl.id;
}, 180_000);
afterAll(async () => { await t?.close(); });

const lines = () => t.db.select().from(schema.quotationLines).where(eq(schema.quotationLines.quotationId, quoteId)).orderBy(asc(schema.quotationLines.sortOrder));

describe("Technical BOQ editor save", () => {
  it("adds a category with empty remarks and returns a result instead of redirecting", async () => {
    const { saveTechBoqLines } = await import("@/app/(app)/quotations/tech-boq-edit-actions");
    const [existing] = await lines();
    const f = new FormData();
    f.set("id", String(quoteId));
    f.set(`desc_${existing.id}`, existing.description); f.set(`qty_${existing.id}`, "3"); f.set(`uom_${existing.id}`, "Nos"); f.set(`rem_${existing.id}`, "Near lift");
    f.append("new_desc", ""); f.append("new_qty", ""); f.append("new_uom", ""); f.append("new_rem", "");
    f.append("template", String(tplId));
    const res = await saveTechBoqLines(null, f);
    expect(res.err).toBeUndefined();
    expect(res.ok).toMatch(/^BOQ saved/);
    expect(res.savedAt).toBeGreaterThan(0);
    const after = await lines();
    expect(after.length).toBeGreaterThan(1);
    expect(after[0]).toMatchObject({ description: "Existing hydrant valve", qty: 3, remarks: "Near lift", supplyRate: 98765 }); // rates kept
    const added = after.slice(1);
    expect(added.every((l) => !l.remarks || !l.remarks.includes("Quantity to be measured"))).toBe(true);
    expect(added.filter((l) => l.remarks == null).length).toBe(added.length);
  });

  it("a failed save returns the error, keeps the last successful save time and changes nothing", async () => {
    const { saveTechBoqLines } = await import("@/app/(app)/quotations/tech-boq-edit-actions");
    const before = await lines();
    const f = new FormData();
    f.set("id", String(quoteId));
    for (const l of before) { f.set(`desc_${l.id}`, l.description); f.set(`qty_${l.id}`, String(l.qty)); f.set(`uom_${l.id}`, l.uom); f.set(`rem_${l.id}`, l.remarks ?? ""); }
    f.append("new_desc", "Extra hose reel"); f.append("new_qty", ""); f.append("new_uom", ""); f.append("new_rem", "");
    const res = await saveTechBoqLines({ ok: "x", at: 1, savedAt: 42 }, f);
    expect(res.ok).toBeUndefined();
    expect(res.err).toMatch(/quantity above 0/);
    expect(res.savedAt).toBe(42);
    expect((await lines()).map((l) => l.id)).toEqual(before.map((l) => l.id));
  });
});

describe("New master list categories (31 Dec 2026)", () => {
  it("a ticked New category adds every active master item of it, numbered on and linked so Sales gets the prices", async () => {
    const { saveTechBoqLines } = await import("@/app/(app)/quotations/tech-boq-edit-actions");
    const base = { system: "hydrant_sprinkler", groupName: "Master list", uom: "Mtr", active: true, boqCategory: "hydrant" };
    await t.db.insert(schema.items).values([
      { ...base, code: "TST-NM-1", name: "150 NB – Test MS pipe", description: "Test MS pipe - 150 NB", boqSort: 1, customerPrice: 2200, erectionRate: 750 },
      { ...base, code: "TST-NM-2", name: "100 NB – Test MS pipe", description: "Test MS pipe - 100 NB", boqSort: 2, customerPrice: 1500 },
      { ...base, code: "TST-NM-3", name: "Archived test pipe", description: "Archived test pipe", boqSort: 3, active: false },
    ]);
    const before = await lines();
    const lastB = Math.max(0, ...before.map((l) => /^B\.(\d+)$/.exec(l.boqRef ?? "")?.[1]).filter(Boolean).map(Number));
    const f = new FormData();
    f.set("id", String(quoteId));
    for (const l of before) { f.set(`desc_${l.id}`, l.description); f.set(`qty_${l.id}`, String(l.qty)); f.set(`uom_${l.id}`, l.uom); f.set(`rem_${l.id}`, l.remarks ?? ""); }
    f.append("mastercat", "hydrant");
    f.append("mastercat", "not-a-category");
    const res = await saveTechBoqLines(null, f);
    expect(res.err).toBeUndefined();
    expect(res.ok).toMatch(/Hydrant system \(new\)/);
    const added = (await lines()).filter((l) => l.description.startsWith("Test MS pipe") || l.description === "Archived test pipe");
    expect(added.map((l) => l.description)).toEqual(["Test MS pipe - 150 NB", "Test MS pipe - 100 NB"]); // archived item left out
    expect(added.map((l) => l.boqRef)).toEqual([`B.${lastB + 1}`, `B.${lastB + 2}`]);
    expect(added.every((l) => l.section === "B - Hydrant system" && l.itemId != null && l.uom === "Mtr" && l.qty === 1 && l.remarks == null)).toBe(true);
    // master prices are filled for Sales after the save (never shown on the engineer's page)
    expect(added[0]).toMatchObject({ supplyRate: 2200, erectionRate: 750 });
    expect(added[1].supplyRate).toBe(1500);
  });
});

describe("engineer's Technical BOQ page", () => {
  it("shows the editor and print with no prices", async () => {
    const Page = (await import("@/app/(app)/tech-boq/[id]/page")).default as (p: Record<string, unknown>) => Promise<ReactElement>;
    const el = await Page({ params: Promise.resolve({ id: String(quoteId) }), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(await resolveTree(el) as ReactElement);
    expect(html).toContain("Build the BOQ");
    expect(html).toContain("Existing hydrant valve");
    expect(html).not.toContain("Quantity to be measured");
    // no rates, amounts or totals anywhere on the page
    expect(html).not.toContain("₹");
    expect(html).not.toMatch(/98,?765|4,?321/);
    expect(html).not.toMatch(/Supply rate|Erection rate|Grand total|Amount/i);
    // the category just added shows as added
    expect(html).toContain("Added");
    // old and new category lists side by side
    expect(html).toContain("New master list");
    expect(html).toContain("Old Master BOQ");
    expect(html).toContain('name="mastercat" value="hydrant"');
  });
});
