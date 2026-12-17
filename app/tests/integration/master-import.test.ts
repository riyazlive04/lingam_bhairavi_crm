/** Masters import against a real database: adds and updates, keeps blanks, writes price history and audit rows, never deletes. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { auditLog, boqTemplateLines, boqTemplates, customers, items, priceHistory, users } from "@/db/schema";
import { parseMasterGrid, planMasterImport, type MasterKind, type ParsedSheet } from "@/lib/master-import";
import { applyMasterPlan, loadExisting } from "@/lib/master-import-apply";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
let adminId: number;
beforeAll(async () => {
  t = await freshSeededDb();
  adminId = (await t.db.select({ id: users.id, role: users.role }).from(users)).find((u) => u.role === "admin")!.id;
}, 120_000);
afterAll(async () => { await t?.close(); });

async function run(kind: MasterKind, grid: (string | number | null)[][], addOnly = false) {
  const s = parseMasterGrid(kind, grid) as ParsedSheet;
  const plan = planMasterImport(kind, s, await loadExisting(t.db, kind), { addOnly });
  return { plan, result: await applyMasterPlan(t.db, adminId, plan, "test.xlsx") };
}

describe("masters import", () => {
  it("adds and updates customers without clearing blank cells", async () => {
    const [c] = await t.db.select().from(customers).limit(1);
    const before = await scalar(t.client, "select count(*) from customers");
    const { result } = await run("customers", [["Customer name", "City", "Phone"], [c.name, "Krishnagiri", null], ["Imported Co", "Hosur", "9000000001"]]);
    expect(result).toMatchObject({ created: 1, updated: 1 });
    const [after] = await t.db.select().from(customers).where(eq(customers.id, c.id));
    expect(after.city).toBe("Krishnagiri");
    expect(after.phone).toBe(c.phone);
    expect(await scalar(t.client, "select count(*) from customers")).toBe(before + 1);
    expect(await scalar(t.client, "select count(*) from audit_log where details->>'bulkImport' = 'customers'")).toBe(2);
  });

  it("creates items with automatic codes and records list prices", async () => {
    const { result } = await run("items", [["Item name", "Size", "System", "List price"], ["Imported pipe", "999 NB", "hydrant", 1234], ["Imported bolt", null, null, null]]);
    expect(result.created).toBe(2);
    const made = await t.db.select().from(items).where(eq(items.name, "Imported pipe"));
    expect(made[0].code).toMatch(/^ITM-\d{5}$/);
    expect(made[0].system).toBe("hydrant_sprinkler");
    const ph = await t.db.select().from(priceHistory).where(eq(priceHistory.itemId, made[0].id));
    expect(ph.map((p) => p.rate)).toEqual([1234]);
    const bolt = (await t.db.select().from(items).where(eq(items.name, "Imported bolt")))[0];
    expect(bolt).toMatchObject({ system: "general", groupName: "General", uom: "Nos" });
    // importing the same file again changes nothing
    const again = await run("items", [["Item name", "Size", "System", "List price"], ["Imported pipe", "999 NB", "hydrant", 1234]]);
    expect(again.plan.counts).toMatchObject({ same: 1, new: 0, update: 0 });
  });

  it("builds a new BOQ template linked to items, and appends to an existing one", async () => {
    const [it0] = await t.db.select().from(items).where(eq(items.name, "Imported pipe"));
    const [old] = await t.db.select().from(boqTemplates).limit(1);
    const oldLines = await scalar(t.client, "select count(*) from boq_template_lines where template_id = $1", [old.id]);
    const { result } = await run("boq", [
      ["Template name", "System", "Description", "Item code", "Default qty"],
      ["Imported template", "fire alarm", "Panel 4 loop", null, 1],
      ["Imported template", null, "Pipe run", it0.code, 10],
      [old.name, null, "Extra line from import", null, 2],
    ]);
    expect(result).toMatchObject({ created: 3, templatesCreated: 1 });
    const [tpl] = await t.db.select().from(boqTemplates).where(eq(boqTemplates.name, "Imported template"));
    expect(tpl.system).toBe("fire_alarm");
    const lines = await t.db.select().from(boqTemplateLines).where(eq(boqTemplateLines.templateId, tpl.id));
    expect(lines.find((l) => l.description === "Pipe run")?.itemId).toBe(it0.id);
    expect(await scalar(t.client, "select count(*) from boq_template_lines where template_id = $1", [old.id])).toBe(oldLines + 1);
    expect((await t.db.select().from(auditLog).where(eq(auditLog.entityType, "boq_template"))).length).toBeGreaterThan(0);
  });
});
