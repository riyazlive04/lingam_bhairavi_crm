/**
 * "Follow up every (days)": the owner's gap between quotation follow-ups (Automation agents > Follow-up Agent).
 * Used whenever no date is typed: the default on a new quotation, on Mark as sent, and after a logged follow-up.
 */
import "server-only";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { agentRules } from "@/db/schema";

export const DEFAULT_FOLLOW_UP_EVERY_DAYS = 3;

export async function followUpEveryDays(db: DB): Promise<number> {
  try {
    const [r] = await db.select({ params: agentRules.params }).from(agentRules).where(eq(agentRules.agent, "followup"));
    const v = Number((r?.params as Record<string, unknown> | undefined)?.followUpEveryDays);
    return Number.isInteger(v) && v >= 1 && v <= 60 ? v : DEFAULT_FOLLOW_UP_EVERY_DAYS;
  } catch {
    return DEFAULT_FOLLOW_UP_EVERY_DAYS;
  }
}
