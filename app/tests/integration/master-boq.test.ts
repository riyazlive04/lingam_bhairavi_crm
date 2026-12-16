/**
 * v6 Master BOQ: the client's nine categories load once, the survey systems point at them, and a second load adds nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, like } from "drizzle-orm";
import * as schema from "@/db/schema";
import { loadMasterBoq } from "@/db/seed-master-boq";
import { MASTER_BOQ_TEMPLATES } from "@/db/seed-data/master-boq";
import { parseSystemTemplates } from "@/lib/nbc";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
beforeAll(async () => { t = await freshSeededDb(); }, 120_000);
afterAll(async () => { await t?.close(); });

describe("Master BOQ", () => {
  it("has the nine categories with lines", () => {
    expect(MASTER_BOQ_TEMPLATES.map((x) => x.key)).toEqual(["mb-pump", "mb-hydrant", "mb-sprinkler", "mb-fas", "mb-pa", "mb-cctv", "mb-acs", "mb-ext", "mb-sign"]);
    for (const x of MASTER_BOQ_TEMPLATES) expect(x.lines.length).toBeGreaterThan(0);
    expect(MASTER_BOQ_TEMPLATES.flatMap((x) => x.lines).every((l) => l.description.length > 0 && !l.description.includes("—"))).toBe(true);
  });

  it("loads once and maps the survey systems to the categories", async () => {
    await loadMasterBoq(t.db);
    const again = await loadMasterBoq(t.db);
    expect(again.added).toBe(0);
    const tpls = await t.db.select().from(schema.boqTemplates).where(like(schema.boqTemplates.name, "Master BOQ:%"));
    expect(tpls).toHaveLength(9);
    const [s] = await t.db.select().from(schema.settings).where(eq(schema.settings.key, "nbc.systemTemplates"));
    const map = parseSystemTemplates(s.value);
    const id = (name: string) => tpls.find((x) => x.name === name)!.id;
    expect(map.wetRiser).toBe(id("Master BOQ: Hydrant system"));
    expect(map.sprinkler).toBe(id("Master BOQ: Sprinkler system"));
    expect(map.autoDetection).toBe(id("Master BOQ: Fire alarm system"));
    expect(map.extinguisher).toBe(id("Master BOQ: Fire extinguishers"));
    expect(map.pumps).toBe(id("Master BOQ: Pump house"));
    const lines = await t.db.select().from(schema.boqTemplateLines).where(eq(schema.boqTemplateLines.templateId, id("Master BOQ: Hydrant system")));
    expect(lines.length).toBe(MASTER_BOQ_TEMPLATES[1].lines.length);
  });
});

describe("BOQ ready hand-off", () => {
  it("alerts Sales and Operations once per quotation and closes on send", async () => {
    const { notifyBoqReady, closeBoqReady } = await import("@/app/(app)/tech-boq/_lib/boq-ready");
    const [q] = await t.db.select({ id: schema.quotations.id }).from(schema.quotations).limit(1);
    await notifyBoqReady(t.db, q.id, "Engineer");
    await notifyBoqReady(t.db, q.id, "Engineer");
    const open = await t.db.select().from(schema.alerts).where(like(schema.alerts.dedupeKey, `boq-ready:${q.id}:%`));
    expect(open.map((a) => a.assignedRole).sort()).toEqual(["operations", "sales"]);
    expect(open.every((a) => a.status === "open")).toBe(true);
    await closeBoqReady(t.db, q.id);
    const after = await t.db.select().from(schema.alerts).where(like(schema.alerts.dedupeKey, `boq-ready:${q.id}:%`));
    expect(after.every((a) => a.status === "done")).toBe(true);
  });
});
