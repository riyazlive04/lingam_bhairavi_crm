/** Linking Master BOQ template lines to the item master against a real database. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { MASTER_BOQ_TEMPLATES } from "@/db/seed-data/master-boq";
import { auditLog, boqTemplateLines, boqTemplates, items, users } from "@/db/schema";
import { applyLinkChoices, unlinkedWithSuggestions } from "@/lib/boq-link";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let adminId: number;
let templateId: number;
beforeAll(async () => {
  t = await freshSeededDb();
  adminId = (await t.db.select({ id: users.id, role: users.role }).from(users)).find((u) => u.role === "admin")!.id;
  // a template built from the first Master BOQ sheet, all lines free text as in the client's file
  const src = MASTER_BOQ_TEMPLATES[0];
  const [tpl] = await t.db.insert(boqTemplates).values({ name: "Test " + src.name, system: src.system }).returning({ id: boqTemplates.id });
  templateId = tpl.id;
  await t.db.insert(boqTemplateLines).values(src.lines.map((l) => ({ templateId, sortOrder: l.sortOrder, boqRef: l.boqRef, section: l.section, description: l.description, uom: l.uom, defaultQty: 0 })));
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("linking BOQ template lines to items", () => {
  it("suggests items for the Master BOQ's free text lines", async () => {
    const lines = await unlinkedWithSuggestions(t.db, templateId);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((l) => l.suggestions.length > 0)).toBe(true);
    for (const l of lines) if (l.pick != null) expect(l.suggestions[0].item.id).toBe(l.pick);
  });

  it("links by choice and by code, makes new items, leaves the rest, and audits", async () => {
    const lines = await unlinkedWithSuggestions(t.db, templateId);
    const [a, b, c, d] = lines;
    const [someItem] = await t.db.select({ id: items.id, code: items.code }).from(items).where(eq(items.active, true)).limit(2);
    const auditsBefore = (await t.db.select().from(auditLog)).length;
    const r = await applyLinkChoices(t.db, adminId, templateId, [
      { lineId: a.id, choice: String(someItem.id) },
      { lineId: b.id, choice: "", code: someItem.code.toLowerCase() },
      { lineId: c.id, choice: "new" },
      { lineId: d.id, choice: "" },
      { lineId: 999999, choice: String(someItem.id) },
    ], { createItems: true });
    expect(r).toEqual({ linked: 3, created: 1, left: 1, errors: [] });
    const after = await t.db.select().from(boqTemplateLines).where(eq(boqTemplateLines.templateId, templateId));
    const byId = new Map(after.map((l) => [l.id, l]));
    expect(byId.get(a.id)!.itemId).toBe(someItem.id);
    expect(byId.get(b.id)!.itemId).toBe(someItem.id);
    expect(byId.get(d.id)!.itemId).toBeNull();
    const [made] = await t.db.select().from(items).where(eq(items.id, byId.get(c.id)!.itemId!));
    expect(made.code).toMatch(/^ITM-\d{5}$/);
    expect(made.uom).toBe(c.uom);
    expect((await t.db.select().from(auditLog)).length).toBe(auditsBefore + 2);
  });

  it("reports unknown codes and refuses new items without permission", async () => {
    const lines = await unlinkedWithSuggestions(t.db, templateId);
    const [a, b] = lines;
    const r = await applyLinkChoices(t.db, adminId, templateId, [
      { lineId: a.id, choice: "", code: "NO-SUCH-CODE" },
      { lineId: b.id, choice: "new" },
    ], { createItems: false });
    expect(r.linked).toBe(0);
    expect(r.left).toBe(2);
    expect(r.errors).toHaveLength(2);
    const still = await t.db.select().from(boqTemplateLines).where(and(eq(boqTemplateLines.templateId, templateId), isNull(boqTemplateLines.itemId)));
    expect(still.map((l) => l.id)).toEqual(expect.arrayContaining([a.id, b.id]));
  });
});
