/**
 * Pull watermarks and the run lock, kept in the settings table. Maintainer: Sirah Digital.
 *
 * - "tally.pullState": the highest Tally ALTERID fully processed per collection, so a "changes" run asks Tally only
 *   for masters / vouchers edited since then, plus when the last full (daily) check ran.
 * - "tally.lock": stops two runs overlapping (the 30-minute schedule, the 8 AM cron and a manual "Sync now").
 *   A lock older than LOCK_STALE_MS is treated as abandoned (a crashed or timed-out run).
 */
import "server-only";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { settings } from "@/db/schema";
import type { PullDocKey } from "./types";

export const PULL_STATE_KEY = "tally.pullState";
export const LOCK_KEY = "tally.lock";
export const LOCK_STALE_MS = 5 * 60_000;

export type PullState = {
  alterIds: Partial<Record<PullDocKey, number>>;
  /** ISO time of the last completed full run */
  lastFullAt?: string | null;
};

export async function loadPullState(db: Pick<DB, "select">): Promise<PullState> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, PULL_STATE_KEY));
  const v = (row?.value ?? {}) as Partial<PullState>;
  const alterIds: PullState["alterIds"] = {};
  for (const [k, n] of Object.entries(v.alterIds ?? {})) if (typeof n === "number" && Number.isFinite(n)) alterIds[k as PullDocKey] = n;
  return { alterIds, lastFullAt: typeof v.lastFullAt === "string" ? v.lastFullAt : null };
}

export async function savePullState(db: DB, state: PullState): Promise<void> {
  await db.insert(settings).values({ key: PULL_STATE_KEY, value: state })
    .onConflictDoUpdate({ target: settings.key, set: { value: state } });
}

/** Clears the watermarks so the next run reads everything again (used by "Read everything again" on the page). */
export async function resetPullState(db: DB): Promise<void> {
  await savePullState(db, { alterIds: {}, lastFullAt: null });
}

/** Takes the run lock. Returns false when another run holds a fresh lock. */
export async function acquireLock(db: DB, owner: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, LOCK_KEY)).for("update");
    const held = row?.value as { at?: number; owner?: string } | undefined;
    if (held?.at && Date.now() - held.at < LOCK_STALE_MS) return false;
    const value = { at: Date.now(), owner };
    await tx.insert(settings).values({ key: LOCK_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    return true;
  });
}

export async function releaseLock(db: DB, owner: string): Promise<void> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, LOCK_KEY));
  const held = row?.value as { owner?: string } | undefined;
  if (held?.owner === owner) await db.delete(settings).where(eq(settings.key, LOCK_KEY));
}
