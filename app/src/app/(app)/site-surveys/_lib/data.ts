/** Server-side data helpers for site surveys and the NBC rule table. Maintainer: Sirah Digital. */
import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { nbcRules, settings } from "@/db/schema";
import { parseSetbackCheck, parseSystemTemplates, type NbcRuleLike, type TemplateKey } from "@/lib/nbc";

export const SETTING_TEMPLATES = "nbc.systemTemplates";
export const SETTING_SETBACK = "nbc.setbackCheckM";

/** Every rule (active and inactive), in table order. */
export async function loadRules(db: DB, opts: { activeOnly?: boolean } = {}): Promise<NbcRuleLike[]> {
  const rows = await db.select().from(nbcRules)
    .where(opts.activeOnly ? eq(nbcRules.active, true) : undefined)
    .orderBy(asc(nbcRules.groupCode), asc(nbcRules.sortOrder), asc(nbcRules.id));
  return rows;
}

export type NbcSettings = { templates: Partial<Record<TemplateKey, number>>; setbackCheckM: number | null };

export async function getNbcSettings(db: DB): Promise<NbcSettings> {
  const rows = await db.select().from(settings).where(inArray(settings.key, [SETTING_TEMPLATES, SETTING_SETBACK]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  return { templates: parseSystemTemplates(get(SETTING_TEMPLATES)), setbackCheckM: parseSetbackCheck(get(SETTING_SETBACK)) };
}
