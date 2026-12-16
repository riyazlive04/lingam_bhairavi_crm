/**
 * Tally sync engine: ONE-WAY, Tally → CRM (v6, decided 16 Dec 2026). Maintainer: Sirah Digital.
 *
 * The CRM never writes into Tally. Every request passes assertReadOnly (only export requests leave the CRM).
 *
 * One run, in this order (each step only when its pull setting is on):
 *   1. Masters: customer / vendor ledgers and stock items (pull/masters.ts). New ones are added; a difference with an
 *      existing CRM record is never overwritten, it is recorded in tally_diffs for someone to choose.
 *   2. Documents: sales invoices, credit notes, purchase bills, debit notes (pull/sales.ts, pull/purchases.ts),
 *      receipts (below, matched to invoices) and vendor payments. Records brought in carry source = "tally" and are
 *      read-only in the CRM; cancelled / deleted vouchers cancel their CRM copy.
 *   3. Stock: closing stock per item from Tally sets the CRM stock on hand (pull/stock.ts).
 *   4. Sundry Debtors balances for the reconciliation table.
 *   5. A tally_sync_runs row with counts, per-record warnings and a summary.
 *
 * Scope: the daily 8 AM cron (and the very first run) is "full": it reads every voucher dated on or after the start
 * date and also notices deletions. The 30-minute schedule and "Sync now" are "changes": only what was edited in Tally
 * since the last run (Tally ALTERID watermarks in pull/state.ts). A run lock stops runs overlapping.
 *
 * Preview (trigger "preview"): reads and compares exactly like a real run, writes nothing except its own run row.
 */
import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, payments, salesInvoices, tallyLinks, tallySyncRuns } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getCompany, invoiceStatusFor } from "@/lib/billing";
import { addDays, money, round2, todayIST } from "@/lib/format";
import { authHeaders, loadTallyConfig, type PullKey, type TallyConfig } from "./config";
import { pullItems, pullParties } from "./pull/masters";
import { pullDebitNotes, pullPurchases, pullVendorPayments } from "./pull/purchases";
import { pullCreditNotes, pullSalesInvoices } from "./pull/sales";
import { acquireLock, loadPullState, releaseLock, savePullState } from "./pull/state";
import { pullStock } from "./pull/stock";
import {
  PULL_DOC_LABEL, TallyConnectionError, lc, planned, pullFail, timeUp,
  type PullCounts, type PullCtx, type PullDocKey, type PullScope, type SyncCounts, type SyncRecordError, type SyncTrigger, type Transport,
} from "./pull/types";
import { simulateTally } from "./simulator";
import {
  companyListRequest, exportError, ledgerBalancesExportRequest, matchReceipt, parseCompanies, parseLedgerBalances, parseReceipts,
  receiptsExportRequest, requestKind, type OpenInvoiceRef,
} from "./xml";

// ================================================================ types (shared with the pull modules)

export { PLAN_CAP, TallyConnectionError } from "./pull/types";
export type { PlannedRecord, PullCounts, PullScope, SyncCounts, SyncRecordError, SyncTrigger, Transport } from "./pull/types";

/** previews kept; older ones are deleted */
export const PREVIEWS_KEPT = 10;

export type SyncResult = { runId: number; status: "ok" | "partial" | "error"; summary: string; counts: SyncCounts; errors: SyncRecordError[] };


export const ENTITY_LABEL: Record<string, string> = {
  customer: "Customer", vendor: "Vendor", item: "Stock item", sales_invoice: "Sales invoice", purchase_invoice: "Purchase bill",
  payment: "Payment", sales_return: "Credit note", purchase_return: "Debit note", tally_receipt: "Tally receipt", connection: "Connection",
  balances: "Balances", tally_diff: "Difference",
};

/** CRM page of a synced record, for links in the run history. */
export function entityHref(entityType: string, id: number | null): string | null {
  if (!id) return null;
  switch (entityType) {
    case "customer": return `/customers/${id}`;
    case "vendor": return `/vendors/${id}`;
    case "item": return `/items/${id}`;
    case "sales_invoice": return `/billing/invoices/${id}`;
    case "purchase_invoice": return `/purchases/${id}`;
    case "payment": return `/billing/receipts/${id}`;
    case "sales_return": return `/returns/${id}`;
    case "purchase_return": return `/returns/vendor/${id}`;
    default: return null;
  }
}


// ================================================================ transport

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST XML to Tally with a timeout and up to `retries` retries on network errors, timeouts and 5xx replies. */
export async function postXml(url: string, xml: string, headers: Record<string, string>, opts: { timeoutMs?: number; retries?: number } = {}): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const retries = opts.retries ?? 2;
  let last: Error = new TallyConnectionError("Could not reach Tally");
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: "POST", body: xml, signal: ctrl.signal, cache: "no-store", redirect: "error",
        headers: { "Content-Type": "text/xml; charset=utf-8", Accept: "text/xml", ...headers },
      });
      const text = await res.text();
      if (res.status === 401 || res.status === 403) throw new TallyConnectionError(`Tally or the proxy refused the login (HTTP ${res.status}). Check the user name, password or secret`);
      if (res.status >= 500 || res.status === 429) { last = new TallyConnectionError(`The Tally server answered HTTP ${res.status}`); }
      else if (!res.ok) throw new TallyConnectionError(`The Tally server answered HTTP ${res.status}`);
      else return text;
    } catch (e) {
      if (e instanceof TallyConnectionError && !/HTTP 5|HTTP 429/.test(e.message)) throw e;
      const aborted = e instanceof Error && e.name === "AbortError";
      last = e instanceof TallyConnectionError ? e
        : new TallyConnectionError(aborted ? `Tally did not answer within ${Math.round(timeoutMs / 1000)} seconds` : "Could not reach Tally. Check the address, that Tally is open and that its HTTP server is on");
    } finally {
      clearTimeout(timer);
    }
    if (attempt < retries) await sleep(600 * 3 ** attempt);
  }
  throw last;
}

/**
 * The CRM never writes into Tally (v6, decided 16 Dec 2026): every request goes through this guard, which refuses
 * anything that is not an export (read) request, in demo and live mode alike.
 */
export function assertReadOnly(xml: string): void {
  if (requestKind(xml).kind !== "export") throw new TallyConnectionError("Blocked: the CRM only reads from Tally and never writes into it");
}

export function transportFor(db: DB, cfg: TallyConfig): Transport {
  if (cfg.mode === "demo") return (xml) => { assertReadOnly(xml); return simulateTally(db, xml); };
  if (!cfg.url) return async () => { throw new TallyConnectionError("No Tally address is set"); };
  const headers = authHeaders(cfg);
  return (xml) => { assertReadOnly(xml); return postXml(cfg.url, xml, headers); };
}

// ================================================================ the run

type Step = { key: PullKey; label: string; run: (ctx: PullCtx) => Promise<void> };
const STEPS: Step[] = [
  { key: "parties", label: "Customers and vendors", run: pullParties },
  { key: "items", label: "Stock items", run: pullItems },
  { key: "salesInvoices", label: "Sales invoices", run: pullSalesInvoices },
  { key: "creditNotes", label: "Credit notes", run: pullCreditNotes },
  { key: "purchases", label: "Purchase bills", run: pullPurchases },
  { key: "debitNotes", label: "Debit notes", run: pullDebitNotes },
  { key: "receipts", label: "Receipts", run: pullReceipts },
  { key: "payments", label: "Vendor payments", run: pullVendorPayments },
  { key: "stock", label: "Stock levels", run: pullStock },
];

const emptyCounts = (): SyncCounts => ({ pushed: {}, skipped: 0, failed: 0, pulled: { receipts: 0, applied: 0, amount: 0, alreadyIn: 0, unmatched: 0 }, pulledDocs: {}, warnings: 0, balances: null });

export async function runTallySync(db: DB, o: { trigger: SyncTrigger; userId?: number | null; transport?: Transport; budgetMs?: number; scope?: PullScope }): Promise<SyncResult> {
  const cfg = await loadTallyConfig(db);
  const started = Date.now();
  const dryRun = o.trigger === "preview";
  const owner = `${o.trigger}:${started}:${Math.random().toString(36).slice(2, 8)}`;
  if (!dryRun && !(await acquireLock(db, owner))) {
    return { runId: 0, status: "ok", summary: "Another Tally sync is still running, so this one was skipped", counts: emptyCounts(), errors: [] };
  }
  const [run] = await db.insert(tallySyncRuns).values({ trigger: o.trigger, status: "ok", counts: {}, errors: [], summary: dryRun ? "Preview running" : "Running" }).returning({ id: tallySyncRuns.id });
  const counts = emptyCounts();
  if (dryRun) { counts.preview = true; counts.planTotal = 0; }
  const errors: SyncRecordError[] = [];
  const plan: PullCtx["plan"] = [];
  let fatal: string | null = null;
  try {
    // a preview writes nothing, so it may run before sync is switched on (to check the data first)
    if (!cfg.enabled && !dryRun) throw new TallyConnectionError("Tally sync is turned off in the settings");
    const company = await getCompany(db);
    const state = await loadPullState(db);
    const scope: PullScope = o.scope ?? (o.trigger === "cron" || !state.lastFullAt ? "full" : "changes");
    counts.scope = scope;
    const ctx: PullCtx = {
      db, cfg, send: o.transport ?? transportFor(db, cfg), companyState: company.state || "Tamil Nadu", dryRun, scope,
      deadline: started + (o.budgetMs ?? 45_000), today: todayIST(), counts, errors, plan, state, cache: new Map(),
    };
    for (const step of STEPS) {
      if (!cfg.pull[step.key]) continue;
      if (timeUp(ctx)) break;
      try {
        await step.run(ctx);
      } catch (e) {
        if (e instanceof TallyConnectionError) throw e;
        console.error(`[tally] ${step.label} failed`, e);
        pullFail(ctx, null, "connection", null, step.label, `${step.label} stopped because of an unexpected error. The other steps went on`);
      }
    }
    if (!dryRun) {
      if (scope === "full" && !counts.stoppedEarly) state.lastFullAt = new Date().toISOString();
      await savePullState(db, state);
      await readBalances(ctx);
    }
  } catch (e) {
    fatal = e instanceof TallyConnectionError ? e.message : "The sync stopped because of an unexpected error";
    if (!(e instanceof TallyConnectionError)) console.error("[tally] sync failed", e);
    errors.push({ entityType: "connection", entityId: null, label: "Connection", message: fatal, level: "error" });
  } finally {
    if (!dryRun) await releaseLock(db, owner).catch(() => undefined);
  }
  const changed = Object.values(counts.pulledDocs ?? {}).reduce((s, c) => s + (c?.created ?? 0) + (c?.updated ?? 0) + (c?.cancelled ?? 0), 0) + counts.pulled.applied;
  const status: SyncResult["status"] = fatal ? (!dryRun && changed ? "partial" : "error") : counts.failed ? "partial" : "ok";
  if (dryRun) counts.plan = plan;
  const summary = dryRun ? summarizePreview(counts, fatal) : summarize(counts, fatal);
  await db.update(tallySyncRuns).set({ finishedAt: new Date(), status, counts, errors, summary }).where(eq(tallySyncRuns.id, run.id));
  if (dryRun) await prunePreviews(db);
  if (o.userId) await audit(db, o.userId, dryRun ? "preview" : "run", "tally_sync", run.id, { status, summary });
  return { runId: run.id, status, summary, counts, errors };
}

async function prunePreviews(db: DB) {
  const old = await db.select({ id: tallySyncRuns.id }).from(tallySyncRuns).where(eq(tallySyncRuns.trigger, "preview"))
    .orderBy(desc(tallySyncRuns.startedAt), desc(tallySyncRuns.id)).offset(PREVIEWS_KEPT);
  if (old.length) await db.delete(tallySyncRuns).where(inArray(tallySyncRuns.id, old.map((r) => r.id)));
}

// ================================================================ summaries

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "12 sales invoices (3 new, 2 changed, 1 cancelled)" per document type that had any activity. */
function docParts(c: SyncCounts, verbs: { created: string; updated: string; cancelled: string }): string[] {
  const out: string[] = [];
  for (const [key, n] of Object.entries(c.pulledDocs ?? {}) as [PullDocKey, PullCounts | undefined][]) {
    if (!n) continue;
    const bits = [n.created && `${n.created} ${verbs.created}`, n.updated && `${n.updated} ${verbs.updated}`, n.cancelled && `${n.cancelled} ${verbs.cancelled}`].filter(Boolean);
    if (bits.length) out.push(`${PULL_DOC_LABEL[key]}: ${bits.join(", ")}`);
  }
  return out;
}
const totalOf = (c: SyncCounts, f: keyof PullCounts) => Object.values(c.pulledDocs ?? {}).reduce((s, n) => s + (n?.[f] ?? 0), 0);

export function summarizePreview(c: SyncCounts, fatal: string | null = null): string {
  const parts: string[] = ["Preview only, nothing was changed"];
  if (fatal) parts.push(fatal);
  const docs = docParts(c, { created: "would be added", updated: "would change", cancelled: "would be cancelled" });
  parts.push(docs.length ? `From Tally: ${docs.join("; ")}` : "Nothing new in Tally");
  if (c.pulled.applied) parts.push(`${plural(c.pulled.applied, "receipt")} would be applied (${money(c.pulled.amount)})`);
  if (c.pulled.unmatched) parts.push(`${plural(c.pulled.unmatched, "receipt")} would not match an invoice`);
  const flagged = totalOf(c, "flagged");
  if (flagged) parts.push(`${plural(flagged, "difference")} would be listed for review`);
  if (c.failed) parts.push(`${plural(c.failed, "record")} would fail`);
  return parts.join(". ");
}

export function summarize(c: SyncCounts, fatal: string | null = null): string {
  const parts: string[] = [];
  if (fatal) parts.push(fatal);
  const docs = docParts(c, { created: "new", updated: "changed", cancelled: "cancelled" });
  parts.push(docs.length ? `From Tally: ${docs.join("; ")}` : "Nothing new in Tally");
  if (c.pulled.applied) parts.push(`${plural(c.pulled.applied, "receipt")} applied (${money(c.pulled.amount)})`);
  if (c.pulled.unmatched) parts.push(`${plural(c.pulled.unmatched, "receipt")} not matched`);
  const flagged = totalOf(c, "flagged");
  if (flagged) parts.push(`${plural(flagged, "difference")} to review`);
  const unlinked = totalOf(c, "unlinked");
  if (unlinked) parts.push(`${plural(unlinked, "document")} not linked to an order`);
  if (c.failed) parts.push(plural(c.failed, "error"));
  if (c.stoppedEarly) parts.push("time limit reached, the rest comes in the next run");
  return parts.join(". ");
}


// ================================================================ pull receipts

async function pullReceipts(ctx: PullCtx) {
  const { db, cfg } = ctx;
  const today = todayIST();
  const back = addDays(today, -45);
  const from = cfg.startDate > back ? cfg.startDate : back;
  if (from > today) return;
  const reply = await ctx.send(receiptsExportRequest(cfg.company, from, today));
  const err = exportError(reply);
  if (err) { pullFail(ctx, null, "tally_receipt", null, "Receipts", `Could not read receipts from Tally: ${err}`); return; }
  const receipts = parseReceipts(reply);
  ctx.counts.pulled.receipts = receipts.length;
  if (!receipts.length) return;

  const known = await db.select({ guid: tallyLinks.tallyGuid, no: tallyLinks.tallyVoucherNo, hash: tallyLinks.hash }).from(tallyLinks)
    .where(and(eq(tallyLinks.entityType, "payment"), isNotNull(tallyLinks.tallyGuid)));
  const seenGuids = new Set(known.map((k) => k.guid ?? ""));
  const ourReceiptNos = new Set(known.filter((k) => k.hash !== "pulled").map((k) => lc(k.no)));

  const open = await db.select({ id: salesInvoices.id, number: salesInvoices.number, customerId: salesInvoices.customerId, total: salesInvoices.total, paidAmount: salesInvoices.paidAmount, status: salesInvoices.status })
    .from(salesInvoices).where(inArray(salesInvoices.status, ["issued", "partially_paid"])).orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id));
  const custIds = [...new Set(open.map((i) => i.customerId))];
  const [cs, cl] = custIds.length ? await Promise.all([
    db.select({ id: customers.id, name: customers.name }).from(customers).where(inArray(customers.id, custIds)),
    db.select({ id: tallyLinks.entityId, name: tallyLinks.tallyName }).from(tallyLinks).where(and(eq(tallyLinks.entityType, "customer"), inArray(tallyLinks.entityId, custIds))),
  ]) : [[], []];
  const names = new Map<number, string[]>();
  for (const c of cs) names.set(c.id, [c.name]);
  for (const l of cl) if (l.name) names.set(l.id, [...(names.get(l.id) ?? []), l.name]);
  const refs: OpenInvoiceRef[] = open.map((i) => ({ id: i.id, number: i.number, outstanding: round2(Number(i.total) - Number(i.paidAmount)), partyNames: names.get(i.customerId) ?? [] }));

  for (const rc of receipts) {
    const label = `Receipt ${rc.number || "(no number)"} from ${rc.party || "unknown party"}`;
    if (seenGuids.has(rc.guid) || rc.guid.startsWith("LBE-CRM-") || (rc.number && ourReceiptNos.has(lc(rc.number)))) { ctx.counts.pulled.alreadyIn++; continue; }
    if (!rc.date || rc.amount <= 0) { pullFail(ctx, null, "tally_receipt", null, label, "Receipt has no date or amount", "warning"); continue; }
    const m = matchReceipt(rc, refs.filter((r) => r.outstanding > 0.005));
    if (!m.allocations.length) {
      ctx.counts.pulled.unmatched++;
      pullFail(ctx, null, "tally_receipt", null, label, m.partyMismatch.length
        ? `Mentions ${m.partyMismatch.join(", ")}, but that invoice belongs to another customer. Record it in Billing by hand if it is right`
        : `${money(rc.amount)} could not be matched to an open CRM invoice. Put the invoice number in the bill-wise reference or the narration in Tally, or record it in Billing`, "warning");
      continue;
    }
    if (ctx.dryRun) {
      // same allocation as below, against the outstanding amounts this preview has already used up
      let any = false;
      for (const a of m.allocations) {
        const ref = refs.find((r) => r.id === a.invoiceId);
        if (!ref) continue;
        const amt = round2(Math.min(a.amount, ref.outstanding));
        if (amt <= 0) continue;
        planned(ctx, { entityType: "sales_invoice", entityId: ref.id, label: ref.number, action: "apply_receipt", amount: amt, detail: label });
        ref.outstanding = round2(ref.outstanding - amt);
        ctx.counts.pulled.amount = round2(ctx.counts.pulled.amount + amt);
        any = true;
      }
      seenGuids.add(rc.guid);
      if (any) ctx.counts.pulled.applied++;
      if (m.unallocated > 0.5) pullFail(ctx, null, "tally_receipt", null, label, `${money(m.unallocated)} of this receipt is more than the open invoices it mentions. The rest would not be recorded`, "warning");
      continue;
    }
    const applied = await db.transaction(async (tx) => {
      const ids: number[] = [];
      for (const a of m.allocations) {
        const [inv] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, a.invoiceId));
        if (!inv || !["issued", "partially_paid"].includes(inv.status)) continue;
        const amt = round2(Math.min(a.amount, Number(inv.total) - Number(inv.paidAmount)));
        if (amt <= 0) continue;
        const [p] = await tx.insert(payments).values({
          direction: "in", customerId: inv.customerId, salesInvoiceId: inv.id, amount: amt, date: rc.date!, mode: "bank", source: "tally",
          reference: `Tally ${rc.number}`.slice(0, 80), notes: `Entered in Tally${rc.narration ? `: ${rc.narration}` : ""}`.slice(0, 1000),
        }).returning({ id: payments.id });
        const paid = round2(Number(inv.paidAmount) + amt);
        await tx.update(salesInvoices).set({ paidAmount: paid, status: invoiceStatusFor(Number(inv.total), paid, inv.status) }).where(eq(salesInvoices.id, inv.id));
        await tx.insert(tallyLinks).values({ entityType: "payment", entityId: p.id, tallyGuid: rc.guid.slice(0, 120), tallyVoucherNo: rc.number.slice(0, 60) || null, tallyName: rc.party.slice(0, 250) || null, hash: "pulled" });
        ids.push(p.id);
        const ref = refs.find((r) => r.id === inv.id);
        if (ref) ref.outstanding = round2(ref.outstanding - amt);
        ctx.counts.pulled.amount = round2(ctx.counts.pulled.amount + amt);
      }
      return ids;
    });
    seenGuids.add(rc.guid);
    if (applied.length) {
      ctx.counts.pulled.applied++;
      for (const id of applied) await audit(db, null, "create", "payment", id, { source: "tally", guid: rc.guid, voucher: rc.number });
    }
    if (m.unallocated > 0.5) pullFail(ctx, null, "tally_receipt", null, label, `${money(m.unallocated)} of this receipt is more than the open invoices it mentions. The rest was not recorded`, "warning");
  }
}


// ================================================================ balances and connection test

async function readBalances(ctx: PullCtx) {
  try {
    const reply = await ctx.send(ledgerBalancesExportRequest(ctx.cfg.company, "Sundry Debtors"));
    const err = exportError(reply);
    if (err) { pullFail(ctx, null, "balances", null, "Balances", `Could not read ledger balances: ${err}`, "warning"); return; }
    ctx.counts.balances = { asOf: new Date().toISOString(), rows: parseLedgerBalances(reply).map((b) => ({ ledger: b.name, closing: b.closing })) };
  } catch (e) {
    if (e instanceof TallyConnectionError) pullFail(ctx, null, "balances", null, "Balances", e.message, "warning");
    else throw e;
  }
}

/** Sends a company list request. Works even when sync is turned off, so IT can test before switching on. */
export async function testTallyConnection(db: DB, cfgOverride?: TallyConfig): Promise<{ ok: boolean; message: string; companies: string[] }> {
  const cfg = cfgOverride ?? await loadTallyConfig(db);
  try {
    const t0 = Date.now();
    const reply = await (cfg.mode === "demo" ? simulateTally(db, companyListRequest()) : postXml(cfg.url, companyListRequest(), authHeaders(cfg), { retries: 0, timeoutMs: 15_000 }));
    const ms = Date.now() - t0;
    const err = exportError(reply);
    if (err) return { ok: false, message: `Tally answered with an error: ${err}`, companies: [] };
    const companies = parseCompanies(reply);
    const where = cfg.mode === "demo" ? "the demo Tally" : "Tally";
    if (!companies.length) return { ok: false, message: `Connected to ${where} in ${ms} ms, but no company is open. Open the company in Tally`, companies };
    if (cfg.company && !companies.some((c) => lc(c) === lc(cfg.company))) {
      return { ok: false, message: `Connected to ${where} in ${ms} ms, but "${cfg.company}" is not open. Open companies: ${companies.join(", ")}`, companies };
    }
    return { ok: true, message: `Connected to ${where} in ${ms} ms. Open companies: ${companies.join(", ")}`, companies };
  } catch (e) {
    return { ok: false, message: e instanceof TallyConnectionError ? e.message : "Could not reach Tally", companies: [] };
  }
}

/** Latest real runs for the page (previews are left out). */
export async function recentRuns(db: DB, limit = 20) {
  return db.select().from(tallySyncRuns).where(ne(tallySyncRuns.trigger, "preview"))
    .orderBy(desc(tallySyncRuns.startedAt), desc(tallySyncRuns.id)).limit(limit);
}

/** The newest preview, if any. */
export async function latestPreview(db: DB) {
  const [r] = await db.select().from(tallySyncRuns).where(eq(tallySyncRuns.trigger, "preview"))
    .orderBy(desc(tallySyncRuns.startedAt), desc(tallySyncRuns.id)).limit(1);
  return r ?? null;
}
