/**
 * v6: the client's MASTER BOQ (MASTER BOQ_4145.xlsx) as nine BOQ templates, one per category, loaded once on every
 * database (boot flag migrations.v6_master_boq_loaded). The site survey's systems are then mapped to these categories,
 * so "Create BOQ" loads every line of each required category. Existing templates are kept. Maintainer: Sirah Digital.
 */
import { eq, inArray } from "drizzle-orm";
import type { DB } from "./index";
import { boqTemplateLines, boqTemplates, settings } from "./schema";
import { MASTER_BOQ_TEMPLATES } from "./seed-data/master-boq";

/** Survey system (NBC Table 7 column, plus fire pumps) -> Master BOQ category key. */
export const MASTER_BOQ_MAP: Record<string, string> = {
  extinguisher: "mb-ext",
  hoseReel: "mb-hydrant", wetRiser: "mb-hydrant", downComer: "mb-hydrant", yardHydrant: "mb-hydrant",
  sprinkler: "mb-sprinkler",
  manualAlarm: "mb-fas", autoDetection: "mb-fas",
  pumps: "mb-pump",
};

export async function loadMasterBoq(db: DB): Promise<{ added: number; ids: Record<string, number> }> {
  const names = MASTER_BOQ_TEMPLATES.map((t) => t.name);
  const have = await db.select({ id: boqTemplates.id, name: boqTemplates.name }).from(boqTemplates).where(inArray(boqTemplates.name, names));
  const ids: Record<string, number> = {};
  let added = 0;
  for (const t of MASTER_BOQ_TEMPLATES) {
    const found = have.find((h) => h.name === t.name);
    if (found) { ids[t.key] = found.id; continue; }
    const [row] = await db.insert(boqTemplates).values({ name: t.name, system: t.system, description: t.description }).returning({ id: boqTemplates.id });
    ids[t.key] = row.id;
    if (t.lines.length) {
      await db.insert(boqTemplateLines).values(t.lines.map((l) => ({
        templateId: row.id, sortOrder: l.sortOrder, boqRef: l.boqRef, section: l.section, itemId: null, description: l.description, uom: l.uom, defaultQty: l.defaultQty,
      })));
    }
    added++;
  }
  // point the survey systems at the Master BOQ categories (other keys in the owner's mapping are kept)
  const [cur] = await db.select().from(settings).where(eq(settings.key, "nbc.systemTemplates"));
  const map: Record<string, unknown> = cur && typeof cur.value === "object" && cur.value ? { ...(cur.value as Record<string, unknown>) } : {};
  for (const [sys, key] of Object.entries(MASTER_BOQ_MAP)) if (ids[key]) map[sys] = ids[key];
  await db.insert(settings).values({ key: "nbc.systemTemplates", value: map })
    .onConflictDoUpdate({ target: settings.key, set: { value: map } });
  return { added, ids };
}
