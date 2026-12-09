/** state-fire-rules AC7: migration 0003 upgrades a version 3 database without touching existing rows. */
import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import { MIGRATIONS } from "@/db/migrations.generated";
import { HOME_STATE, parseRecommendation, recommend } from "@/lib/nbc";
import { NBC_RESIDENTIAL_RULES } from "@/db/seed-v3/nbc";

const run = async (client: PGlite, sql: string) => {
  for (const stmt of sql.split("--> statement-breakpoint")) if (stmt.trim()) await client.exec(stmt);
};

describe("state-fire-rules AC7: upgrade from version 3", () => {
  it("adds the state columns; old rules stay national and old surveys read as Tamil Nadu with the same result", async () => {
    const client = new PGlite("memory://");
    await client.waitReady;
    try {
      const v4 = MIGRATIONS.findIndex((m) => m.name.startsWith("0003_"));
      expect(v4).toBeGreaterThan(0);
      for (const m of MIGRATIONS.slice(0, v4)) await run(client, m.sql);

      // a version 3 rule row and survey, written with version 3 columns only
      const r = NBC_RESIDENTIAL_RULES.find((x) => x.sourceRef?.endsWith("A-3/A-4 (c)(2)"))!;
      await client.query(
        `INSERT INTO nbc_rules (group_code, subdivision, occupancy, condition, min_height_m, min_inclusive, max_height_m, max_inclusive, requirements, source_ref)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [r.groupCode, r.subdivision, r.occupancy, r.condition, r.minHeightM, r.minInclusive, r.maxHeightM, r.maxInclusive, JSON.stringify(r.requirements), r.sourceRef],
      );
      const db0 = drizzle(client, { schema });
      const facts = { groupCode: "A", subdivision: "A-4", heightM: 22 };
      const v3Result = recommend(facts, (await client.query(`SELECT id, edition, group_code AS "groupCode", subdivision, occupancy, condition,
        min_height_m AS "minHeightM", min_inclusive AS "minInclusive", max_height_m AS "maxHeightM", max_inclusive AS "maxInclusive",
        min_rooms AS "minRooms", max_rooms AS "maxRooms", min_area_sqm AS "minAreaSqm", max_area_sqm AS "maxAreaSqm", requirements,
        source_ref AS "sourceRef", sort_order AS "sortOrder", active FROM nbc_rules`)).rows as never);
      await client.query(`INSERT INTO site_surveys (number, project_name, group_code, subdivision, height_m, status, result) VALUES ('SS-1', 'Old survey', 'A', 'A-4', 22, 'recommended', $1)`,
        [JSON.stringify(v3Result)]);

      // upgrade the way boot does: 0003 and every later migration, so the current schema can read the rows
      for (const m of MIGRATIONS.slice(v4)) await run(client, m.sql);

      const rules = await db0.select().from(schema.nbcRules);
      const [survey] = await db0.select().from(schema.siteSurveys);
      expect(rules).toHaveLength(1);
      expect(rules[0].state).toBeNull();
      expect(rules[0].edition).toBe("NBC 2016");
      expect(survey.state).toBeNull();
      // read the way the app reads it: no state means the home state; no TN rows yet, so the result is unchanged
      // apart from the AC4 note that the TN Fire Act was not checked
      const now = recommend({ ...facts, state: survey.state ?? HOME_STATE }, rules);
      expect({ ...now, checks: now.checks.slice(0, -1) }).toEqual(v3Result);
      expect(now.checks.at(-1)?.text).toMatch(/^No TN Fire Act rules loaded yet/);
      expect(parseRecommendation(survey.result)).toEqual(v3Result);
    } finally {
      await client.close();
    }
  });
});
