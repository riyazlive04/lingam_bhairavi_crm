/**
 * Version 3 seeds (meeting 30 Nov 2026). Maintainer: Sirah Digital.
 * - seedV3Reference: reference data needed on every database (NBC 2016 Table 7 rules). Idempotent.
 * - seedV3Demo: demo rows for leads, surveys, advisor history, Tally runs, reminders, estimates, security. Idempotent.
 */
import type { DB } from "../index";
import { seedNbcRules, seedSurveysDemo } from "./nbc";
import { seedTnfrsRules } from "../seed-tnfrs";
import { seedLeadsDemo } from "./leads";
import { seedAdvisorDemo } from "./advisor";
import { seedTallyDemo } from "./tally";
import { seedRemindersDemo } from "./reminders";
import { seedEstimateDemo } from "./estimate";
import { seedSecurityDemo } from "./security";

export async function seedV3Reference(db: DB): Promise<void> {
  await seedNbcRules(db);
  // TNFRS draft rows, loaded turned off until the owner approves them (see seed-tnfrs.ts)
  await seedTnfrsRules(db);
}

export async function seedV3Demo(db: DB): Promise<void> {
  await seedAdvisorDemo(db);
  await seedLeadsDemo(db);
  await seedSurveysDemo(db);
  await seedEstimateDemo(db);
  await seedRemindersDemo(db);
  await seedTallyDemo(db);
  await seedSecurityDemo(db);
}
