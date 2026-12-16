/**
 * Shared types and helpers for the one-way Tally → CRM sync (v6, decided 16 Dec 2026). Maintainer: Sirah Digital.
 *
 * Every pull module (masters, sales, purchases, stock) receives one PullCtx and must:
 *   - only READ from Tally (export requests). The transport refuses import requests, so writing is impossible anyway.
 *   - respect ctx.dryRun (Preview): read and compare, count what a real run would do, write NOTHING to the CRM database.
 *   - stop cleanly when timeUp(ctx) is true; whatever is not processed is picked up by the next run.
 *   - never throw for a single bad record: call pullFail(...) and go on. Only TallyConnectionError may bubble up.
 *   - count into ctx.counts.pulledDocs[<key>] via bump(...).
 */
import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { tallyLinks } from "@/db/schema";
import type { TallyConfig } from "../config";
import { exportError, parseXml, type XNode } from "../xml";
import type { PullState } from "./state";

export type SyncTrigger = "cron" | "schedule" | "manual" | "preview";

/** Connection-level failure (cannot reach Tally, refused login). Stops the run. */
export class TallyConnectionError extends Error {}

export type Transport = (xml: string) => Promise<string>;

/** One entry of tally_sync_runs.errors. `level` warning does not make the run partial. */
export type SyncRecordError = { entityType: string; entityId: number | null; label: string; message: string; level: "error" | "warning" };

/** One thing a preview found that a real run would do. */
export type PlannedRecord = {
  entityType: string; entityId: number | null; label: string;
  /**
   * pull_create: a Tally record that would be added to the CRM; pull_update: a CRM copy that would change;
   * pull_cancel: a CRM copy that would be cancelled (cancelled or deleted in Tally); flag: a difference for review;
   * apply_receipt: a Tally receipt that would mark a CRM invoice paid. create / alter are from the old push era.
   */
  action: "pull_create" | "pull_update" | "pull_cancel" | "flag" | "apply_receipt" | "create" | "alter";
  amount?: number;
  detail?: string;
};

/** Per document type counters of a pull. */
export type PullCounts = {
  /** records read from Tally */
  read: number;
  created: number;
  updated: number;
  /** CRM copies cancelled because the Tally record was cancelled or deleted */
  cancelled: number;
  unchanged: number;
  /** differences recorded for review (masters) */
  flagged: number;
  /** documents brought in that could not be linked to a CRM order / invoice */
  unlinked: number;
  failed: number;
};

/** Keys of ctx.counts.pulledDocs. */
export type PullDocKey =
  | "customers" | "vendors" | "items" | "salesInvoices" | "creditNotes" | "purchases" | "debitNotes" | "payments" | "stock";

export const PULL_DOC_LABEL: Record<PullDocKey, string> = {
  customers: "customers", vendors: "vendors", items: "stock items", salesInvoices: "sales invoices", creditNotes: "credit notes",
  purchases: "purchase bills", debitNotes: "debit notes", payments: "vendor payments", stock: "stock levels",
};

export type SyncCounts = {
  /** old push-era runs only; always empty now */
  pushed: Record<string, number>;
  skipped: number;
  failed: number;
  /** receipts pulled from Tally and applied to invoices */
  pulled: { receipts: number; applied: number; amount: number; alreadyIn: number; unmatched: number };
  /** v6: everything else brought in from Tally */
  pulledDocs?: Partial<Record<PullDocKey, PullCounts>>;
  warnings: number;
  /** Tally Sundry Debtors closing balances at the end of the run (Tally sign: debit negative) */
  balances?: { asOf: string; rows: { ledger: string; closing: number }[] } | null;
  /** true when the time budget ran out and some records wait for the next run */
  stoppedEarly?: boolean;
  /** preview runs: nothing was written; the counts are what a real run would do */
  preview?: boolean;
  plan?: PlannedRecord[];
  /** total planned records (plan is cut at PLAN_CAP) */
  planTotal?: number;
  /** "full" (daily check incl. deletions) or "changes" (only what changed in Tally since the last run) */
  scope?: PullScope;
  /** old push-era runs only: the backup taken before sending */
  snapshot?: unknown;
};

export type PullScope = "full" | "changes";

export const PLAN_CAP = 1000;

export type PullCtx = {
  db: DB;
  cfg: TallyConfig;
  send: Transport;
  /** the CRM company's state, for place of supply */
  companyState: string;
  /** Preview: read and compare, write nothing to the CRM */
  dryRun: boolean;
  /**
   * full: read every voucher dated on or after cfg.startDate and cancel CRM copies of vouchers that are gone from Tally;
   * changes: read only masters / vouchers whose Tally ALTERID is above the watermark in ctx.state.
   */
  scope: PullScope;
  /** epoch ms; stop before this */
  deadline: number;
  /** today in IST, YYYY-MM-DD */
  today: string;
  counts: SyncCounts;
  errors: SyncRecordError[];
  plan: PlannedRecord[];
  /** watermarks; a module raises ctx.state.alterIds[key] to the highest ALTERID it fully processed */
  state: PullState;
  /** lookups cached for the run, e.g. "customer:<lower name>" -> id (see resolve.ts) */
  cache: Map<string, number>;
};

// ================================================================ helpers

export const lc = (s: string | null | undefined) => String(s ?? "").trim().toLowerCase();

function counter(ctx: PullCtx, key: PullDocKey): PullCounts {
  const all = (ctx.counts.pulledDocs ??= {});
  return (all[key] ??= { read: 0, created: 0, updated: 0, cancelled: 0, unchanged: 0, flagged: 0, unlinked: 0, failed: 0 });
}

/** Adds n to one counter of a document type. */
export function bump(ctx: PullCtx, key: PullDocKey, field: keyof PullCounts, n = 1) {
  counter(ctx, key)[field] += n;
}

/** Records a problem with one record. level "error" makes the run partial; "warning" does not. */
export function pullFail(ctx: PullCtx, key: PullDocKey | null, entityType: string, entityId: number | null, label: string, message: string, level: "error" | "warning" = "error") {
  ctx.errors.push({ entityType, entityId, label: label.slice(0, 200), message: message.slice(0, 500), level });
  if (level === "error") { ctx.counts.failed++; if (key) bump(ctx, key, "failed"); } else ctx.counts.warnings++;
}

/** Preview only: remember one planned change (capped). */
export function planned(ctx: PullCtx, p: PlannedRecord) {
  ctx.counts.planTotal = (ctx.counts.planTotal ?? 0) + 1;
  if (ctx.plan.length < PLAN_CAP) ctx.plan.push(p);
}

/** True when the time budget is used up (and marks the run as stopped early). */
export function timeUp(ctx: PullCtx): boolean {
  if (Date.now() <= ctx.deadline) return false;
  ctx.counts.stoppedEarly = true;
  return true;
}

/**
 * Sends one export request and returns the parsed reply, or null after recording a warning when Tally answers with
 * an error (e.g. the collection is unknown in an old Tally version). TallyConnectionError bubbles up.
 */
export async function exportOrWarn(ctx: PullCtx, key: PullDocKey, label: string, xml: string): Promise<{ root: XNode; raw: string } | null> {
  const raw = await ctx.send(xml);
  const err = exportError(raw);
  if (err) { pullFail(ctx, key, key, null, label, `Could not read ${PULL_DOC_LABEL[key]} from Tally: ${err}`, "warning"); return null; }
  return { root: parseXml(raw), raw };
}

type Link = typeof tallyLinks.$inferSelect;

/** The link of a pulled Tally record (by entity type and Tally GUID), if any. */
export async function linkByGuid(db: DB, entityType: string, guid: string): Promise<Link | null> {
  if (!guid) return null;
  const [l] = await db.select().from(tallyLinks).where(and(eq(tallyLinks.entityType, entityType), eq(tallyLinks.tallyGuid, guid.slice(0, 120)))).limit(1);
  return l ?? null;
}

/** The link of a CRM record, if any. */
export async function linkOf(db: DB, entityType: string, entityId: number): Promise<Link | null> {
  const [l] = await db.select().from(tallyLinks).where(and(eq(tallyLinks.entityType, entityType), eq(tallyLinks.entityId, entityId))).limit(1);
  return l ?? null;
}

/** The link of a Tally master by its name (case-insensitive). */
export async function linkByName(db: DB, entityType: string, tallyName: string): Promise<Link | null> {
  if (!tallyName.trim()) return null;
  const [l] = await db.select().from(tallyLinks)
    .where(and(eq(tallyLinks.entityType, entityType), sql`lower(${tallyLinks.tallyName}) = ${lc(tallyName)}`)).limit(1);
  return l ?? null;
}

/**
 * Creates or updates the link of a record brought in from Tally. hash is always "pulled", which also tells the
 * old receipt code never to treat it as a CRM-made record. Never call this in a dry run.
 */
export async function savePulledLink(db: DB, v: { entityType: string; entityId: number; tallyName?: string | null; tallyGuid?: string | null; tallyVoucherNo?: string | null; alterId?: number | string | null }) {
  const values = {
    entityType: v.entityType, entityId: v.entityId,
    tallyName: v.tallyName ? v.tallyName.slice(0, 250) : null,
    tallyGuid: v.tallyGuid ? v.tallyGuid.slice(0, 120) : null,
    tallyVoucherNo: v.tallyVoucherNo ? v.tallyVoucherNo.slice(0, 60) : null,
    alterId: v.alterId == null || v.alterId === "" ? null : String(v.alterId).slice(0, 20),
    hash: "pulled", lastSyncedAt: new Date(),
  };
  // a value left out (null) keeps what the link already had: a document pull that only knows the ledger name must not
  // wipe the GUID / ALTERID the masters pull saved
  await db.insert(tallyLinks).values(values).onConflictDoUpdate({
    target: [tallyLinks.entityType, tallyLinks.entityId],
    set: {
      tallyName: sql`coalesce(excluded.tally_name, ${tallyLinks.tallyName})`,
      tallyGuid: sql`coalesce(excluded.tally_guid, ${tallyLinks.tallyGuid})`,
      tallyVoucherNo: sql`coalesce(excluded.tally_voucher_no, ${tallyLinks.tallyVoucherNo})`,
      alterId: sql`coalesce(excluded.alter_id, ${tallyLinks.alterId})`,
      hash: "pulled", lastSyncedAt: values.lastSyncedAt,
    },
  });
}

/** Raises the watermark of one collection (only ever upwards). */
export function raiseWatermark(ctx: PullCtx, key: PullDocKey, alterId: number) {
  if (!Number.isFinite(alterId)) return;
  if (alterId > (ctx.state.alterIds[key] ?? 0)) ctx.state.alterIds[key] = alterId;
}

/** Current watermark of one collection (0 = never pulled). In "full" scope modules should ignore it and read everything. */
export function watermark(ctx: PullCtx, key: PullDocKey): number {
  return ctx.scope === "full" ? 0 : ctx.state.alterIds[key] ?? 0;
}
