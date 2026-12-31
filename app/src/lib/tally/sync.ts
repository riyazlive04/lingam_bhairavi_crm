/**
 * Tally sync engine. Maintainer: Sirah Digital.
 *
 * One run:
 *   1. Push masters (customers, vendors, optional stock items), then vouchers (sales, purchases, credit notes,
 *      debit notes, receipts, payments) dated on or after the configured start date. Each record's XML is hashed
 *      and compared with tally_links.hash, so unchanged records are skipped. A bad record is logged and the run goes on.
 *   2. Pull Receipt vouchers that the accounts team entered directly in Tally, match them to CRM invoices
 *      (bill-wise reference, else the narration) and record them as payments (rule 6). Idempotent: each pulled
 *      voucher is remembered in tally_links (entity "payment") by its Tally GUID.
 *   3. Read Sundry Debtors closing balances for the reconciliation table.
 *   4. Write a tally_sync_runs row with counts, per-record errors and a summary.
 *
 * v6: step 2 is now the Tally to CRM import (lib/tally/import.ts): masters and every voucher from the books-from
 *   date, matched by number and Tally GUID, so nothing is copied twice. Records that came from Tally are never sent back.
 *
 * Safety (promised in the 2 Dec 2026 review: "back up before any operation"):
 *   - Backup: before a real run sends anything, it reads the Sundry Debtors balances from Tally and keeps them with
 *     the run, together with the previous link of every record it changes and the state of every invoice a pulled
 *     receipt marks paid (counts.snapshot). If that backup cannot be taken, nothing is sent.
 *   - Preview (trigger "preview"): builds and checks every record exactly like a real run but sends nothing and
 *     writes nothing except its own tally_sync_runs row with the plan (counts.plan). Receipts are read from Tally
 *     (read only) and matched, but not recorded. Previews are kept out of the run history.
 *
 * Transport: demo mode calls the simulator in-process (same code as /api/integrations/tally-sim);
 * live mode POSTs to the configured URL with a timeout and retries.
 */
import { companyPrefix, parseCompany, type CompanyKey } from "@/lib/companies";
import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, ne } from "drizzle-orm";
import type { DB } from "@/db";
import {
  customers, items, payments, purchaseInvoiceLines, purchaseInvoices, purchaseReturnLines, purchaseReturns, salesInvoiceLines,
  salesInvoices, salesReturnLines, salesReturns, tallyLinks, tallySyncRuns, vendors,
} from "@/db/schema";
import { audit } from "@/lib/audit";
import { getCompany, invoiceStatusFor, receiptNumber } from "@/lib/billing";
import { financialYear, money, round2 } from "@/lib/format";
import { authHeaders, loadTallyConfig, type TallyConfig } from "./config";
import { simulateTally } from "./simulator";
import { relayTransport } from "./agent";
import { runImport } from "./import";
import {
  buildCashVoucher, buildTradeVoucher, companyListRequest, exportError, importEnvelope, isValidGstin, ledgerBalancesExportRequest,
  ledgerMasterXml, matchReceipt, parseCompanies, parseImportResponse, parseLedgerBalances,
  stockItemXml, voucherBalance, voucherXml, type BuildOptions, type CashDoc, type DocLine, type OpenInvoiceRef, type TallyAction,
  type TallyReceipt, type TradeDoc, type VoucherModel,
} from "./xml";

// ================================================================ types

/** cron (daily 8:00) | manual (Sync now) | preview | auto (v6: scheduled by the Tally Connector) */
export type SyncTrigger = "cron" | "manual" | "preview" | "auto";

/** One entry of tally_sync_runs.errors. `level` warning does not make the run partial. */
export type SyncRecordError = { entityType: string; entityId: number | null; label: string; message: string; level: "error" | "warning" };

/** One thing a preview found that a real sync would do. */
export type PlannedRecord = {
  entityType: string; entityId: number | null; label: string;
  /** create: new in Tally; alter: changed since the last sync; apply_receipt: a Tally receipt that would mark a CRM invoice paid; import (v6): a Tally record that would be copied into the CRM */
  action: "create" | "alter" | "apply_receipt" | "import";
  amount?: number;
  detail?: string;
};

/** Previous link of a record this run changed in Tally (null when it was new). */
export type ChangedRecord = {
  entityType: string; entityId: number; label: string; action: "create" | "alter";
  before: { tallyName: string | null; tallyVoucherNo: string | null; hash: string | null; lastSyncedAt: string } | null;
};

/** Backup kept with every real run, taken before anything is sent. */
export type SyncSnapshot = {
  takenAt: string;
  /** Sundry Debtors closing balances in Tally before this run sent anything (Tally sign: debit negative) */
  tallyBalances: { ledger: string; closing: number }[];
  /** number of CRM-to-Tally links before the run */
  linksBefore: number;
  changed: ChangedRecord[];
  /** invoices a pulled Tally receipt changed, as they were before */
  invoicesBefore: { id: number; number: string; status: string; paidAmount: number; paymentId: number }[];
  /** true when the lists were cut at SNAPSHOT_CAP entries */
  truncated?: boolean;
};

export const PLAN_CAP = 1000;
export const SNAPSHOT_CAP = 5000;
/** previews kept; older ones are deleted */
export const PREVIEWS_KEPT = 10;

/**
 * v10 (meeting 31 Dec 2026): a CRM sales invoice matched to a Tally voucher (by number, or linked earlier) whose Tally
 * party is a different customer. Flag only: nothing is renamed or re-pointed; the owner fixes the customer in the CRM.
 */
export type CustomerMismatch = {
  invoiceId: number; invoiceNo: string; company: CompanyKey;
  customerId: number; customerName: string; customerGstin: string | null;
  tallyParty: string; tallyGstin: string | null;
};
/** v10: a Tally customer with no exact CRM match that looks like a CRM customer (same GSTIN, or a similar name without GSTIN). */
export type PossibleDuplicate = {
  tallyName: string; tallyGstin: string | null;
  customerId: number; customerName: string; customerGstin: string | null;
  reason: "gstin" | "name"; score: number;
  /** the CRM customer this run created for the Tally ledger (existing behaviour); null in a preview */
  createdId: number | null;
};
/**
 * v10 (meeting 31 Dec 2026, "the same case applies to Vendor as well"): a CRM purchase bill with the supplier invoice
 * number of a Tally purchase voucher (or linked to one earlier) whose CRM vendor is not the Tally party. Flag only.
 */
export type VendorMismatch = {
  purchaseId: number; invoiceNo: string; company: CompanyKey;
  vendorId: number; vendorName: string; vendorGstin: string | null;
  tallyParty: string; tallyGstin: string | null;
};
/** v10: a Tally supplier (Sundry Creditors) with no exact CRM match that looks like a CRM vendor. Flag only. */
export type PossibleVendorDuplicate = {
  tallyName: string; tallyGstin: string | null;
  vendorId: number; vendorName: string; vendorGstin: string | null;
  reason: "gstin" | "name"; score: number;
  /** the CRM vendor this run created for the Tally ledger (existing behaviour); null in a preview */
  createdId: number | null;
};
/** most customer (and vendor) checks kept with one run, per list (the totals count all) */
export const CHECKS_CAP = 300;

export type SyncCounts = {
  pushed: Record<string, number>;
  skipped: number;
  failed: number;
  pulled: { receipts: number; applied: number; amount: number; alreadyIn: number; unmatched: number };
  /** v6 Tally to CRM import: records copied into the CRM by kind (customers, vendors, items, sales, ...), plus matched / alreadyIn */
  imported?: Record<string, number>;
  /** v6: true while the first full import of Tally's history is still going */
  importPending?: boolean;
  /** v6: at least one voucher window was read in full this run (a run that stopped early may continue straight away) */
  importAdvanced?: boolean;
  /** v6: Tally did not pass on a voucher window in time; the next run asks for importWindowDays days at a time */
  importRetry?: boolean;
  importWindowDays?: number;
  warnings: number;
  /** Tally Sundry Debtors closing balances at the end of the run (Tally sign: debit negative) */
  balances?: { asOf: string; rows: { ledger: string; closing: number }[] } | null;
  /** true when the time budget ran out and some records wait for the next run */
  stoppedEarly?: boolean;
  /** preview runs: nothing was sent; `pushed` and `pulled` are what a real run would do */
  preview?: boolean;
  plan?: PlannedRecord[];
  /** total planned records (plan is cut at PLAN_CAP) */
  planTotal?: number;
  /** real runs: the backup taken before sending */
  snapshot?: SyncSnapshot | null;
  /** v10: invoices whose CRM customer is not the Tally party (cut at CHECKS_CAP; the total counts all) */
  customerMismatches?: CustomerMismatch[];
  customerMismatchTotal?: number;
  /** v10: Tally customers that look like an existing CRM customer (cut at CHECKS_CAP) */
  possibleDuplicates?: PossibleDuplicate[];
  possibleDuplicateTotal?: number;
  /** v10: purchase bills whose CRM vendor is not the Tally party (cut at CHECKS_CAP) */
  vendorMismatches?: VendorMismatch[];
  vendorMismatchTotal?: number;
  /** v10: Tally suppliers that look like an existing CRM vendor (cut at CHECKS_CAP) */
  possibleVendorDuplicates?: PossibleVendorDuplicate[];
  possibleVendorDuplicateTotal?: number;
};

export type SyncResult = { runId: number; status: "ok" | "partial" | "error"; summary: string; counts: SyncCounts; errors: SyncRecordError[] };

export type Transport = (xml: string) => Promise<string>;

/** Connection-level failure (cannot reach Tally, refused login). Stops the run. */
export class TallyConnectionError extends Error {}

/** An Import Data request writes to Tally (masters or vouchers); everything else only reads. */
export const isImportRequest = (xml: string) => /<TALLYREQUEST>\s*Import/i.test(xml);

export const ENTITY_LABEL: Record<string, string> = {
  customer: "Customer", vendor: "Vendor", item: "Stock item", sales_invoice: "Sales invoice", purchase_invoice: "Purchase bill",
  payment: "Payment", sales_return: "Credit note", purchase_return: "Debit note", tally_receipt: "Tally receipt", connection: "Connection",
  balances: "Balances", tally_import: "Import from Tally", opening_customer: "Opening balance", opening_vendor: "Opening balance",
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

export function transportFor(db: DB, cfg: TallyConfig): Transport {
  if (cfg.mode === "demo") return (xml) => simulateTally(db, xml);
  if (cfg.mode === "agent") return relayTransport(db);
  if (!cfg.url) return async () => { throw new TallyConnectionError("No Tally address is set"); };
  const headers = authHeaders(cfg);
  return (xml) => postXml(cfg.url, xml, headers);
}

// ================================================================ helpers

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const remoteId = (entity: string, id: number) => `LBE-CRM-${entity}-${id}`;
export const lc = (s: string | null | undefined) => String(s ?? "").trim().toLowerCase();

export type Link = typeof tallyLinks.$inferSelect;
/** v6: links of records that came FROM Tally have a hash starting with "pulled"; they are never sent back */
export const isPulledLink = (l: { hash: string | null } | undefined | null) => !!l?.hash?.startsWith("pulled");

async function upsertLink(db: DB, v: { entityType: string; entityId: number; tallyName?: string | null; tallyGuid?: string | null; tallyVoucherNo?: string | null; hash: string }) {
  const values = { ...v, lastSyncedAt: new Date() };
  await db.insert(tallyLinks).values(values)
    .onConflictDoUpdate({ target: [tallyLinks.entityType, tallyLinks.entityId], set: { tallyName: v.tallyName ?? null, tallyGuid: v.tallyGuid ?? null, tallyVoucherNo: v.tallyVoucherNo ?? null, hash: v.hash, lastSyncedAt: new Date() } });
}

/** Payment out number shown in Tally (payments out have no CRM sequence). */
export const paymentOutNumber = (p: { id: number; date: string; company?: string | null }) =>
  `${companyPrefix("LBE/PAY", parseCompany(p.company))}/${financialYear(p.date)}/${String(p.id).padStart(4, "0")}`;

// ================================================================ the run

export type Ctx = {
  /** v7: the CRM company this pass works for; cfg.company is that company's name in Tally */
  crmCompany: CompanyKey;
  db: DB; cfg: TallyConfig; send: Transport; opts: BuildOptions; deadline: number;
  links: Map<string, Link>;
  counts: SyncCounts; errors: SyncRecordError[];
  /** party keys ("customer:12") whose master failed in this run, so their vouchers are skipped */
  failedParties: Set<string>;
  /** preview: build and check everything, send and write nothing */
  dryRun: boolean;
  plan: PlannedRecord[];
  /** real runs only */
  snapshot: SyncSnapshot | null;
};

export function planned(ctx: Ctx, p: PlannedRecord) {
  ctx.counts.planTotal = (ctx.counts.planTotal ?? 0) + 1;
  if (ctx.plan.length < PLAN_CAP) ctx.plan.push(p);
}

export function remember<T>(ctx: Ctx, list: T[], entry: T) {
  if (list.length < SNAPSHOT_CAP) list.push(entry);
  else if (ctx.snapshot) ctx.snapshot.truncated = true;
}

export const linkKey = (t: string, id: number) => `${t}:${id}`;

export function fail(ctx: Ctx, entityType: string, entityId: number | null, label: string, message: string, level: "error" | "warning" = "error") {
  ctx.errors.push({ entityType, entityId, label, message: message.slice(0, 500), level });
  if (level === "error") ctx.counts.failed++; else ctx.counts.warnings++;
}

/** Sends one record if its XML changed since the last push. Returns true when Tally accepted it (or it was unchanged). */
async function pushOne(ctx: Ctx, rec: { entityType: string; entityId: number; label: string; report: "All Masters" | "Vouchers"; build: (action: TallyAction) => string; tallyName?: string; voucherNo?: string; countKey: string }): Promise<boolean> {
  const key = linkKey(rec.entityType, rec.entityId);
  const link = ctx.links.get(key);
  // v6: it came from Tally, so Tally already has it (2-way sync never sends it back)
  if (isPulledLink(link)) return true;
  let body: string;
  try {
    body = rec.build("Create");
  } catch (e) {
    fail(ctx, rec.entityType, rec.entityId, rec.label, e instanceof Error ? e.message : "Could not build the Tally entry");
    return false;
  }
  const hash = sha(`${rec.report}|${ctx.cfg.company}|${body}`);
  if (link?.hash === hash) { ctx.counts.skipped++; return true; }
  const action: TallyAction = link?.hash ? "Alter" : "Create";
  if (ctx.dryRun) {
    planned(ctx, { entityType: rec.entityType, entityId: rec.entityId, label: rec.label, action: action === "Create" ? "create" : "alter" });
    ctx.counts.pushed[rec.countKey] = (ctx.counts.pushed[rec.countKey] ?? 0) + 1;
    return true;
  }
  if (Date.now() > ctx.deadline) { ctx.counts.stoppedEarly = true; return false; }
  const xml = importEnvelope(rec.report, ctx.cfg.company, action === "Create" ? body : rec.build("Alter"));
  let r = parseImportResponse(await ctx.send(xml)); // TallyConnectionError bubbles up and stops the run
  // the ledger or voucher may already be in Tally (entered by hand before the CRM was connected): alter it instead
  if (!r.ok && action === "Create" && r.messages.some((m) => /already exists|duplicate/i.test(m))) {
    r = parseImportResponse(await ctx.send(importEnvelope(rec.report, ctx.cfg.company, rec.build("Alter"))));
  }
  if (!r.ok) {
    fail(ctx, rec.entityType, rec.entityId, rec.label, r.messages.join("; ") || `Tally reported ${r.errors} error(s)`);
    return false;
  }
  await upsertLink(ctx.db, { entityType: rec.entityType, entityId: rec.entityId, tallyName: rec.tallyName ?? null, tallyGuid: rec.voucherNo ? remoteId(rec.entityType, rec.entityId) : null, tallyVoucherNo: rec.voucherNo ?? null, hash });
  if (ctx.snapshot) {
    remember(ctx, ctx.snapshot.changed, {
      entityType: rec.entityType, entityId: rec.entityId, label: rec.label, action: action === "Create" ? "create" : "alter",
      before: link ? { tallyName: link.tallyName, tallyVoucherNo: link.tallyVoucherNo, hash: link.hash, lastSyncedAt: new Date(link.lastSyncedAt).toISOString() } : null,
    });
  }
  ctx.links.set(key, { ...(link ?? { id: 0, entityType: rec.entityType, entityId: rec.entityId, tallyGuid: null }), tallyName: rec.tallyName ?? null, tallyVoucherNo: rec.voucherNo ?? null, hash, lastSyncedAt: new Date() } as Link);
  ctx.counts.pushed[rec.countKey] = (ctx.counts.pushed[rec.countKey] ?? 0) + 1;
  return true;
}

async function pushVoucher(ctx: Ctx, entityType: string, entityId: number, label: string, countKey: string, party: { key: string }, model: () => VoucherModel) {
  if (ctx.failedParties.has(party.key)) {
    fail(ctx, entityType, entityId, label, "Skipped: the party ledger could not be created in Tally in this run. Fix that error first");
    return;
  }
  let v: VoucherModel;
  try { v = model(); } catch (e) { fail(ctx, entityType, entityId, label, e instanceof Error ? e.message : "Could not build the voucher"); return; }
  if (Math.abs(voucherBalance(v)) > 0.005) { fail(ctx, entityType, entityId, label, `Voucher does not balance (difference ${money(voucherBalance(v))})`); return; }
  await pushOne(ctx, { entityType, entityId, label, report: "Vouchers", build: (a) => voucherXml(v, a), voucherNo: v.number, countKey });
}

export async function runTallySync(db: DB, o: { trigger: SyncTrigger; userId?: number | null; transport?: Transport; budgetMs?: number }): Promise<SyncResult> {
  const cfg = await loadTallyConfig(db);
  const started = Date.now();
  const dryRun = o.trigger === "preview";
  const [run] = await db.insert(tallySyncRuns).values({ trigger: o.trigger, status: "ok", counts: {}, errors: [], summary: dryRun ? "Preview running" : "Running" }).returning({ id: tallySyncRuns.id });
  const counts: SyncCounts = { pushed: {}, skipped: 0, failed: 0, pulled: { receipts: 0, applied: 0, amount: 0, alreadyIn: 0, unmatched: 0 }, warnings: 0, balances: null };
  if (dryRun) { counts.preview = true; counts.planTotal = 0; } else counts.snapshot = null;
  const errors: SyncRecordError[] = [];
  const plan: PlannedRecord[] = [];
  let fatal: string | null = null;
  try {
    // a preview sends nothing, so it may run before sync is switched on (to check the data first)
    if (!cfg.enabled && !dryRun) throw new TallyConnectionError("Tally sync is turned off in the settings");
    const company = await getCompany(db);
    const ctx: Ctx = {
      crmCompany: "lbe", db, cfg, send: o.transport ?? transportFor(db, cfg),
      opts: { companyState: company.state || "Tamil Nadu", ledgers: cfg.ledgers, voucherTypes: cfg.voucherTypes, invoiceMode: cfg.invoiceMode },
      deadline: started + (o.budgetMs ?? 45_000),
      links: new Map((await db.select().from(tallyLinks)).map((l) => [linkKey(l.entityType, l.entityId), l])),
      counts, errors, failedParties: new Set(), dryRun, plan, snapshot: null,
    };
    if (!dryRun) {
      // backup first: if it cannot be taken, nothing is sent
      ctx.snapshot = await takeSnapshot(ctx);
      counts.snapshot = ctx.snapshot;
    }
    if (cfg.direction === "pull") {
      // v6 read-only: refuse to write to Tally, whatever else is ticked
      const send = ctx.send;
      ctx.send = (xml) => (isImportRequest(xml) ? Promise.reject(new TallyConnectionError("Tally to CRM only: the CRM never writes to Tally")) : send(xml));
    } else {
      await pushAll(ctx);
    }
    // v6: Tally to CRM import (masters, then every voucher from the books-from date, month by month).
    // It also brings in receipts; the older 45-day receipt pull runs only when no vouchers are imported.
    const P = cfg.pull;
    const vouchersIn = P.sales || P.purchases || P.receipts || P.payments || P.creditNotes || P.debitNotes;
    if (vouchersIn || P.customers || P.vendors || P.items || P.openingBalances) await runImport(ctx);
    // after a voucher window timed out, Tally may still be busy with it: skip the balances so the run ends inside Vercel's 60 s
    if (!dryRun && !counts.importRetry) await readBalances(ctx);
    // v7 two companies: Chakraa Fire's own Tally company, read into the Chakraa Fire books (Tally to CRM only:
    // nothing is ever sent to the Chakraa Fire company, whatever the direction setting says)
    if (cfg.chakraaCompany && !counts.stoppedEarly && !counts.importRetry && (vouchersIn || P.openingBalances)) {
      const chakraa = await getCompany(db, "chakraa");
      const send = ctx.send;
      const cctx: Ctx = {
        ...ctx, crmCompany: "chakraa", cfg: { ...cfg, company: cfg.chakraaCompany },
        opts: { ...ctx.opts, companyState: chakraa.state || ctx.opts.companyState },
        send: (xml) => (isImportRequest(xml) ? Promise.reject(new TallyConnectionError("The CRM never writes to the Chakraa Fire company in Tally")) : send(xml)),
      };
      await runImport(cctx);
    }
  } catch (e) {
    fatal = e instanceof TallyConnectionError ? e.message : "The sync stopped because of an unexpected error";
    if (!(e instanceof TallyConnectionError)) console.error("[tally] sync failed", e);
    errors.push({ entityType: "connection", entityId: null, label: "Connection", message: fatal, level: "error" });
  }
  const pushedTotal = Object.values(counts.pushed).reduce((s, n) => s + n, 0);
  const status: SyncResult["status"] = fatal ? (!dryRun && (pushedTotal || counts.pulled.applied || Object.values(counts.imported ?? {}).some((n) => n > 0)) ? "partial" : "error") : counts.failed ? "partial" : "ok";
  if (dryRun) counts.plan = plan;
  const summary = dryRun ? summarizePreview(counts, fatal) : summarize(counts, fatal);
  await db.update(tallySyncRuns).set({ finishedAt: new Date(), status, counts, errors, summary }).where(eq(tallySyncRuns.id, run.id));
  if (dryRun) await prunePreviews(db);
  if (o.userId) {
    await audit(db, o.userId, dryRun ? "preview" : "run", "tally_sync", run.id, dryRun
      ? { status, summary }
      : { status, summary, backup: counts.snapshot ? { balances: counts.snapshot.tallyBalances.length, changed: counts.snapshot.changed.length } : null });
  }
  return { runId: run.id, status, summary, counts, errors };
}

/** Reads what a real run is about to overwrite. Any failure stops the run before anything is sent. */
async function takeSnapshot(ctx: Ctx): Promise<SyncSnapshot> {
  const stop = (why: string) => new TallyConnectionError(`Could not take the backup from Tally, so nothing was sent. ${why}`);
  let reply: string;
  try {
    reply = await ctx.send(ledgerBalancesExportRequest(ctx.cfg.company, "Sundry Debtors"));
  } catch (e) {
    if (e instanceof TallyConnectionError) throw stop(e.message);
    throw e;
  }
  const err = exportError(reply);
  if (err) throw stop(`Tally answered: ${err}`);
  return {
    takenAt: new Date().toISOString(),
    tallyBalances: parseLedgerBalances(reply).map((b) => ({ ledger: b.name, closing: b.closing })),
    linksBefore: ctx.links.size,
    changed: [],
    invoicesBefore: [],
  };
}

async function prunePreviews(db: DB) {
  const old = await db.select({ id: tallySyncRuns.id }).from(tallySyncRuns).where(eq(tallySyncRuns.trigger, "preview"))
    .orderBy(desc(tallySyncRuns.startedAt), desc(tallySyncRuns.id)).offset(PREVIEWS_KEPT);
  if (old.length) await db.delete(tallySyncRuns).where(inArray(tallySyncRuns.id, old.map((r) => r.id)));
}

/** Words for counts.imported, e.g. "3 customers, 12 sales bills". */
export const IMPORT_LABEL: Record<string, string> = {
  customers: "customers", vendors: "vendors", items: "stock items", sales: "sales bills", purchases: "purchase bills",
  payments: "payments made", creditNotes: "credit notes", debitNotes: "debit notes", advances: "receipts kept as advances",
  openingBalances: "opening balances", updated: "updated", matched: "matched to CRM records",
};
export function importedText(c: Pick<SyncCounts, "imported">): string {
  return Object.entries(c.imported ?? {}).filter(([k, n]) => n > 0 && IMPORT_LABEL[k]).map(([k, n]) => `${n} ${IMPORT_LABEL[k]}`).join(", ");
}

export function summarizePreview(c: SyncCounts, fatal: string | null = null): string {
  const would = Object.entries(c.pushed).filter(([, n]) => n > 0);
  const total = would.reduce((s, [, n]) => s + n, 0);
  const parts: string[] = ["Preview only, nothing was sent to Tally"];
  if (fatal) parts.push(fatal);
  parts.push(total ? `A sync would send ${total} (${would.map(([k, n]) => `${n} ${k}`).join(", ")})` : "A sync would send nothing new");
  if (c.skipped) parts.push(`${c.skipped} unchanged`);
  const imp = importedText(c);
  if (imp) parts.push(`Would bring in from Tally: ${imp}`);
  if (c.pulled.applied) parts.push(`${c.pulled.applied} receipt${c.pulled.applied === 1 ? "" : "s"} from Tally would be applied (${money(c.pulled.amount)})`);
  if (c.pulled.unmatched) parts.push(`${c.pulled.unmatched} receipt${c.pulled.unmatched === 1 ? "" : "s"} would not match`);
  if (c.failed) parts.push(`${c.failed} record${c.failed === 1 ? "" : "s"} would fail`);
  parts.push(...checksText(c));
  if (c.importRetry) parts.push(`Tally could not pass on that many days of entries at once. Press Preview sync again: it now asks for ${windowText(c.importWindowDays)} at a time`);
  return parts.join(". ");
}

/** v10 customer and vendor checks for the run summary. */
export function checksText(c: Pick<SyncCounts,
  "customerMismatches" | "customerMismatchTotal" | "possibleDuplicates" | "possibleDuplicateTotal"
  | "vendorMismatches" | "vendorMismatchTotal" | "possibleVendorDuplicates" | "possibleVendorDuplicateTotal">): string[] {
  const out: string[] = [];
  const m = c.customerMismatchTotal ?? c.customerMismatches?.length ?? 0;
  const d = c.possibleDuplicateTotal ?? c.possibleDuplicates?.length ?? 0;
  const vm = c.vendorMismatchTotal ?? c.vendorMismatches?.length ?? 0;
  const vd = c.possibleVendorDuplicateTotal ?? c.possibleVendorDuplicates?.length ?? 0;
  if (m) out.push(`${m} invoice${m === 1 ? "" : "s"} with a customer name that differs from Tally`);
  if (d) out.push(`${d} possible duplicate customer${d === 1 ? "" : "s"}`);
  if (vm) out.push(`${vm} purchase bill${vm === 1 ? "" : "s"} with a vendor name that differs from Tally`);
  if (vd) out.push(`${vd} possible duplicate vendor${vd === 1 ? "" : "s"}`);
  return out;
}

const windowText = (n = 1) => `${n} day${n === 1 ? "" : "s"}`;

export function summarize(c: SyncCounts, fatal: string | null = null): string {
  const pushed = Object.entries(c.pushed).filter(([, n]) => n > 0);
  const total = pushed.reduce((s, [, n]) => s + n, 0);
  const parts: string[] = [];
  if (fatal) parts.push(fatal);
  parts.push(total ? `Sent ${total} to Tally (${pushed.map(([k, n]) => `${n} ${k}`).join(", ")})` : "Nothing new to send");
  if (c.skipped) parts.push(`${c.skipped} unchanged`);
  const imp = importedText(c);
  if (imp) parts.push(`Brought in from Tally: ${imp}`);
  if (c.pulled.applied) parts.push(`${c.pulled.applied} receipt${c.pulled.applied === 1 ? "" : "s"} from Tally applied (${money(c.pulled.amount)})`);
  if (c.pulled.unmatched) parts.push(`${c.pulled.unmatched} receipt${c.pulled.unmatched === 1 ? "" : "s"} not matched`);
  if (c.failed) parts.push(`${c.failed} error${c.failed === 1 ? "" : "s"}`);
  parts.push(...checksText(c));
  if (c.importRetry) parts.push(`Tally could not pass on that many days of entries at once, so the next run asks for ${windowText(c.importWindowDays)} at a time`);
  else if (c.stoppedEarly) parts.push("time limit reached, the rest goes in the next run");
  else if (c.importPending) parts.push("the import of older Tally entries continues in the next run");
  return parts.join(". ");
}

// ================================================================ push

async function pushAll(ctx: Ctx) {
  const { db, cfg } = ctx;
  const P = cfg.push;
  const from = cfg.startDate;

  // ---------------------------------------------------------- load documents in scope
  // v7: only this pass's company (Linga Bhairavi); Chakraa Fire documents are never sent to Tally
  const co = ctx.crmCompany;
  const [sInv, pInv, sRet, pRet, pays] = await Promise.all([
    P.sales ? db.select().from(salesInvoices).where(and(eq(salesInvoices.company, co), inArray(salesInvoices.status, ["issued", "partially_paid", "paid"]), gte(salesInvoices.invoiceDate, from))).orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id)) : [],
    P.purchases ? db.select().from(purchaseInvoices).where(and(eq(purchaseInvoices.company, co), eq(purchaseInvoices.status, "posted"), gte(purchaseInvoices.invoiceDate, from))).orderBy(asc(purchaseInvoices.invoiceDate), asc(purchaseInvoices.id)) : [],
    P.creditNotes ? db.select().from(salesReturns).where(and(eq(salesReturns.company, co), eq(salesReturns.status, "posted"), gte(salesReturns.date, from))).orderBy(asc(salesReturns.date), asc(salesReturns.id)) : [],
    P.debitNotes ? db.select().from(purchaseReturns).where(and(eq(purchaseReturns.company, co), eq(purchaseReturns.status, "posted"), gte(purchaseReturns.date, from))).orderBy(asc(purchaseReturns.date), asc(purchaseReturns.id)) : [],
    P.receipts || P.payments ? db.select().from(payments).where(and(eq(payments.company, co), gte(payments.date, from))).orderBy(asc(payments.date), asc(payments.id)) : [],
  ]);
  // receipts that came FROM Tally are never pushed back
  const pulledIds = new Set([...ctx.links.values()].filter((l) => l.entityType === "payment" && isPulledLink(l)).map((l) => l.entityId));
  const payIn = P.receipts ? pays.filter((p) => p.direction === "in" && !pulledIds.has(p.id)) : [];
  const payOut = P.payments ? pays.filter((p) => p.direction === "out" && !pulledIds.has(p.id)) : [];

  const [allCustomers, allVendors] = await Promise.all([db.select().from(customers), db.select().from(vendors)]);
  const custById = new Map(allCustomers.map((c) => [c.id, c]));
  const vendById = new Map(allVendors.map((v) => [v.id, v]));
  const customerLedger = (id: number) => {
    const c = custById.get(id);
    const l = ctx.links.get(linkKey("customer", id));
    return ((P.customers && !isPulledLink(l)) ? c?.name : l?.tallyName || c?.name) ?? `Customer ${id}`;
  };
  const customerNames = new Set(allCustomers.map((c) => lc(c.name)));
  const vendorLedger = (id: number) => {
    const v = vendById.get(id);
    const l = ctx.links.get(linkKey("vendor", id));
    if (isPulledLink(l) && l?.tallyName) return l.tallyName;
    const base = (P.vendors ? v?.name : l?.tallyName || v?.name) ?? `Vendor ${id}`;
    // Tally ledger names are unique across groups: a party that is both customer and vendor gets a suffix
    return customerNames.has(lc(base)) ? `${base} (Supplier)` : base;
  };

  // ---------------------------------------------------------- masters
  if (P.customers) {
    const wanted = new Set<number>([...allCustomers.filter((c) => c.active).map((c) => c.id), ...sInv.map((i) => i.customerId), ...sRet.map((r) => r.customerId), ...payIn.map((p) => p.customerId ?? 0)]);
    for (const c of allCustomers.filter((x) => wanted.has(x.id))) {
      const label = c.name;
      if (c.gstin && !isValidGstin(c.gstin)) {
        fail(ctx, "customer", c.id, label, `GSTIN "${c.gstin}" is not valid. Fix it on the customer, or clear it if the customer is not registered`);
        ctx.failedParties.add(linkKey("customer", c.id));
        continue;
      }
      const name = customerLedger(c.id);
      const prev = ctx.links.get(linkKey("customer", c.id))?.tallyName;
      const ok = await pushOne(ctx, {
        entityType: "customer", entityId: c.id, label, report: "All Masters", tallyName: name, countKey: "customers",
        build: (a) => ledgerMasterXml({ kind: "customer", name, previousName: prev && prev !== name ? prev : null, gstin: c.gstin, state: c.state, address: c.address, city: c.city, phone: c.phone, email: c.email, contactPerson: c.contactPerson, creditDays: c.paymentTermsDays }, ctx.opts.companyState, a),
      });
      if (!ok) ctx.failedParties.add(linkKey("customer", c.id));
    }
  }
  if (P.vendors) {
    const wanted = new Set<number>([...allVendors.filter((v) => v.active).map((v) => v.id), ...pInv.map((i) => i.vendorId), ...pRet.map((r) => r.vendorId), ...payOut.map((p) => p.vendorId ?? 0)]);
    for (const v of allVendors.filter((x) => wanted.has(x.id))) {
      if (v.gstin && !isValidGstin(v.gstin)) {
        fail(ctx, "vendor", v.id, v.name, `GSTIN "${v.gstin}" is not valid. Fix it on the vendor`);
        ctx.failedParties.add(linkKey("vendor", v.id));
        continue;
      }
      const name = vendorLedger(v.id);
      const prev = ctx.links.get(linkKey("vendor", v.id))?.tallyName;
      const ok = await pushOne(ctx, {
        entityType: "vendor", entityId: v.id, label: v.name, report: "All Masters", tallyName: name, countKey: "vendors",
        build: (a) => ledgerMasterXml({ kind: "vendor", name, previousName: prev && prev !== name ? prev : null, gstin: v.gstin, state: null, address: v.address, city: v.city, phone: v.phone, email: v.email, contactPerson: v.contactPerson, creditDays: v.paymentTermsDays }, ctx.opts.companyState, a),
      });
      if (!ok) ctx.failedParties.add(linkKey("vendor", v.id));
    }
  }

  // ---------------------------------------------------------- lines and stock item names
  const [sLines, pLines, srLines, prLines] = await Promise.all([
    sInv.length ? db.select().from(salesInvoiceLines).where(inArray(salesInvoiceLines.invoiceId, sInv.map((i) => i.id))).orderBy(asc(salesInvoiceLines.id)) : [],
    pInv.length ? db.select().from(purchaseInvoiceLines).where(inArray(purchaseInvoiceLines.invoiceId, pInv.map((i) => i.id))).orderBy(asc(purchaseInvoiceLines.id)) : [],
    sRet.length ? db.select().from(salesReturnLines).where(inArray(salesReturnLines.returnId, sRet.map((r) => r.id))).orderBy(asc(salesReturnLines.id)) : [],
    pRet.length ? db.select().from(purchaseReturnLines).where(inArray(purchaseReturnLines.returnId, pRet.map((r) => r.id))).orderBy(asc(purchaseReturnLines.id)) : [],
  ]);
  const itemIds = [...new Set([...sLines, ...pLines, ...srLines, ...prLines].map((l) => l.itemId).filter((x): x is number => !!x))];
  const itemRows = itemIds.length ? await db.select({ id: items.id, code: items.code, name: items.name, uom: items.uom, hsn: items.hsn, gstRate: items.gstRate }).from(items).where(inArray(items.id, itemIds)) : [];
  const nameCount = new Map<string, number>();
  for (const i of itemRows) nameCount.set(lc(i.name), (nameCount.get(lc(i.name)) ?? 0) + 1);
  const itemById = new Map(itemRows.map((i) => [i.id, { ...i, tallyName: (nameCount.get(lc(i.name)) ?? 0) > 1 ? `${i.name} (${i.code})` : i.name }]));
  // v9: an item with no HSN in the item master goes to Tally with the HSN typed on its newest sales line
  const lineHsnOfItem = new Map<number, string>();
  for (const l of sLines) if (l.itemId && l.hsn) lineHsnOfItem.set(l.itemId, l.hsn);

  if (P.stockItems) {
    for (const i of itemById.values()) {
      const prev = ctx.links.get(linkKey("item", i.id))?.tallyName;
      await pushOne(ctx, {
        entityType: "item", entityId: i.id, label: i.name, report: "All Masters", tallyName: i.tallyName, countKey: "stock items",
        build: (a) => stockItemXml({ name: i.tallyName, previousName: prev && prev !== i.tallyName ? prev : null, uom: i.uom, hsn: i.hsn || lineHsnOfItem.get(i.id) || null, gstRate: i.gstRate }, a),
      });
    }
  }
  const docLine = (l: { itemId: number | null; description?: string | null; qty: number; rate: number; amount: number; gstRate: number; hsn?: string | null }): DocLine => {
    const it = l.itemId ? itemById.get(l.itemId) : undefined;
    return {
      item: it?.tallyName ?? null, description: l.description || it?.name || "Item", qty: Number(l.qty), uom: it?.uom ?? "Nos", rate: Number(l.rate), amount: Number(l.amount), gstRate: Number(l.gstRate),
      hsn: l.hsn || null, // v9: sales lines
    };
  };
  const group = <T extends { [k: string]: unknown }>(rows: T[], key: keyof T) => {
    const m = new Map<number, T[]>();
    for (const r of rows) { const k = Number(r[key]); m.set(k, [...(m.get(k) ?? []), r]); }
    return m;
  };
  const sLinesBy = group(sLines, "invoiceId"), pLinesBy = group(pLines, "invoiceId"), srLinesBy = group(srLines, "returnId"), prLinesBy = group(prLines, "returnId");
  const trade = (d: Omit<TradeDoc, "lines"> & { lines: DocLine[] }) => () => buildTradeVoucher(d, ctx.opts);

  // ---------------------------------------------------------- vouchers
  for (const inv of sInv) {
    const c = custById.get(inv.customerId);
    await pushVoucher(ctx, "sales_invoice", inv.id, inv.number, "sales", { key: linkKey("customer", inv.customerId) }, trade({
      kind: "sales", remoteId: remoteId("sales_invoice", inv.id), number: inv.number, date: inv.invoiceDate, partyLedger: customerLedger(inv.customerId),
      partyGstin: c?.gstin, partyState: c?.state, subtotal: inv.subtotal, taxAmount: inv.taxAmount, total: inv.total,
      lines: (sLinesBy.get(inv.id) ?? []).map(docLine), notes: null, noGst: inv.docType === "bill_of_supply",
    }));
  }
  for (const pi of pInv) {
    const v = vendById.get(pi.vendorId);
    const label = `${pi.invoiceNo} (${v?.name ?? "vendor"})`;
    if (Number(pi.taxAmount) > 0 && !v?.gstin) {
      fail(ctx, "purchase_invoice", pi.id, label, `Missing GSTIN: ${v?.name ?? "the vendor"} has no GSTIN, so the input GST on this bill cannot be claimed in Tally. Add the GSTIN on the vendor`);
      continue;
    }
    await pushVoucher(ctx, "purchase_invoice", pi.id, label, "purchases", { key: linkKey("vendor", pi.vendorId) }, trade({
      kind: "purchase", remoteId: remoteId("purchase_invoice", pi.id), number: pi.invoiceNo, reference: pi.invoiceNo, date: pi.invoiceDate,
      partyLedger: vendorLedger(pi.vendorId), partyGstin: v?.gstin, partyState: null, subtotal: pi.subtotal, taxAmount: pi.taxAmount, total: pi.total,
      lines: (pLinesBy.get(pi.id) ?? []).map(docLine), notes: pi.notes,
    }));
  }
  const invNo = new Map<number, string>();
  const invNoGst = new Set<number>();
  const crIds = sRet.map((r) => r.salesInvoiceId).filter((x): x is number => !!x);
  if (crIds.length) for (const r of await db.select({ id: salesInvoices.id, number: salesInvoices.number, docType: salesInvoices.docType }).from(salesInvoices).where(inArray(salesInvoices.id, crIds))) {
    invNo.set(r.id, r.number);
    if (r.docType === "bill_of_supply") invNoGst.add(r.id);
  }
  for (const r of sRet) {
    const c = custById.get(r.customerId);
    await pushVoucher(ctx, "sales_return", r.id, r.number, "credit notes", { key: linkKey("customer", r.customerId) }, trade({
      kind: "credit_note", remoteId: remoteId("sales_return", r.id), number: r.number, date: r.date, partyLedger: customerLedger(r.customerId),
      partyGstin: c?.gstin, partyState: c?.state, reference: r.salesInvoiceId ? invNo.get(r.salesInvoiceId) ?? null : null,
      subtotal: r.subtotal, taxAmount: r.taxAmount, total: r.total, lines: (srLinesBy.get(r.id) ?? []).map(docLine), notes: r.notes,
      noGst: !!r.salesInvoiceId && invNoGst.has(r.salesInvoiceId),
    }));
  }
  const billNo = new Map<number, string>();
  const billIds = [...pRet.map((r) => r.purchaseInvoiceId), ...payOut.map((p) => p.purchaseInvoiceId)].filter((x): x is number => !!x);
  if (billIds.length) for (const b of await db.select({ id: purchaseInvoices.id, invoiceNo: purchaseInvoices.invoiceNo }).from(purchaseInvoices).where(inArray(purchaseInvoices.id, billIds))) billNo.set(b.id, b.invoiceNo);
  for (const r of pRet) {
    const v = vendById.get(r.vendorId);
    await pushVoucher(ctx, "purchase_return", r.id, r.number, "debit notes", { key: linkKey("vendor", r.vendorId) }, trade({
      kind: "debit_note", remoteId: remoteId("purchase_return", r.id), number: r.number, date: r.date, partyLedger: vendorLedger(r.vendorId),
      partyGstin: v?.gstin, partyState: null, reference: r.purchaseInvoiceId ? billNo.get(r.purchaseInvoiceId) ?? null : null,
      subtotal: r.subtotal, taxAmount: r.taxAmount, total: r.total, lines: (prLinesBy.get(r.id) ?? []).map(docLine), notes: r.reason,
    }));
  }

  // receipts (payments in, including advances) and payments out
  const sNo = new Map(sInv.map((i) => [i.id, { number: i.number, customerId: i.customerId }]));
  const missingInv = payIn.map((p) => p.salesInvoiceId).filter((x): x is number => !!x && !sNo.has(x));
  if (missingInv.length) for (const r of await db.select({ id: salesInvoices.id, number: salesInvoices.number, customerId: salesInvoices.customerId }).from(salesInvoices).where(inArray(salesInvoices.id, missingInv))) sNo.set(r.id, { number: r.number, customerId: r.customerId });
  for (const p of payIn) {
    const inv = p.salesInvoiceId ? sNo.get(p.salesInvoiceId) : undefined;
    const customerId = p.customerId ?? inv?.customerId;
    const number = receiptNumber({ id: p.id, date: p.date });
    if (!customerId) { fail(ctx, "payment", p.id, number, "Receipt has no customer"); continue; }
    const doc: CashDoc = {
      kind: "receipt", remoteId: remoteId("payment", p.id), number, date: p.date, partyLedger: customerLedger(customerId), amount: p.amount, mode: p.mode,
      reference: p.reference, narration: p.notes,
      bills: inv ? [{ name: inv.number, type: "Agst Ref", amount: p.amount }] : p.isAdvance ? [{ name: number, type: "Advance", amount: p.amount }] : [],
    };
    await pushVoucher(ctx, "payment", p.id, number, "receipts", { key: linkKey("customer", customerId) }, () => buildCashVoucher(doc, ctx.opts));
  }
  for (const p of payOut) {
    const number = paymentOutNumber(p);
    if (!p.vendorId) { fail(ctx, "payment", p.id, number, "Payment has no vendor"); continue; }
    const bill = p.purchaseInvoiceId ? billNo.get(p.purchaseInvoiceId) : undefined;
    const doc: CashDoc = {
      kind: "payment", remoteId: remoteId("payment", p.id), number, date: p.date, partyLedger: vendorLedger(p.vendorId), amount: p.amount, mode: p.mode,
      reference: p.reference, narration: p.notes, bills: bill ? [{ name: bill, type: "Agst Ref", amount: p.amount }] : [],
    };
    await pushVoucher(ctx, "payment", p.id, number, "payments", { key: linkKey("vendor", p.vendorId) }, () => buildCashVoucher(doc, ctx.opts));
  }
}

// ================================================================ pull receipts

/**
 * Records Tally receipts as CRM payments. Each receipt is matched to open CRM invoices by its bill-wise reference,
 * else an invoice number in the narration. With `onAccount` (the full Tally import), a receipt without a usable
 * reference settles the party's oldest open bills first, as Tally does, and anything left over is kept as an advance.
 */
export async function applyReceipts(ctx: Ctx, receipts: TallyReceipt[], o: { onAccount?: boolean } = {}) {
  const { db } = ctx;
  ctx.counts.pulled.receipts += receipts.length;
  if (!receipts.length) return;

  const known = await db.select({ guid: tallyLinks.tallyGuid, no: tallyLinks.tallyVoucherNo, hash: tallyLinks.hash }).from(tallyLinks)
    .where(and(eq(tallyLinks.entityType, "payment"), isNotNull(tallyLinks.tallyGuid)));
  const seenGuids = new Set(known.map((k) => k.guid ?? ""));
  const ourReceiptNos = new Set(known.filter((k) => !isPulledLink(k)).map((k) => lc(k.no)));

  const open = await db.select({ id: salesInvoices.id, number: salesInvoices.number, customerId: salesInvoices.customerId, total: salesInvoices.total, paidAmount: salesInvoices.paidAmount, status: salesInvoices.status })
    .from(salesInvoices).where(and(eq(salesInvoices.company, ctx.crmCompany), inArray(salesInvoices.status, ["issued", "partially_paid"]))).orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id));
  const custIds = [...new Set(open.map((i) => i.customerId))];
  const [cs, cl] = o.onAccount ? await Promise.all([
    db.select({ id: customers.id, name: customers.name }).from(customers),
    db.select({ id: tallyLinks.entityId, name: tallyLinks.tallyName }).from(tallyLinks).where(eq(tallyLinks.entityType, "customer")),
  ]) : custIds.length ? await Promise.all([
    db.select({ id: customers.id, name: customers.name }).from(customers).where(inArray(customers.id, custIds)),
    db.select({ id: tallyLinks.entityId, name: tallyLinks.tallyName }).from(tallyLinks).where(and(eq(tallyLinks.entityType, "customer"), inArray(tallyLinks.entityId, custIds))),
  ]) : [[], []];
  const names = new Map<number, string[]>();
  for (const c of cs) names.set(c.id, [c.name]);
  for (const l of cl) if (l.name) names.set(l.id, [...(names.get(l.id) ?? []), l.name]);
  // ledger name -> customer (the Tally name wins over the CRM name)
  const customerByLedger = new Map<string, number>();
  for (const c of cs) if (!customerByLedger.has(lc(c.name))) customerByLedger.set(lc(c.name), c.id);
  for (const l of cl) if (l.name) customerByLedger.set(lc(l.name), l.id);
  const refs: OpenInvoiceRef[] = open.map((i) => ({ id: i.id, number: i.number, outstanding: round2(Number(i.total) - Number(i.paidAmount)), partyNames: names.get(i.customerId) ?? [] }));

  for (const rc of receipts) {
    const label = `Receipt ${rc.number || "(no number)"} from ${rc.party || "unknown party"}`;
    if (seenGuids.has(rc.guid) || rc.guid.startsWith("LBE-CRM-") || (rc.number && ourReceiptNos.has(lc(rc.number)))) { ctx.counts.pulled.alreadyIn++; continue; }
    if (!rc.date || rc.amount <= 0) { fail(ctx, "tally_receipt", null, label, "Receipt has no date or amount", "warning"); continue; }
    const m = matchReceipt(rc, refs.filter((r) => r.outstanding > 0.005));
    const customerId = o.onAccount ? customerByLedger.get(lc(rc.party)) ?? null : null;
    const explicitAdvance = rc.bills.length > 0 && rc.bills.every((b) => /advance|on account/i.test(b.type));
    if (o.onAccount && customerId && !m.allocations.length && !m.partyMismatch.length && !explicitAdvance) {
      // no usable reference: the party's oldest open bills first
      let left = rc.amount;
      for (const r of refs) {
        if (left <= 0.005 || r.outstanding <= 0.005 || !r.partyNames.some((n) => lc(n) === lc(rc.party))) continue;
        const amt = round2(Math.min(left, r.outstanding));
        m.allocations.push({ invoiceId: r.id, number: r.number, amount: amt, via: "bill" });
        left = round2(left - amt);
      }
      m.unallocated = round2(left);
    }
    if (!m.allocations.length && o.onAccount && customerId) {
      await recordAdvance(ctx, rc, customerId, rc.amount);
      seenGuids.add(rc.guid);
      continue;
    }
    if (!m.allocations.length) {
      ctx.counts.pulled.unmatched++;
      fail(ctx, "tally_receipt", null, label, m.partyMismatch.length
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
      if (m.unallocated > 0.5 && o.onAccount && customerId) await recordAdvance(ctx, rc, customerId, m.unallocated);
      else if (m.unallocated > 0.5) fail(ctx, "tally_receipt", null, label, `${money(m.unallocated)} of this receipt is more than the open invoices it mentions. The rest would not be recorded`, "warning");
      continue;
    }
    const before: SyncSnapshot["invoicesBefore"] = [];
    const applied = await db.transaction(async (tx) => {
      const ids: number[] = [];
      for (const a of m.allocations) {
        const [inv] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, a.invoiceId));
        if (!inv || !["issued", "partially_paid"].includes(inv.status)) continue;
        const amt = round2(Math.min(a.amount, Number(inv.total) - Number(inv.paidAmount)));
        if (amt <= 0) continue;
        const [p] = await tx.insert(payments).values({
          company: inv.company, direction: "in", customerId: inv.customerId, salesInvoiceId: inv.id, amount: amt, date: rc.date!, mode: "bank",
          reference: `Tally ${rc.number}`.slice(0, 80), notes: `Entered in Tally${rc.narration ? `: ${rc.narration}` : ""}`.slice(0, 1000),
        }).returning({ id: payments.id });
        before.push({ id: inv.id, number: inv.number, status: inv.status, paidAmount: Number(inv.paidAmount), paymentId: p.id });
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
    if (ctx.snapshot) for (const b of before) remember(ctx, ctx.snapshot.invoicesBefore, b);
    if (applied.length) {
      ctx.counts.pulled.applied++;
      for (const id of applied) await audit(db, null, "create", "payment", id, { source: "tally", guid: rc.guid, voucher: rc.number });
    }
    if (m.unallocated > 0.5 && o.onAccount && customerId) await recordAdvance(ctx, rc, customerId, m.unallocated);
    else if (m.unallocated > 0.5) fail(ctx, "tally_receipt", null, label, `${money(m.unallocated)} of this receipt is more than the open invoices it mentions. The rest was not recorded`, "warning");
  }
}

/** Tally receipt money not tied to a bill: kept as a customer advance (it can be applied to an invoice later in Billing). */
async function recordAdvance(ctx: Ctx, rc: TallyReceipt, customerId: number, amount: number) {
  const imp = (ctx.counts.imported ??= {});
  imp.advances = (imp.advances ?? 0) + 1;
  if (ctx.dryRun) {
    planned(ctx, { entityType: "payment", entityId: null, label: `Receipt ${rc.number || "(no number)"} from ${rc.party}`, action: "import", amount: round2(amount), detail: "Kept as an advance (no bill reference)" });
    return;
  }
  const [p] = await ctx.db.insert(payments).values({
    company: ctx.crmCompany, direction: "in", customerId, amount: round2(amount), date: rc.date!, mode: "bank", isAdvance: true,
    reference: `Tally ${rc.number}`.slice(0, 80), notes: `Entered in Tally, no bill reference${rc.narration ? `: ${rc.narration}` : ""}`.slice(0, 1000),
  }).returning({ id: payments.id });
  await ctx.db.insert(tallyLinks).values({ entityType: "payment", entityId: p.id, tallyGuid: rc.guid.slice(0, 120), tallyVoucherNo: rc.number.slice(0, 60) || null, tallyName: rc.party.slice(0, 250) || null, hash: "pulled:advance" });
  await audit(ctx.db, null, "create", "payment", p.id, { source: "tally", guid: rc.guid, voucher: rc.number, advance: true });
}

// ================================================================ balances and connection test

async function readBalances(ctx: Ctx) {
  try {
    const reply = await ctx.send(ledgerBalancesExportRequest(ctx.cfg.company, "Sundry Debtors"));
    const err = exportError(reply);
    if (err) { fail(ctx, "balances", null, "Balances", `Could not read ledger balances: ${err}`, "warning"); return; }
    ctx.counts.balances = { asOf: new Date().toISOString(), rows: parseLedgerBalances(reply).map((b) => ({ ledger: b.name, closing: b.closing })) };
  } catch (e) {
    if (e instanceof TallyConnectionError) fail(ctx, "balances", null, "Balances", e.message, "warning");
    else throw e;
  }
}

/** Sends a company list request. Works even when sync is turned off, so IT can test before switching on. */
export async function testTallyConnection(db: DB, cfgOverride?: TallyConfig): Promise<{ ok: boolean; message: string; companies: string[] }> {
  const cfg = cfgOverride ?? await loadTallyConfig(db);
  try {
    const t0 = Date.now();
    const reply = await (cfg.mode === "demo" ? simulateTally(db, companyListRequest())
      : cfg.mode === "agent" ? relayTransport(db)(companyListRequest())
      : postXml(cfg.url, companyListRequest(), authHeaders(cfg), { retries: 0, timeoutMs: 15_000 }));
    const ms = Date.now() - t0;
    const err = exportError(reply);
    if (err) return { ok: false, message: `Tally answered with an error: ${err}`, companies: [] };
    const companies = parseCompanies(reply);
    const where = cfg.mode === "demo" ? "the demo Tally" : cfg.mode === "agent" ? "Tally through the connector" : "Tally";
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
