/** Loads a site survey with everything Form 3 (fire licence application) needs. Maintainer: Sirah Digital. */
import "server-only";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, leads, siteSurveys } from "@/db/schema";
import { parseRecommendation } from "@/lib/nbc";
import { getForm3Settings } from "@/lib/document-settings";
import { form3Overrides, form3Values, prefillForm3, withoutForm3, type Form3Key, type Form3Values } from "@/lib/form3";

export type Form3Data = {
  survey: typeof siteSurveys.$inferSelect;
  prefill: Form3Values;
  values: Form3Values;
  saved: Set<Form3Key>;
  /** divisions the owner listed in Settings › Documents (default first) */
  divisions: string[];
};

export async function loadForm3(db: DB, id: number): Promise<Form3Data | null> {
  const [s] = await db.select().from(siteSurveys).where(eq(siteSurveys.id, id));
  if (!s) return null;
  const [[c], [lead], f3] = await Promise.all([
    s.customerId
      ? db.select({ name: customers.name, contactPerson: customers.contactPerson, address: customers.address, city: customers.city, state: customers.state })
        .from(customers).where(eq(customers.id, s.customerId))
      : Promise.resolve([]),
    s.leadId ? db.select({ name: leads.name, company: leads.company, city: leads.city }).from(leads).where(eq(leads.id, s.leadId)) : Promise.resolve([]),
    getForm3Settings(db),
  ]);
  const prefill = prefillForm3({ survey: s, customer: c ?? null, lead: lead ?? null, rec: parseRecommendation(s.result), division: f3.defaultDivision });
  const { values, saved } = form3Values(prefill, s.answers);
  return { survey: s, prefill, values, saved, divisions: f3.divisions };
}

/**
 * Saves the typed Form 3 rows into the survey's answers (only rows that differ from the prefill),
 * leaving the survey's own answers (road width, notes) untouched. Returns the rows now kept.
 */
export async function saveForm3Details(db: DB, id: number, submitted: Partial<Record<Form3Key, string>>): Promise<string[]> {
  const data = await loadForm3(db, id);
  if (!data) throw new Error("Site survey not found");
  const overrides = form3Overrides(submitted, data.prefill);
  const answers = { ...withoutForm3(data.survey.answers), ...overrides };
  await db.update(siteSurveys).set({ answers }).where(eq(siteSurveys.id, id));
  return Object.keys(overrides);
}
