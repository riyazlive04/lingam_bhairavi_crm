/**
 * A brand-new database gets every one-time boot step on its FIRST boot: the demo seed, then the steps seed() does not
 * cover (Master BOQ categories, TNFRS rows). Before the fix these only arrived after a server restart.
 */
import { describe, expect, it } from "vitest";
import { like } from "drizzle-orm";
import * as schema from "@/db/schema";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
const { getDb } = await import("@/db");

describe("first boot of a new database", () => {
  it("loads the Master BOQ and the boot flags straight away", async () => {
    const db = await getDb();
    const tpls = await db.select({ id: schema.boqTemplates.id }).from(schema.boqTemplates).where(like(schema.boqTemplates.name, "Master BOQ:%"));
    expect(tpls).toHaveLength(9);
    const flags = await db.select({ key: schema.settings.key, value: schema.settings.value }).from(schema.settings).where(like(schema.settings.key, "migrations.%"));
    const on = new Set(flags.filter((f) => f.value === true).map((f) => f.key));
    expect(on.has("migrations.v6_master_boq_loaded")).toBe(true);
    expect(on.has("migrations.v4_tnfrs_loaded")).toBe(true);
  }, 180_000);
});
