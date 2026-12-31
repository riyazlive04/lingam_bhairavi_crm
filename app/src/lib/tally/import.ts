/**
 * Tally to CRM import (v6). Maintainer: Sirah Digital.
 *
 * Reads from Tally only (Export requests), never writes to it. One call, inside every sync run:
 *   1. Masters: groups (to tell debtors, creditors, taxes, cash and bank apart), ledgers and stock items.
 *      Sundry Debtors become customers, Sundry Creditors become vendors. A ledger is matched to a CRM record by its
 *      Tally link, then GSTIN, then name; a match only fills fields that are blank in the CRM.
 *   2. Opening balances at the books-from date: what a party owed (or had paid in advance) before the first voucher.
 *   3. Vouchers, a few days at a time from the books-from date (the window adapts, see WINDOW_START_DAYS): sales,
 *      purchases, credit notes, debit notes, receipts and payments. The first import walks the whole history over as
 *      many runs as it needs (the cursor is kept in settings "tally.import"); after that each pass looks at the last
 *      45 days again for new or edited entries. A run that stops part-way carries on where it stopped (nextFrom).
 *
 * No duplicates:
 *   - every record that came from Tally has a tally_links row whose hash starts with "pulled" and holds its Tally GUID;
 *     a GUID seen before is never copied again, and 2-way sync never sends these records back to Tally
 *   - vouchers the CRM itself sent (REMOTEID "LBE-CRM-...") are skipped
 *   - a voucher whose number is already in the CRM (same financial year) is matched to that record, not copied
 * Preview runs count what would come in and write nothing.
 *
 * v10 customer checks (meeting 31 Dec 2026), flag only, nothing in the CRM is renamed, merged or re-pointed:
 *   - "Customer name differs from Tally": a CRM sales invoice matched to a Tally voucher (by number in this run, or
 *     linked in an earlier run) whose CRM customer is not the Tally party (see partiesDiffer in lib/tally-duplicates.ts)
 *   - "Possible duplicate": a Tally customer with no exact CRM match that looks like a CRM customer (same GSTIN, or a
 *     similar name on a customer without GSTIN). The existing create / skip behaviour is unchanged.
 *   Both are kept with the run (counts.customerMismatches, counts.possibleDuplicates) and shown on the Tally sync page.
 * v10 vendor checks ("the same case applies to Vendor as well"), the same idea for suppliers, flag only:
 *   - "Vendor name differs from Tally": a CRM purchase bill with the supplier invoice number of a Tally purchase voucher
 *     (or linked to one earlier) whose CRM vendor is not the Tally party
 *   - "Possible duplicate vendor": a Tally supplier with no exact CRM match that looks like a CRM vendor
 *   Kept as counts.vendorMismatches and counts.possibleVendorDuplicates.
 */
import { COMPANIES, COMPANY_KEYS, companySettingKey, type CompanyKey } from "@/lib/companies";
import "server-only";
import { and, eq, inArray, isNotNull, like, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DB } from "@/db";
import {
  customers, items, payments, purchaseInvoiceLines, purchaseInvoices, purchaseReturnLines, purchaseReturns, salesInvoiceLines,
  salesInvoices, salesReturnLines, salesReturns, settings, tallyLinks, vendors,
} from "@/db/schema";
import { audit } from "@/lib/audit";
import { invoiceStatusFor } from "@/lib/billing";
import { addDays, financialYear, round2, todayIST } from "@/lib/format";
import { makeDuplicateFinder, normaliseGstin, partiesDiffer } from "@/lib/tally-duplicates";
import {
  applyReceipts, CHECKS_CAP, fail, isPulledLink, lc, planned, TallyConnectionError, type Ctx, type CustomerMismatch, type Link, type PossibleDuplicate, type PossibleVendorDuplicate, type SyncCounts, type VendorMismatch,
} from "./sync";
import {
  childText, companyListRequest, exportError, groupsExportRequest, isValidGstin, ledgersExportRequest, parseCompanyInfo, parseLedgerMasters,
  parseNamedParents, parseStockItems, parseVouchers, receiptFromNode, stateFromGstin, stockItemsExportRequest, voucherTypesExportRequest,
  vouchersExportRequest, type TallyLedgerMaster, type TallyReceipt, type TallyStockItem, type TallyVoucher,
} from "./xml";

export const IMPORT_STATE_KEY = "tally.import";
/** every run looks this far back again, for entries added or edited late in Tally */
export const RESCAN_DAYS = 45;

export type ImportState = {
  /** lower-cased company name the cursor belongs to (a different company starts again) */
  company: string;
  booksFrom: string | null;
  /** last day of the newest voucher window fully read */
  vouchersThrough: string | null;
  /** when the first full walk through history reached today */
  completedAt: string | null;
  /** first day the next run reads, so a run that stopped part-way carries on there (missing in states saved before 17 Dec 2026) */
  nextFrom?: string | null;
  /** when Tally's whole stock item list could not be passed on in time (too big): later runs skip it and items are
   *  created from the invoice lines instead (16 Dec 2026, the client's Tally) */
  stockListSkipped?: string | null;
};

const freshState = (company: string): ImportState => ({ company: lc(company), booksFrom: null, vouchersThrough: null, completedAt: null, nextFrom: null });

/**
 * Voucher window, in days. Each window is one request to Tally. Through the LBE Tally Connector its answer must come
 * back within RELAY_WAIT_MS (25 s, because Vercel stops a function after 60 s) and stay under about 2 MB of XML
 * (Vercel refuses requests over 4.5 MB, and Windows PowerShell 5.1's ConvertTo-Json roughly doubles XML by escaping
 * every < and >). Half a month was too much for a busy company, so the window starts at a week, halves whenever Tally
 * does not answer in time, and doubles again while answers stay small. The size is kept apart from the import cursor,
 * so a preview tunes it too (it is about this Tally, not about the CRM's data).
 */
export const WINDOW_KEY = "tally.importWindow";
export const WINDOW_START_DAYS = 7;
export const WINDOW_MAX_DAYS = 15;
/** an answer shorter than this (characters of XML) doubles the next window */
export const WINDOW_GROW_BELOW = 400_000;

export async function loadWindowDays(db: Pick<DB, "select">): Promise<number> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, WINDOW_KEY));
  const n = Number((row?.value as { days?: unknown } | null | undefined)?.days);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, WINDOW_MAX_DAYS) : WINDOW_START_DAYS;
}
export async function saveWindowDays(db: DB, days: number) {
  const value = { days: Math.max(1, Math.min(WINDOW_MAX_DAYS, Math.round(days))) };
  await db.insert(settings).values({ key: WINDOW_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}
const dayText = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** v7: each CRM company keeps its own cursor ("tally.import" for Linga Bhairavi, "chakraa:tally.import" for Chakraa Fire). */
export const importStateKey = (company: CompanyKey = "lbe") => companySettingKey(IMPORT_STATE_KEY, company);

export async function loadImportState(db: Pick<DB, "select">, company: CompanyKey = "lbe"): Promise<ImportState | null> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, importStateKey(company)));
  return (row?.value as ImportState | undefined) ?? null;
}
async function saveImportState(db: DB, st: ImportState, company: CompanyKey) {
  const key = importStateKey(company);
  await db.insert(settings).values({ key, value: st }).onConflictDoUpdate({ target: settings.key, set: { value: st } });
}
/** "Read all of Tally again": the next run walks the whole history again (nothing is copied twice). Both companies. */
export async function resetImportState(db: DB) {
  await db.delete(settings).where(inArray(settings.key, COMPANY_KEYS.map((c) => importStateKey(c))));
}

/** Half-month windows [from, to] between two ISO dates. */
export function voucherWindows(from: string, to: string): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  let d = from;
  while (d <= to) {
    const [y, m, day] = d.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const end = day <= 15 ? `${d.slice(0, 8)}15` : `${d.slice(0, 8)}${String(last).padStart(2, "0")}`;
    const e = end < to ? end : to;
    out.push({ from: d, to: e });
    d = addDays(e, 1);
  }
  return out;
}

/** GST slab nearest to tax / taxable value. */
export function gstSlab(tax: number, taxable: number): number {
  if (taxable <= 0 || tax <= 0.005) return 0;
  const pct = (tax / taxable) * 100;
  const slabs = [0.25, 3, 5, 12, 18, 28];
  const near = slabs.reduce((a, b) => (Math.abs(b - pct) < Math.abs(a - pct) ? b : a));
  return Math.abs(near - pct) <= 1 ? near : round2(pct);
}

/** Best guess of the CRM system for a Tally stock item. */
export function guessSystem(name: string, group: string): string {
  const t = `${name} ${group}`.toLowerCase();
  if (/refill/.test(t)) return "extinguisher_refill";
  if (/extinguisher|\bco2\b|\bdcp\b|\babc\b|foam type|clean agent/.test(t)) return "extinguisher_new";
  if (/speaker|amplifier|\bpa\b|public address|microphone/.test(t)) return "pa_system";
  if (/alarm|detector|smoke|heat|\bmcp\b|hooter|panel|sounder|call point/.test(t)) return "fire_alarm";
  if (/hydrant|sprinkler|valve|pipe|pump|hose|branch|coupling|flange|elbow|landing/.test(t)) return "hydrant_sprinkler";
  if (/spare|gasket|seal|o ring|o-ring|nozzle/.test(t)) return "spares";
  return "general";
}

type Base = "sales" | "purchase" | "credit_note" | "debit_note" | "receipt" | "payment" | "other";
const BASES: Record<string, Base> = {
  sales: "sales", purchase: "purchase", "credit note": "credit_note", "debit note": "debit_note", receipt: "receipt", payment: "payment",
};

class ReadError extends Error {}

/** keys already reported in a run (both company passes share one counts object) */
const reported = new WeakMap<SyncCounts, Set<string>>();
function firstTime(counts: SyncCounts, key: string): boolean {
  let s = reported.get(counts);
  if (!s) { s = new Set(); reported.set(counts, s); }
  if (s.has(key)) return false;
  s.add(key);
  return true;
}
export function noteCustomerMismatch(counts: SyncCounts, m: CustomerMismatch) {
  if (!firstTime(counts, `inv:${m.invoiceId}`)) return;
  counts.customerMismatchTotal = (counts.customerMismatchTotal ?? 0) + 1;
  const list = (counts.customerMismatches ??= []);
  if (list.length < CHECKS_CAP) list.push(m);
}
export function notePossibleDuplicate(counts: SyncCounts, d: PossibleDuplicate) {
  if (!firstTime(counts, `dup:${lc(d.tallyName)}:${d.customerId}`)) return;
  counts.possibleDuplicateTotal = (counts.possibleDuplicateTotal ?? 0) + 1;
  const list = (counts.possibleDuplicates ??= []);
  if (list.length < CHECKS_CAP) list.push(d);
}
export function noteVendorMismatch(counts: SyncCounts, m: VendorMismatch) {
  if (!firstTime(counts, `pinv:${m.purchaseId}`)) return;
  counts.vendorMismatchTotal = (counts.vendorMismatchTotal ?? 0) + 1;
  const list = (counts.vendorMismatches ??= []);
  if (list.length < CHECKS_CAP) list.push(m);
}
export function notePossibleVendorDuplicate(counts: SyncCounts, d: PossibleVendorDuplicate) {
  if (!firstTime(counts, `vdup:${lc(d.tallyName)}:${d.vendorId}`)) return;
  counts.possibleVendorDuplicateTotal = (counts.possibleVendorDuplicateTotal ?? 0) + 1;
  const list = (counts.possibleVendorDuplicates ??= []);
  if (list.length < CHECKS_CAP) list.push(d);
}

/** One import pass. TallyConnectionError (Tally or the connector unreachable) bubbles up and stops the run. */
export async function runImport(ctx: Ctx): Promise<void> {
  const { db, cfg, dryRun } = ctx;
  // v7: vouchers from this Tally company go into this CRM company (masters are shared)
  const crm = ctx.crmCompany;
  const P = cfg.pull;
  const imp = (ctx.counts.imported ??= {});
  const bump = (k: string, n = 1) => { imp[k] = (imp[k] ?? 0) + n; };
  const today = todayIST();
  let st = await loadImportState(db, crm);
  if (!st || st.company !== lc(cfg.company)) st = freshState(cfg.company);

  const read = async (xml: string, what: string) => {
    const reply = await ctx.send(xml);
    const err = exportError(reply);
    if (err) throw new ReadError(`Could not read ${what} from Tally: ${err}`);
    return reply;
  };

  try {
    // ------------------------------------------------------------ company: the first day with data
    if (!st.booksFrom) {
      const cos = parseCompanyInfo(await read(companyListRequest(), "the company list"));
      const co = cos.find((c) => lc(c.name) === lc(cfg.company)) ?? (cfg.company ? undefined : cos[0]);
      st.booksFrom = co?.booksFrom ?? co?.startingFrom ?? cfg.startDate;
    }

    // ------------------------------------------------------------ groups and ledgers
    const groupParent = new Map(parseNamedParents(await read(groupsExportRequest(cfg.company), "account groups"), "GROUP").map((g) => [lc(g.name), lc(g.parent)]));
    const under = (group: string, target: string) => {
      let g = lc(group);
      const t = lc(target);
      for (let i = 0; i < 40 && g && g !== "primary"; i++) { if (g === t) return true; g = groupParent.get(g) ?? ""; }
      return false;
    };
    const masters = parseLedgerMasters(await read(ledgersExportRequest(cfg.company), "ledgers"));
    const ledgerByName = new Map(masters.map((l) => [lc(l.name), l]));
    const ledgerUnder = (name: string, target: string) => { const l = ledgerByName.get(lc(name)); return !!l && under(l.parent, target); };
    const isDebtor = (name: string) => ledgerUnder(name, "Sundry Debtors");
    const isCreditor = (name: string) => ledgerUnder(name, "Sundry Creditors");
    const isTax = (name: string) => ledgerUnder(name, "Duties & Taxes") || (!ledgerByName.has(lc(name)) && /gst|cess/i.test(name));
    const isCash = (name: string) => ledgerUnder(name, "Cash-in-Hand");

    // ------------------------------------------------------------ CRM side indexes
    const links = [...ctx.links.values()];
    const linkOf = (type: string, id: number) => ctx.links.get(`${type}:${id}`);
    const guidSeen = new Set(links.map((l) => l.tallyGuid).filter((g): g is string => !!g));
    const linkByGuid = new Map(links.filter((l) => l.tallyGuid && isPulledLink(l)).map((l) => [l.tallyGuid!, l]));
    let fake = -1;

    const addLink = async (v: { entityType: string; entityId: number; tallyName?: string | null; tallyGuid?: string | null; tallyVoucherNo?: string | null; hash: string }) => {
      if (dryRun || v.entityId < 0) return;
      const row = { entityType: v.entityType, entityId: v.entityId, tallyName: v.tallyName?.slice(0, 250) ?? null, tallyGuid: v.tallyGuid?.slice(0, 120) ?? null, tallyVoucherNo: v.tallyVoucherNo?.slice(0, 60) ?? null, hash: v.hash };
      await db.insert(tallyLinks).values(row).onConflictDoNothing();
      const l = { id: 0, ...row, lastSyncedAt: new Date() } as Link;
      ctx.links.set(`${v.entityType}:${v.entityId}`, l);
      if (row.tallyGuid) { guidSeen.add(row.tallyGuid); linkByGuid.set(row.tallyGuid, l); }
    };

    // parties: Tally name (from links) first, then CRM name, then GSTIN
    type Party = { id: number; name: string; gstin: string | null; terms: number };
    const partyIndex = async (kind: "customer" | "vendor") => {
      const rows: Party[] = kind === "customer"
        ? (await db.select({ id: customers.id, name: customers.name, gstin: customers.gstin, terms: customers.paymentTermsDays }).from(customers))
        : (await db.select({ id: vendors.id, name: vendors.name, gstin: vendors.gstin, terms: vendors.paymentTermsDays }).from(vendors));
      const byName = new Map<string, Party>();
      const byGstin = new Map<string, Party>();
      for (const r of rows) {
        if (!byName.has(lc(r.name))) byName.set(lc(r.name), r);
        if (r.gstin && isValidGstin(r.gstin)) byGstin.set(r.gstin.toUpperCase(), r);
      }
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const l of links) if (l.entityType === kind && l.tallyName && byId.has(l.entityId)) byName.set(lc(l.tallyName), byId.get(l.entityId)!);
      return { byName, byGstin, byId };
    };
    const cust = await partyIndex("customer");
    const vend = await partyIndex("vendor");

    // v10 possible duplicates: CRM customers as they were before this run (built on first use, only when a Tally
    // customer has no exact match)
    let findDuplicates: ReturnType<typeof makeDuplicateFinder> | null = null;
    const linkedCustomers = new Set(links.filter((l) => l.entityType === "customer").map((l) => l.entityId));
    const customersBefore = [...cust.byId.values()].map((r) => ({ id: r.id, name: r.name, gstin: r.gstin, linked: linkedCustomers.has(r.id) }));
    /** Reports CRM customers that look like a Tally customer the import found no exact match for. Never changes anything. */
    const flagDuplicates = (ledger: string, rawGstin: string | null, createdId: number | null) => {
      try {
        findDuplicates ??= makeDuplicateFinder(customersBefore);
        for (const c of findDuplicates({ name: ledger, gstin: rawGstin })) {
          notePossibleDuplicate(ctx.counts, {
            tallyName: ledger, tallyGstin: rawGstin || null, customerId: c.id, customerName: c.name, customerGstin: c.gstin, reason: c.reason, score: c.score, createdId,
          });
        }
      } catch (e) {
        console.error("[tally] duplicate check failed", e);
      }
    };
    // v10 vendor checks: the same, for suppliers (CRM vendors as they were before this run)
    let findVendorDuplicates: ReturnType<typeof makeDuplicateFinder> | null = null;
    const linkedVendors = new Set(links.filter((l) => l.entityType === "vendor").map((l) => l.entityId));
    const vendorsBefore = [...vend.byId.values()].map((r) => ({ id: r.id, name: r.name, gstin: r.gstin, linked: linkedVendors.has(r.id) }));
    /** Reports CRM vendors that look like a Tally supplier the import found no exact match for. Never changes anything. */
    const flagVendorDuplicates = (ledger: string, rawGstin: string | null, createdId: number | null) => {
      try {
        findVendorDuplicates ??= makeDuplicateFinder(vendorsBefore);
        for (const c of findVendorDuplicates({ name: ledger, gstin: rawGstin })) {
          notePossibleVendorDuplicate(ctx.counts, {
            tallyName: ledger, tallyGstin: rawGstin || null, vendorId: c.id, vendorName: c.name, vendorGstin: c.gstin, reason: c.reason, score: c.score, createdId,
          });
        }
      } catch (e) {
        console.error("[tally] vendor duplicate check failed", e);
      }
    };
    /** Reports a CRM purchase bill whose vendor is not the Tally party of its voucher. Never changes anything. */
    const flagPurchaseParty = async (bill: { id: number; invoiceNo: string; vendorId: number }, tallyParty: string, voucherGstin = "") => {
      try {
        const m = ledgerByName.get(lc(tallyParty));
        const tallyGstin = normaliseGstin(m?.gstin) || normaliseGstin(voucherGstin) || null;
        const resolved = vend.byName.get(lc(tallyParty)) ?? (tallyGstin && isValidGstin(tallyGstin) ? vend.byGstin.get(tallyGstin) : undefined);
        const crmVend = vend.byId.get(bill.vendorId)
          ?? (await db.select({ id: vendors.id, name: vendors.name, gstin: vendors.gstin, terms: vendors.paymentTermsDays }).from(vendors).where(eq(vendors.id, bill.vendorId)))[0];
        if (!crmVend) return;
        if (!partiesDiffer(crmVend, { name: tallyParty, gstin: tallyGstin, crmId: resolved && resolved.id > 0 ? resolved.id : null })) return;
        noteVendorMismatch(ctx.counts, {
          purchaseId: bill.id, invoiceNo: bill.invoiceNo, company: crm, vendorId: crmVend.id, vendorName: crmVend.name, vendorGstin: crmVend.gstin,
          tallyParty, tallyGstin,
        });
      } catch (e) {
        console.error("[tally] vendor check failed", e);
      }
    };
    /**
     * Reports a CRM sales invoice whose customer is not the Tally party of its voucher. `voucherGstin`: PARTYGSTIN on the
     * voucher, used when the ledger master has none. Never changes anything.
     */
    const flagInvoiceParty = async (inv: { id: number; number: string; customerId: number }, tallyParty: string, voucherGstin = "") => {
      try {
        const m = ledgerByName.get(lc(tallyParty));
        const tallyGstin = normaliseGstin(m?.gstin) || normaliseGstin(voucherGstin) || null;
        const resolved = cust.byName.get(lc(tallyParty)) ?? (tallyGstin && isValidGstin(tallyGstin) ? cust.byGstin.get(tallyGstin) : undefined);
        const crmCust = cust.byId.get(inv.customerId)
          ?? (await db.select({ id: customers.id, name: customers.name, gstin: customers.gstin, terms: customers.paymentTermsDays }).from(customers).where(eq(customers.id, inv.customerId)))[0];
        if (!crmCust) return;
        if (!partiesDiffer(crmCust, { name: tallyParty, gstin: tallyGstin, crmId: resolved?.id ?? null })) return;
        noteCustomerMismatch(ctx.counts, {
          invoiceId: inv.id, invoiceNo: inv.number, company: crm, customerId: crmCust.id, customerName: crmCust.name, customerGstin: crmCust.gstin,
          tallyParty, tallyGstin,
        });
      } catch (e) {
        console.error("[tally] customer check failed", e);
      }
    };

    /** Finds or creates the CRM customer / vendor for a Tally ledger. `fill`: also copy details into blank CRM fields. */
    const ensureParty = async (kind: "customer" | "vendor", ledger: string, fill = false): Promise<Party> => {
      const idx = kind === "customer" ? cust : vend;
      const m: TallyLedgerMaster | undefined = ledgerByName.get(lc(ledger));
      const gstin = m?.gstin && isValidGstin(m.gstin) ? m.gstin : null;
      let p = idx.byName.get(lc(ledger)) ?? (gstin ? idx.byGstin.get(gstin) : undefined);
      const details = {
        contactPerson: m?.contact || null, phone: m?.phone?.slice(0, 30) || null, email: m?.email?.slice(0, 160) || null, gstin,
        address: [m?.address, m?.pincode].filter(Boolean).join(" ").trim() || null,
      };
      if (p) {
        const wasLinked = !!linkOf(kind, p.id);
        if (!wasLinked && p.id > 0) { await addLink({ entityType: kind, entityId: p.id, tallyName: ledger, tallyGuid: m?.guid || null, hash: "pulled:master" }); bump("matched"); }
        // details are copied once, when the party is first linked: later runs skip the extra read per party
        if (fill && m && p.id > 0 && !dryRun && !wasLinked) {
          const table = kind === "customer" ? customers : vendors;
          const [cur] = await db.select().from(table).where(eq(table.id, p.id));
          const patch: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(details)) if (v && !(cur as Record<string, unknown>)[k]) patch[k] = v;
          if (kind === "customer" && m.state && !(cur as { state: string | null }).state) patch.state = m.state;
          if (Object.keys(patch).length) { await db.update(table).set(patch).where(eq(table.id, p.id)); bump("updated"); }
        }
        idx.byName.set(lc(ledger), p);
        return p;
      }
      const terms = m?.creditDays ?? 30;
      bump(kind === "customer" ? "customers" : "vendors");
      if (dryRun) {
        planned(ctx, { entityType: kind, entityId: null, label: ledger, action: "import" });
        p = { id: fake--, name: ledger, gstin, terms };
        if (kind === "customer") flagDuplicates(ledger, normaliseGstin(m?.gstin) || null, null);
        else flagVendorDuplicates(ledger, normaliseGstin(m?.gstin) || null, null);
      } else {
        const base = { name: ledger.slice(0, 200), ...details, paymentTermsDays: terms, notes: "Brought in from Tally" };
        const [row] = kind === "customer"
          ? await db.insert(customers).values({ ...base, state: m?.state || stateFromGstin(gstin) || "Tamil Nadu" }).returning({ id: customers.id })
          : await db.insert(vendors).values(base).returning({ id: vendors.id });
        p = { id: row.id, name: ledger, gstin, terms };
        await addLink({ entityType: kind, entityId: row.id, tallyName: ledger, tallyGuid: m?.guid || null, hash: "pulled:master" });
        if (kind === "customer") flagDuplicates(ledger, normaliseGstin(m?.gstin) || null, row.id);
        else flagVendorDuplicates(ledger, normaliseGstin(m?.gstin) || null, row.id);
      }
      idx.byName.set(lc(ledger), p);
      if (gstin) idx.byGstin.set(gstin, p);
      return p;
    };

    if (P.customers) for (const l of masters) if (under(l.parent, "Sundry Debtors")) await ensureParty("customer", l.name, true);
    if (P.vendors) for (const l of masters) if (under(l.parent, "Sundry Creditors")) await ensureParty("vendor", l.name, true);

    // v10: sales invoices linked to a Tally voucher in an earlier run (matched by number, or brought in) whose CRM
    // customer is not the Tally party. Read from the CRM only, so older history is checked without asking Tally again.
    try {
      const linked = await db.select({ id: salesInvoices.id, number: salesInvoices.number, customerId: salesInvoices.customerId, party: tallyLinks.tallyName })
        .from(salesInvoices)
        .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "sales_invoice"), eq(tallyLinks.entityId, salesInvoices.id)))
        .where(and(eq(salesInvoices.company, crm), ne(salesInvoices.status, "cancelled"), like(tallyLinks.hash, "pulled%"), isNotNull(tallyLinks.tallyName)))
        .orderBy(salesInvoices.invoiceDate, salesInvoices.id);
      for (const r of linked) if (r.party) await flagInvoiceParty(r, r.party);
    } catch (e) {
      console.error("[tally] linked invoice check failed", e);
    }
    // v10: the same for purchase bills linked to a Tally voucher in an earlier run
    try {
      const linked = await db.select({ id: purchaseInvoices.id, invoiceNo: purchaseInvoices.invoiceNo, vendorId: purchaseInvoices.vendorId, party: tallyLinks.tallyName })
        .from(purchaseInvoices)
        .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "purchase_invoice"), eq(tallyLinks.entityId, purchaseInvoices.id)))
        .where(and(eq(purchaseInvoices.company, crm), ne(purchaseInvoices.status, "cancelled"), like(tallyLinks.hash, "pulled%"), isNotNull(tallyLinks.tallyName)))
        .orderBy(purchaseInvoices.invoiceDate, purchaseInvoices.id);
      for (const r of linked) if (r.party) await flagPurchaseParty(r, r.party);
      // a bill brought in from Tally whose number is also on a bill of another CRM vendor: the earlier hand-typed bill
      // (often the same supplier spelt differently) keeps being reported until it is corrected or cancelled
      const other = alias(purchaseInvoices, "other_bill");
      const twins = await db.select({ id: other.id, invoiceNo: other.invoiceNo, vendorId: other.vendorId, party: tallyLinks.tallyName })
        .from(purchaseInvoices)
        .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "purchase_invoice"), eq(tallyLinks.entityId, purchaseInvoices.id)))
        .innerJoin(other, and(eq(other.company, purchaseInvoices.company), ne(other.vendorId, purchaseInvoices.vendorId), ne(other.status, "cancelled"),
          sql`lower(${other.invoiceNo}) = lower(${purchaseInvoices.invoiceNo})`))
        .where(and(eq(purchaseInvoices.company, crm), ne(purchaseInvoices.status, "cancelled"), like(tallyLinks.hash, "pulled%"), isNotNull(tallyLinks.tallyName)))
        .orderBy(other.invoiceDate, other.id);
      for (const r of twins) if (r.party && !linkOf("purchase_invoice", r.id)) await flagPurchaseParty(r, r.party);
    } catch (e) {
      console.error("[tally] linked purchase check failed", e);
    }

    // ------------------------------------------------------------ stock items
    const itemRows = await db.select({ id: items.id, code: items.code, name: items.name }).from(items);
    const codes = new Set(itemRows.map((i) => lc(i.code)));
    const itemByName = new Map<string, number>();
    for (const i of itemRows) { if (!itemByName.has(lc(i.name))) itemByName.set(lc(i.name), i.id); }
    for (const i of itemRows) if (!itemByName.has(lc(i.code))) itemByName.set(lc(i.code), i.id);
    for (const l of links) if (l.entityType === "item" && l.tallyName) itemByName.set(lc(l.tallyName), l.entityId);
    const stockByName = new Map<string, TallyStockItem>();

    const newCode = (name: string) => {
      const base = `TL-${name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "ITEM"}`;
      let code = base;
      for (let n = 2; codes.has(lc(code)); n++) code = `${base}-${n}`;
      codes.add(lc(code));
      return code;
    };
    const ensureItem = async (name: string): Promise<number | null> => {
      const hit = itemByName.get(lc(name));
      if (hit !== undefined) return hit;
      if (!P.items) return null;
      const s = stockByName.get(lc(name));
      const group = s?.parent && lc(s.parent) !== "primary" ? s.parent : "From Tally";
      bump("items");
      let id: number;
      if (dryRun) {
        planned(ctx, { entityType: "item", entityId: null, label: name, action: "import" });
        id = fake--;
      } else {
        const [row] = await db.insert(items).values({
          code: newCode(s?.partNo || name), name: name.slice(0, 200), system: guessSystem(name, group), groupName: group.slice(0, 120),
          uom: (s?.uom || "Nos").slice(0, 20), hsn: s?.hsn?.slice(0, 20) || null, gstRate: s?.gstRate ?? 18,
          description: s?.description || "Brought in from Tally",
        }).returning({ id: items.id });
        id = row.id;
        await addLink({ entityType: "item", entityId: id, tallyName: name, tallyGuid: s?.guid || null, hash: "pulled:master" });
      }
      itemByName.set(lc(name), id);
      return id;
    };
    if (P.items && !st.stockListSkipped) {
      let stock: TallyStockItem[];
      try {
        stock = parseStockItems(await read(stockItemsExportRequest(cfg.company), "stock items"));
      } catch (e) {
        if (!(e instanceof TallyConnectionError)) throw e;
        // too big or too slow to pass on at once: remember it (about this Tally, so a preview records it too), stop this
        // run so the late answer cannot hold up the next one, and let the next run go straight to the entries
        st.stockListSkipped = new Date().toISOString();
        await saveImportState(db, st, crm);
        Object.assign(ctx.counts, { stoppedEarly: true, importRetry: true, importPending: !st.completedAt });
        fail(ctx, "tally_import", null, "Tally stock items",
          "Tally's stock item list is too big to pass on at once. Items will be created from the invoices as they come in. The next run goes straight to the entries", "warning");
        return;
      }
      for (const s of stock) stockByName.set(lc(s.name), s);
      for (const s of stock) await ensureItem(s.name);
    }
    let placeholder: number | null = null;
    /** purchase lines need an item: entries without a stock item use one "Tally entry" item */
    const placeholderItem = async () => {
      if (placeholder !== null) return placeholder;
      const hit = itemByName.get("tally-misc");
      if (hit !== undefined) return (placeholder = hit);
      if (dryRun) return (placeholder = fake--);
      const [row] = await db.insert(items).values({ code: "TALLY-MISC", name: "Tally entry (no stock item)", system: "general", groupName: "From Tally", uom: "Nos", gstRate: 0, description: "Used for purchase entries that have no stock item in Tally" }).onConflictDoNothing().returning({ id: items.id });
      placeholder = row?.id ?? (await db.select({ id: items.id }).from(items).where(eq(items.code, "TALLY-MISC")))[0].id;
      itemByName.set("tally-misc", placeholder);
      return placeholder;
    };

    // ------------------------------------------------------------ opening balances (at the books-from date)
    if (P.openingBalances) {
      const day = addDays(st.booksFrom!, -1);
      for (const l of masters) {
        if (Math.abs(l.opening) < 0.5) continue;
        const debtor = under(l.parent, "Sundry Debtors");
        const creditor = under(l.parent, "Sundry Creditors");
        if (!debtor && !creditor) continue;
        const p = await ensureParty(debtor ? "customer" : "vendor", l.name);
        // v7: Chakraa Fire's opening balances are linked apart from Linga Bhairavi's (the party is shared)
        const key = `${debtor ? "opening_customer" : "opening_vendor"}${crm === "lbe" ? "" : `_${crm}`}`;
        if (p.id > 0 && linkOf(key, p.id)) continue;
        const amount = round2(Math.abs(l.opening));
        const owesUs = l.opening < 0; // Tally sign: debit negative
        if (creditor && owesUs) { fail(ctx, "tally_import", null, `Opening balance of ${l.name}`, "This supplier owed us money at the start of the books. Record it in Billing by hand if needed", "warning"); continue; }
        bump("openingBalances");
        if (dryRun || p.id < 0) { planned(ctx, { entityType: key, entityId: null, label: `Opening balance of ${l.name}`, action: "import", amount }); continue; }
        const note = `Opening balance in Tally at the start of the books (${st.booksFrom})`;
        if (debtor && owesUs) {
          const [inv] = await db.insert(salesInvoices).values({
            company: crm, number: `${crm === "lbe" ? "" : `${COMPANIES[crm].prefix}-`}TALLY-OB-C${p.id}`, customerId: p.id, invoiceDate: day, dueDate: day, subtotal: amount, taxAmount: 0, total: amount,
            status: "issued", docType: "bill_of_supply", notes: note,
          }).onConflictDoNothing().returning({ id: salesInvoices.id });
          if (inv) {
            await db.insert(salesInvoiceLines).values({ invoiceId: inv.id, description: note, qty: 1, rate: amount, gstRate: 0, amount });
            // it came from Tally: a 2-way sync must never send it back
            await addLink({ entityType: "sales_invoice", entityId: inv.id, tallyName: l.name, hash: "pulled:opening" });
          }
        } else if (debtor) {
          const [op] = await db.insert(payments).values({ company: crm, direction: "in", customerId: p.id, amount, date: day, mode: "bank", isAdvance: true, reference: "Tally opening balance", notes: note }).returning({ id: payments.id });
          if (op) await addLink({ entityType: "payment", entityId: op.id, tallyName: l.name, hash: "pulled:opening" });
        } else {
          const [pi] = await db.insert(purchaseInvoices).values({
            company: crm, vendorId: p.id, invoiceNo: crm === "lbe" ? "OPENING BALANCE" : `OPENING BALANCE ${COMPANIES[crm].prefix}`, invoiceDate: day, dueDate: day, subtotal: amount, taxAmount: 0, total: amount, status: "posted", notes: note,
          }).onConflictDoNothing().returning({ id: purchaseInvoices.id });
          if (pi) {
            await db.insert(purchaseInvoiceLines).values({ invoiceId: pi.id, itemId: await placeholderItem(), description: note, qty: 1, rate: amount, gstRate: 0, amount });
            await addLink({ entityType: "purchase_invoice", entityId: pi.id, tallyName: l.name, hash: "pulled:opening" });
          }
        }
        await addLink({ entityType: key, entityId: p.id, tallyName: l.name, hash: "pulled:opening" });
      }
    }

    // ------------------------------------------------------------ vouchers
    const vouchersIn = P.sales || P.purchases || P.receipts || P.payments || P.creditNotes || P.debitNotes;
    if (!vouchersIn) return;
    const vtParent = new Map(parseNamedParents(await read(voucherTypesExportRequest(cfg.company), "voucher types"), "VOUCHERTYPE").map((t) => [lc(t.name), lc(t.parent)]));
    const baseOf = (type: string): Base => {
      let t = lc(type);
      for (let i = 0; i < 20 && t; i++) { if (BASES[t]) return BASES[t]; const p = vtParent.get(t); if (!p || p === t) break; t = p; }
      return "other";
    };

    // First day this run reads: where the last run stopped (nextFrom), else the day after the newest window read
    // (states saved before nextFrom existed), else the start of the books. A pass ends at today and the next pass
    // starts RESCAN_DAYS back, so entries added or edited late in Tally are read again.
    const back = addDays(today, -RESCAN_DAYS);
    const rescan = back < st.booksFrom! ? st.booksFrom! : back;
    const resume = st.vouchersThrough ? addDays(st.vouchersThrough, 1) : st.booksFrom!;
    let from = st.nextFrom || (resume < rescan ? resume : rescan);
    if (from < st.booksFrom!) from = st.booksFrom!;
    if (from > today) from = rescan;
    let days = await loadWindowDays(db);
    while (from <= today) {
      if (Date.now() > ctx.deadline) { ctx.counts.stoppedEarly = true; ctx.counts.importPending = !st.completedAt; break; }
      const end = addDays(from, days - 1);
      const w = { from, to: end < today ? end : today };
      let reply: string;
      try {
        reply = await read(vouchersExportRequest(cfg.company, w.from, w.to), `vouchers ${w.from} to ${w.to}`);
      } catch (e) {
        if (!(e instanceof TallyConnectionError)) throw e;
        if (days <= 1) throw new TallyConnectionError(`Tally could not pass on its entries of ${w.from} in time, even one day at a time. ${e.message}`);
        // too slow, or too big to pass on: ask for fewer days. Stop this run here, so a late answer to this request
        // cannot hold up the next one; the next run starts straight away (autoRunDue) from the same day.
        const was = days;
        days = Math.max(1, Math.floor(days / 2));
        await saveWindowDays(db, days);
        Object.assign(ctx.counts, { stoppedEarly: true, importRetry: true, importWindowDays: days, importPending: !st.completedAt });
        fail(ctx, "tally_import", null, `Tally entries ${w.from} to ${w.to}`,
          `Tally did not pass on ${dayText(was)} of entries in time (too slow, or too big to send at once). The next run asks for ${dayText(days)} at a time`, "warning");
        return;
      }
      const list = parseVouchers(reply)
        .filter((v) => v.date && v.date >= w.from && v.date <= w.to)
        .sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : a.alterId - b.alterId));
      const receipts: TallyReceipt[] = [];
      for (const v of list) {
        const base = baseOf(v.type);
        const label = `${v.type || "Voucher"} ${v.number || "(no number)"}${v.party ? ` (${v.party})` : ""}`;
        if (v.remoteId.startsWith("LBE-CRM-") || v.guid.startsWith("LBE-CRM-")) { bump("alreadyIn"); continue; }
        if (base === "receipt") {
          if (!P.receipts) continue;
          const party = partyOf(v, isDebtor);
          if (!party) { bump("other"); continue; }
          if (v.cancelled) continue;
          await ensureParty("customer", party);
          receipts.push({ ...receiptFromNode(v.node), party });
          continue;
        }
        if (base === "payment") {
          if (!P.payments) continue;
          if (v.guid && guidSeen.has(v.guid)) { bump("alreadyIn"); continue; }
          const party = partyOf(v, isCreditor);
          if (!party || v.cancelled) { bump("other"); continue; }
          await importPayment(v, party, label);
          continue;
        }
        if (base === "other") { bump("other"); continue; }
        const on = { sales: P.sales, purchase: P.purchases, credit_note: P.creditNotes, debit_note: P.debitNotes }[base];
        if (!on) continue;
        await importTrade(v, base, label);
      }
      // receipts after the bills of the same window, so they can settle them
      if (receipts.length) await applyReceipts(ctx, receipts, { onAccount: true });
      if (!dryRun) {
        st.vouchersThrough = !st.vouchersThrough || w.to > st.vouchersThrough ? w.to : st.vouchersThrough;
        if (w.to >= today && !st.completedAt) st.completedAt = new Date().toISOString();
        st.nextFrom = w.to >= today ? rescan : addDays(w.to, 1);
        await saveImportState(db, st, crm);
        ctx.counts.importAdvanced = true;
      }
      // a small answer: ask for more days next time (up to half a month)
      if (reply.length < WINDOW_GROW_BELOW && days < WINDOW_MAX_DAYS) {
        days = Math.min(WINDOW_MAX_DAYS, days * 2);
        await saveWindowDays(db, days);
      }
      from = addDays(w.to, 1);
    }

    // ---------------------------------------------------------------- helpers that need the indexes above

    async function importTrade(v: TallyVoucher, base: "sales" | "purchase" | "credit_note" | "debit_note", label: string) {
      const existing = v.guid ? linkByGuid.get(v.guid) : undefined;
      if (v.guid && guidSeen.has(v.guid) && !existing) { bump("alreadyIn"); return; }
      const customerSide = base === "sales" || base === "credit_note";
      const party = partyOf(v, customerSide ? isDebtor : isCreditor) ?? v.party;
      if (!party) { fail(ctx, "tally_import", null, label, "No party ledger on this voucher, so it was not brought in", "warning"); return; }
      // Tally sign: debit negative. Sales and debit notes debit the party; the other side is credit (positive).
      const otherSign = base === "sales" || base === "debit_note" ? 1 : -1;
      const partyEntry = v.entries.find((e) => lc(e.ledger) === lc(party));
      const others = v.entries.filter((e) => e !== partyEntry);
      const tax = round2(others.filter((e) => isTax(e.ledger)).reduce((s, e) => s + e.amount * otherSign, 0));
      const total = round2(partyEntry ? Math.abs(partyEntry.amount) : others.reduce((s, e) => s + e.amount * otherSign, 0));
      const subtotal = round2(total - tax);
      const rate = gstSlab(tax, subtotal);
      type Line = { item: string | null; description: string; qty: number; rate: number; amount: number };
      let lines: Line[];
      if (v.inventory.length) {
        lines = v.inventory.map((i) => ({ item: i.item, description: i.item, qty: i.qty || 1, rate: i.rate, amount: i.amount }));
        const diff = round2(subtotal - lines.reduce((s, l) => s + l.amount, 0));
        if (Math.abs(diff) > 0.5) lines.push({ item: null, description: "Other charges and round off (as in Tally)", qty: 1, rate: diff, amount: diff });
      } else {
        lines = others.filter((e) => !isTax(e.ledger)).map((e) => {
          const amt = round2(e.amount * otherSign);
          return { item: null, description: e.ledger, qty: 1, rate: amt, amount: amt };
        });
      }
      if (total <= 0 && !lines.length) { fail(ctx, "tally_import", null, label, "Voucher has no amount, so it was not brought in", "warning"); return; }

      const kindKey = { sales: "sales", purchase: "purchases", credit_note: "creditNotes", debit_note: "debitNotes" }[base];
      const entityType = { sales: "sales_invoice", purchase: "purchase_invoice", credit_note: "sales_return", debit_note: "purchase_return" }[base];
      const date = v.date!;
      const fy = financialYear(date);
      const hash = `pulled:${v.alterId}`;

      // already brought in: copy an edit or a cancellation made later in Tally (bills only)
      if (existing) {
        if (existing.hash === hash) { bump("alreadyIn"); return; }
        if (dryRun) { planned(ctx, { entityType, entityId: existing.entityId, label, action: "import", detail: "Changed in Tally" }); bump("updated"); return; }
        if (base === "sales") {
          const [inv] = await db.select().from(salesInvoices).where(eq(salesInvoices.id, existing.entityId));
          if (inv) {
            if (v.cancelled) {
              if (Number(inv.paidAmount) > 0.005) fail(ctx, "tally_import", inv.id, label, "Cancelled in Tally, but payments are recorded against it in the CRM. Check it in Billing", "warning");
              else await db.update(salesInvoices).set({ status: "cancelled" }).where(eq(salesInvoices.id, inv.id));
            } else {
              await db.update(salesInvoices).set({ invoiceDate: date, subtotal, taxAmount: tax, total, status: invoiceStatusFor(total, Number(inv.paidAmount), inv.status === "cancelled" ? "issued" : inv.status) }).where(eq(salesInvoices.id, inv.id));
              await db.delete(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, inv.id));
              await insertSalesLines(inv.id, lines, rate);
            }
          }
        } else if (base === "purchase") {
          const [pi] = await db.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, existing.entityId));
          if (pi) {
            if (v.cancelled) await db.update(purchaseInvoices).set({ status: "cancelled" }).where(eq(purchaseInvoices.id, pi.id));
            else {
              await db.update(purchaseInvoices).set({ invoiceDate: date, subtotal, taxAmount: tax, total }).where(eq(purchaseInvoices.id, pi.id));
              await db.delete(purchaseInvoiceLines).where(eq(purchaseInvoiceLines.invoiceId, pi.id));
              await insertPurchaseLines(pi.id, lines, rate);
            }
          }
        } else if (v.cancelled) {
          const t = base === "credit_note" ? salesReturns : purchaseReturns;
          await db.update(t).set({ status: "cancelled" }).where(eq(t.id, existing.entityId));
        }
        await db.update(tallyLinks).set({ hash, lastSyncedAt: new Date() }).where(and(eq(tallyLinks.entityType, entityType), eq(tallyLinks.entityId, existing.entityId)));
        existing.hash = hash;
        bump("updated");
        return;
      }
      if (v.cancelled) return;

      const p = await ensureParty(customerSide ? "customer" : "vendor", party);
      const link = async (id: number) => addLink({ entityType, entityId: id, tallyName: party, tallyGuid: v.guid || null, tallyVoucherNo: v.number || null, hash });
      // matched by number: a record with this number in the same financial year is the same document
      // (v7: only within this CRM company; `mine` is false when the number is taken by the other company)
      const findSame = async (no: string): Promise<{ id: number; sameYear: boolean; mine: boolean } | null> => {
        if (base === "sales") {
          const [r] = await db.select({ id: salesInvoices.id, d: salesInvoices.invoiceDate, c: salesInvoices.company }).from(salesInvoices).where(eq(salesInvoices.number, no));
          return r ? { id: r.id, sameYear: financialYear(r.d) === fy, mine: r.c === crm } : null;
        }
        if (base === "purchase") {
          if (p.id < 0) return null;
          const [r] = await db.select({ id: purchaseInvoices.id, d: purchaseInvoices.invoiceDate, c: purchaseInvoices.company }).from(purchaseInvoices).where(and(eq(purchaseInvoices.vendorId, p.id), eq(purchaseInvoices.invoiceNo, no)));
          return r ? { id: r.id, sameYear: financialYear(r.d) === fy, mine: r.c === crm } : null;
        }
        const t = base === "credit_note" ? salesReturns : purchaseReturns;
        const [r] = await db.select({ id: t.id, d: t.date, c: t.company }).from(t).where(eq(t.number, no));
        return r ? { id: r.id, sameYear: financialYear(r.d) === fy, mine: r.c === crm } : null;
      };
      let no = ((base === "purchase" ? v.reference || v.number : v.number) || `TALLY-${(v.guid || String(v.alterId)).slice(-10)}`).slice(0, 34);
      let same = await findSame(no);
      // the other company already uses this number: keep this one apart with the company prefix
      if (same && !same.mine) { no = `${COMPANIES[crm].prefix}-${no}`.slice(0, 38); same = await findSame(no); }
      if (same && !same.sameYear) { no = `${no} (${fy})`.slice(0, 40); same = await findSame(no); }
      if (same) {
        if (!linkOf(entityType, same.id)) await link(same.id);
        bump("matched");
        // v10: the same invoice number, but is it the same customer? (flag only)
        if (base === "sales") {
          const [inv] = await db.select({ id: salesInvoices.id, number: salesInvoices.number, customerId: salesInvoices.customerId }).from(salesInvoices).where(eq(salesInvoices.id, same.id));
          if (inv) await flagInvoiceParty(inv, party, childText(v.node, "PARTYGSTIN"));
        }
        return;
      }
      // v10: no bill of this vendor has the number, but a bill of another CRM vendor does: the vendor was probably
      // typed differently in the CRM (flag only; what the import does next is unchanged)
      if (base === "purchase") {
        try {
          const others = await db.select({ id: purchaseInvoices.id, invoiceNo: purchaseInvoices.invoiceNo, vendorId: purchaseInvoices.vendorId }).from(purchaseInvoices)
            .where(and(eq(purchaseInvoices.company, crm), ne(purchaseInvoices.status, "cancelled"), sql`lower(${purchaseInvoices.invoiceNo}) = lower(${no})`, p.id > 0 ? ne(purchaseInvoices.vendorId, p.id) : undefined))
            .limit(5);
          for (const o of others) await flagPurchaseParty(o, party, childText(v.node, "PARTYGSTIN"));
        } catch (e) {
          console.error("[tally] purchase vendor check failed", e);
        }
      }

      bump(kindKey);
      if (dryRun || p.id < 0) { planned(ctx, { entityType, entityId: null, label, action: "import", amount: total }); return; }
      const notes = `Brought in from Tally (${v.type} ${v.number})${v.narration ? `: ${v.narration}` : ""}`.slice(0, 1000);
      if (base === "sales") {
        const [inv] = await db.insert(salesInvoices).values({
          company: crm, number: no, customerId: p.id, invoiceDate: date, dueDate: addDays(date, p.terms), subtotal, taxAmount: tax, total,
          status: "issued", docType: tax > 0.005 ? "tax_invoice" : "bill_of_supply", notes,
        }).returning({ id: salesInvoices.id });
        await insertSalesLines(inv.id, lines, rate);
        await link(inv.id);
      } else if (base === "purchase") {
        const [pi] = await db.insert(purchaseInvoices).values({
          company: crm, vendorId: p.id, invoiceNo: no, invoiceDate: date, dueDate: addDays(date, p.terms), subtotal, taxAmount: tax, total, status: "posted", notes,
        }).returning({ id: purchaseInvoices.id });
        await insertPurchaseLines(pi.id, lines, rate);
        await link(pi.id);
      } else if (base === "credit_note") {
        const against = await billAgainst(v, party, "sales");
        const [cn] = await db.insert(salesReturns).values({
          company: crm, number: no, customerId: p.id, salesInvoiceId: against, date, reason: "other", notes, subtotal, taxAmount: tax, total, status: "posted",
        }).returning({ id: salesReturns.id });
        for (const l of lines) {
          await db.insert(salesReturnLines).values({ returnId: cn.id, itemId: l.item ? await ensureItem(l.item) : null, description: l.description, qty: l.qty, rate: l.rate, gstRate: rate, amount: l.amount, restock: false });
        }
        await link(cn.id);
      } else {
        const against = await billAgainst(v, party, "purchase");
        const [dn] = await db.insert(purchaseReturns).values({
          company: crm, number: no, vendorId: p.id, purchaseInvoiceId: against, date, reason: notes, subtotal, taxAmount: tax, total, status: "posted",
        }).returning({ id: purchaseReturns.id });
        for (const l of lines) {
          const itemId = (l.item ? await ensureItem(l.item) : null) ?? await placeholderItem();
          await db.insert(purchaseReturnLines).values({ returnId: dn.id, itemId, qty: l.qty, rate: l.rate, gstRate: rate, amount: l.amount });
        }
        await link(dn.id);
      }
    }

    async function insertSalesLines(invoiceId: number, lines: { item: string | null; description: string; qty: number; rate: number; amount: number }[], rate: number) {
      for (const l of lines) {
        await db.insert(salesInvoiceLines).values({ invoiceId, itemId: l.item ? await ensureItem(l.item) : null, description: l.description, qty: l.qty, rate: l.rate, gstRate: rate, amount: l.amount });
      }
    }
    async function insertPurchaseLines(invoiceId: number, lines: { item: string | null; description: string; qty: number; rate: number; amount: number }[], rate: number) {
      for (const l of lines) {
        const itemId = (l.item ? await ensureItem(l.item) : null) ?? await placeholderItem();
        await db.insert(purchaseInvoiceLines).values({ invoiceId, itemId, description: l.description, qty: l.qty, rate: l.rate, gstRate: rate, amount: l.amount });
      }
    }

    /** CRM bill a credit / debit note or payment refers to (bill-wise "Agst Ref" name = bill number). */
    async function billAgainst(v: TallyVoucher, party: string, kind: "sales" | "purchase"): Promise<number | null> {
      const names = v.entries.filter((e) => lc(e.ledger) === lc(party)).flatMap((e) => e.bills).filter((b) => /agst/i.test(b.type)).map((b) => b.name);
      if (!names.length) return null;
      if (kind === "sales") {
        const [r] = await db.select({ id: salesInvoices.id }).from(salesInvoices).where(and(eq(salesInvoices.company, crm), inArray(salesInvoices.number, names))).limit(1);
        return r?.id ?? null;
      }
      const p = vend.byName.get(lc(party));
      if (!p || p.id < 0) return null;
      const [r] = await db.select({ id: purchaseInvoices.id }).from(purchaseInvoices).where(and(eq(purchaseInvoices.company, crm), eq(purchaseInvoices.vendorId, p.id), inArray(purchaseInvoices.invoiceNo, names))).limit(1);
      return r?.id ?? null;
    }

    /** A payment to a supplier: settles the bills it names (bill-wise), the rest is kept on account. */
    async function importPayment(v: TallyVoucher, party: string, label: string) {
      const p = await ensureParty("vendor", party);
      const entry = v.entries.find((e) => lc(e.ledger) === lc(party));
      const amount = round2(Math.abs(entry?.amount ?? 0));
      if (amount <= 0) { fail(ctx, "tally_import", null, label, "Payment has no amount", "warning"); return; }
      const mode = v.entries.some((e) => e !== entry && isCash(e.ledger)) ? "cash" : "bank";
      bump("payments");
      if (dryRun || p.id < 0) { planned(ctx, { entityType: "payment", entityId: null, label, action: "import", amount }); return; }
      let left = amount;
      const rows: { purchaseInvoiceId: number | null; amount: number }[] = [];
      for (const b of entry?.bills ?? []) {
        if (!/agst/i.test(b.type) || left <= 0.005) continue;
        const [pi] = await db.select().from(purchaseInvoices).where(and(eq(purchaseInvoices.company, crm), eq(purchaseInvoices.vendorId, p.id), eq(purchaseInvoices.invoiceNo, b.name)));
        if (!pi || pi.status === "cancelled") continue;
        const amt = round2(Math.min(b.amount || left, left, Number(pi.total) - Number(pi.paidAmount)));
        if (amt <= 0) continue;
        await db.update(purchaseInvoices).set({ paidAmount: round2(Number(pi.paidAmount) + amt) }).where(eq(purchaseInvoices.id, pi.id));
        rows.push({ purchaseInvoiceId: pi.id, amount: amt });
        left = round2(left - amt);
      }
      if (left > 0.005) rows.push({ purchaseInvoiceId: null, amount: left });
      for (const r of rows) {
        const [pay] = await db.insert(payments).values({
          company: crm, direction: "out", vendorId: p.id, purchaseInvoiceId: r.purchaseInvoiceId, amount: r.amount, date: v.date!, mode,
          reference: `Tally ${v.number}`.slice(0, 80), notes: `Entered in Tally${r.purchaseInvoiceId ? "" : ", on account"}${v.narration ? `: ${v.narration}` : ""}`.slice(0, 1000),
        }).returning({ id: payments.id });
        await addLink({ entityType: "payment", entityId: pay.id, tallyName: party, tallyGuid: v.guid || `${v.number}|${v.date}|${party}`, tallyVoucherNo: v.number || null, hash: "pulled:out" });
      }
    }
  } catch (e) {
    if (e instanceof ReadError) fail(ctx, "tally_import", null, "Import from Tally", e.message);
    else throw e;
  } finally {
    if (!dryRun && Object.values(imp).some((n) => n > 0)) {
      await audit(db, null, "import", "tally_import", 0, { ...imp, through: st.vouchersThrough });
    }
  }
}

/** The party ledger of a voucher: PARTYLEDGERNAME when it is of the wanted kind, else the first entry that is. */
function partyOf(v: TallyVoucher, isKind: (ledger: string) => boolean): string | null {
  if (v.party && isKind(v.party)) return v.party;
  return v.entries.find((e) => isKind(e.ledger))?.ledger ?? null;
}
