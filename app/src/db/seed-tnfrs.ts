/**
 * TNFRS (Tamil Nadu Fire and Rescue Services) rows as Tamil Nadu state rules. Maintainer: Sirah Digital.
 *
 * The rows are a draft for the owner to approve (build-docs/features/tnfrs-rules-review.md), so they load
 * TURNED OFF. The owner turns on the ones the survey can match today with activateTnfrsRows (rules page).
 * Rows that need a fact the survey does not record yet stay off and say so in their source reference.
 *
 * Every requirement comes from the row data (seed-data/tnfrs.ts); nothing here decides a requirement (rule 25).
 * Does not import server-only modules (safe in scripts and tests).
 */
import { and, count, eq, inArray } from "drizzle-orm";
import type { DB } from "./index";
import { nbcRules } from "./schema";
import { TNFRS_ROW_DATA, type TnfrsRowData } from "./seed-data/tnfrs";

export const TNFRS_EDITION = "TNFRS";
export const TNFRS_STATE = "Tamil Nadu";
const DOC = "TNFRS Requirements of Fire Safety Installations";
const NEEDS_FACT = "needs a fact the survey lacks";

/** e.g. "TNFRS Requirements of Fire Safety Installations, p. 3, row A1" (+ " (needs a fact the survey lacks)") */
export function tnfrsSourceRef(r: Pick<TnfrsRowData, "key" | "page" | "needsFact">): string {
  return `${DOC}, p. ${r.page}, row ${r.key}${r.needsFact ? ` (${NEEDS_FACT})` : ""}`;
}
/** The TNFRS row key in a source reference written by tnfrsSourceRef, or null. */
export function tnfrsKeyOf(sourceRef: string | null | undefined): string | null {
  return sourceRef?.match(/, row ([A-J]\d+)\b/)?.[1] ?? null;
}

/** Keys of the rows the survey can match today (no missing fact). */
export const TNFRS_MATCHABLE_KEYS: readonly string[] = TNFRS_ROW_DATA.filter((r) => !r.needsFact).map((r) => r.key);
export const TNFRS_NEEDS_FACT_KEYS: readonly string[] = TNFRS_ROW_DATA.filter((r) => r.needsFact).map((r) => r.key);

export function tnfrsRuleValues() {
  return TNFRS_ROW_DATA.map((r, i) => ({
    edition: TNFRS_EDITION, state: TNFRS_STATE, active: false,
    groupCode: r.groupCode, subdivision: r.subdivision, occupancy: r.occupancy, condition: r.condition,
    minHeightM: r.minHeightM, minInclusive: r.minInclusive, maxHeightM: r.maxHeightM, maxInclusive: r.maxInclusive,
    minRooms: r.minRooms, maxRooms: r.maxRooms, minAreaSqm: r.minAreaSqm, maxAreaSqm: r.maxAreaSqm,
    requirements: r.requirements, sourceRef: tnfrsSourceRef(r), sortOrder: (i + 1) * 10,
  }));
}

/** Loads all TNFRS rows, turned off. Idempotent: skips when any TNFRS row exists, so owner edits are kept. */
export async function seedTnfrsRules(db: DB): Promise<{ inserted: number }> {
  const [{ n }] = await db.select({ n: count() }).from(nbcRules)
    .where(and(eq(nbcRules.edition, TNFRS_EDITION), eq(nbcRules.state, TNFRS_STATE)));
  if (Number(n) > 0) return { inserted: 0 };
  const values = tnfrsRuleValues();
  await db.insert(nbcRules).values(values);
  return { inserted: values.length };
}

/** A Tamil Nadu row added as a demo/placeholder (not a TNFRS row): its edition, source or condition says DEMO. */
export function isDemoStateRule(r: { edition: string | null; sourceRef: string | null; condition: string }): boolean {
  if (r.edition === TNFRS_EDITION) return false;
  return [r.edition, r.sourceRef, r.condition].some((s) => !!s && /\bdemo\b/i.test(s));
}

/**
 * Owner approval: turn on the TNFRS rows the survey can match today and turn off the DEMO Tamil Nadu rule(s).
 * Rows needing a missing fact stay off. Nothing is deleted. Returns the ids changed, for the audit entry.
 */
export async function activateTnfrsRows(db: DB): Promise<{ activated: number[]; demoOff: number[] }> {
  const tn = await db.select({ id: nbcRules.id, edition: nbcRules.edition, sourceRef: nbcRules.sourceRef, condition: nbcRules.condition, active: nbcRules.active })
    .from(nbcRules).where(eq(nbcRules.state, TNFRS_STATE));
  const matchable = new Set(TNFRS_MATCHABLE_KEYS);
  const toOn = tn.filter((r) => r.edition === TNFRS_EDITION && !r.active && matchable.has(tnfrsKeyOf(r.sourceRef) ?? "")).map((r) => r.id);
  const demo = tn.filter((r) => r.active && isDemoStateRule(r)).map((r) => r.id);
  const now = new Date();
  if (toOn.length) await db.update(nbcRules).set({ active: true, updatedAt: now }).where(inArray(nbcRules.id, toOn));
  if (demo.length) await db.update(nbcRules).set({ active: false, updatedAt: now }).where(inArray(nbcRules.id, demo));
  return { activated: toOn, demoOff: demo };
}
