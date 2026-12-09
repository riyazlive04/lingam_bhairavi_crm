/** TNFRS rows: loaded turned off, idempotent, owner approval turns on only the matchable rows. Maintainer: Sirah Digital. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { MIGRATIONS } from "@/db/migrations.generated";
import { seedNbcRules } from "@/db/seed-v3/nbc";
import { TNFRS_ROW_DATA } from "@/db/seed-data/tnfrs";
import {
  TNFRS_EDITION, TNFRS_MATCHABLE_KEYS, TNFRS_NEEDS_FACT_KEYS, activateTnfrsRows, isDemoStateRule, seedTnfrsRules, tnfrsKeyOf, tnfrsSourceRef,
} from "@/db/seed-tnfrs";
import { parseRequirements, recommend, type NbcRuleLike } from "@/lib/nbc";
import type { DB } from "@/db";

let client: PGlite;
let db: DB;
beforeAll(async () => {
  client = new PGlite("memory://");
  await client.waitReady;
  for (const m of MIGRATIONS) for (const s of m.sql.split("--> statement-breakpoint")) if (s.trim()) await client.exec(s);
  db = drizzle(client, { schema }) as unknown as DB;
  await seedNbcRules(db);
});
afterAll(async () => { await client.close(); });

const tnRows = () => db.select().from(schema.nbcRules).where(eq(schema.nbcRules.edition, TNFRS_EDITION));

describe("TNFRS row data", () => {
  it("has 61 rows: 40 matchable today, 21 needing a fact the survey lacks", () => {
    expect(TNFRS_ROW_DATA).toHaveLength(61);
    expect(TNFRS_MATCHABLE_KEYS).toHaveLength(40);
    expect(TNFRS_NEEDS_FACT_KEYS).toHaveLength(21);
    expect(new Set(TNFRS_ROW_DATA.map((r) => r.key)).size).toBe(61);
  });
  it("fits the rule table columns and reads back unchanged", () => {
    for (const r of TNFRS_ROW_DATA) {
      expect(r.occupancy.length).toBeLessThanOrEqual(160);
      expect(r.condition.length).toBeLessThanOrEqual(200);
      expect(tnfrsSourceRef(r).length).toBeLessThanOrEqual(120);
      expect(tnfrsKeyOf(tnfrsSourceRef(r))).toBe(r.key);
      expect(parseRequirements(r.requirements)).toEqual(r.requirements);
    }
  });
  it("marks rows that need a fact in the source reference", () => {
    const b1 = TNFRS_ROW_DATA.find((r) => r.key === "B1")!;
    const a1 = TNFRS_ROW_DATA.find((r) => r.key === "A1")!;
    expect(tnfrsSourceRef(b1)).toBe("TNFRS Requirements of Fire Safety Installations, p. 21, row B1 (needs a fact the survey lacks)");
    expect(tnfrsSourceRef(a1)).toBe("TNFRS Requirements of Fire Safety Installations, p. 3, row A1");
  });
});

describe("seedTnfrsRules", () => {
  it("loads all 61 rows for Tamil Nadu, turned off, and leaves NBC rows alone", async () => {
    const before = await db.select().from(schema.nbcRules);
    expect(await seedTnfrsRules(db)).toEqual({ inserted: 61 });
    const rows = await tnRows();
    expect(rows).toHaveLength(61);
    expect(rows.every((r) => r.state === "Tamil Nadu" && !r.active)).toBe(true);
    const after = await db.select().from(schema.nbcRules).where(eq(schema.nbcRules.edition, "NBC 2016"));
    expect(after).toEqual(before);
  });
  it("is idempotent", async () => {
    expect(await seedTnfrsRules(db)).toEqual({ inserted: 0 });
    expect(await tnRows()).toHaveLength(61);
  });
  it("changes no survey result while the rows are off", async () => {
    const rules = (await db.select().from(schema.nbcRules)) as NbcRuleLike[];
    const rec = recommend({ groupCode: "A", subdivision: "A-4", heightM: 22, state: "Tamil Nadu" }, rules);
    expect(rec.state?.rec.rule ?? null).toBeNull();
  });
});

describe("activateTnfrsRows", () => {
  it("turns on the 40 matchable rows and turns off a demo Tamil Nadu row without deleting it", async () => {
    const nbcA5 = (await db.select().from(schema.nbcRules).where(eq(schema.nbcRules.edition, "NBC 2016")))[0];
    const [demo] = await db.insert(schema.nbcRules).values({
      ...nbcA5, id: undefined, edition: "TN Fire Act", state: "Tamil Nadu", sourceRef: "DEMO row, not the TN Fire Act", active: true,
    }).returning();
    const { activated, demoOff } = await activateTnfrsRows(db);
    expect(activated).toHaveLength(40);
    expect(demoOff).toEqual([demo.id]);
    const rows = await tnRows();
    const on = rows.filter((r) => r.active).map((r) => tnfrsKeyOf(r.sourceRef)).sort();
    expect(on).toEqual([...TNFRS_MATCHABLE_KEYS].sort());
    const [d] = await db.select().from(schema.nbcRules).where(eq(schema.nbcRules.id, demo.id));
    expect(d.active).toBe(false);
  });
  it("is safe to run again", async () => {
    expect(await activateTnfrsRows(db)).toEqual({ activated: [], demoOff: [] });
  });
  it("then a Tamil Nadu apartment of 22 m gets the TNFRS A-3/A-4 15–35 m row next to NBC", async () => {
    const rules = (await db.select().from(schema.nbcRules)) as NbcRuleLike[];
    const rec = recommend({ groupCode: "A", subdivision: "A-4", heightM: 22, state: "Tamil Nadu" }, rules);
    expect(rec.state?.label).toBe("TNFRS");
    expect(tnfrsKeyOf(rec.state?.rec.rule?.sourceRef)).toBe("A5");
    expect(rec.rule?.sourceRef).toMatch(/^NBC 2016/);
  });
});

describe("isDemoStateRule", () => {
  it("only flags non-TNFRS rows that say DEMO", () => {
    expect(isDemoStateRule({ edition: "TN Fire Act", sourceRef: "DEMO", condition: "x" })).toBe(true);
    expect(isDemoStateRule({ edition: "TN Fire Act", sourceRef: "TN Fire Act s.12", condition: "x" })).toBe(false);
    expect(isDemoStateRule({ edition: "TNFRS", sourceRef: "demo", condition: "x" })).toBe(false);
  });
});
