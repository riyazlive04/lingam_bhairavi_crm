/**
 * Refill tracker from invoices. Maintainer: Sirah Digital.
 *
 * When a tax invoice, bill of supply or cash bill is issued, its extinguisher lines keep the customer's register
 * (extinguisher_assets) up to date, so the Refill & HPT Reminder Agent reminds the customer a year later:
 *   - a refill line of N units refills N of the customer's active units of the same type and capacity (rule 8,
 *     the same change as "Record refill"); units missing from the register are added, already refilled;
 *   - a new extinguisher line of N units adds N units, installed on the invoice date, first refill due 12 months
 *     later and pressure test (HPT) due 5 years later.
 * Every change is a refill_services row tied to the invoice (salesInvoiceId), whose notes keep the unit's earlier
 * dates, so cancelling the invoice puts the register back and an approved invoice edit applies it again.
 * Invoices pulled from Tally are history only and change nothing (unless the "refills.fromTallyInvoices" setting
 * is turned on). Matching rules: lib/refill-invoice-match.ts.
 */
import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { amcExtinguisherChecks, extinguisherAssets, items, refillServices, salesInvoiceLines, salesInvoices, settings, tallyLinks } from "@/db/schema";
import { audit } from "./audit";
import { addMonths, fmtDate, round2 } from "./format";
import { HPT_INTERVAL_MONTHS, computeNextDue, refillPatch } from "./refills";
import {
  assetKeys, extinguisherLine, parseServiceMeta, rankAssets, wholeUnits, type ExtLine, type InvoiceServiceMeta,
} from "./refill-invoice-match";
import type { Tx } from "./orders";

type DbOrTx = DB | Tx;

/** Refill cycle for units an invoice adds to the register. */
export const INVOICE_REFILL_INTERVAL_MONTHS = 12;
/** Settings key: when true, invoices pulled from Tally also update the register. Off by default. */
export const TALLY_REFILLS_SETTING = "refills.fromTallyInvoices";

export type InvoiceRefillChange = {
  assetId: number;
  action: "refilled" | "added" | "split" | "supplied";
  qty: number;
  extType: string;
  nextDueDate: string;
};

export type InvoiceRefillResult = {
  /** why nothing was done: cancelled invoice, pulled from Tally, already applied, or no extinguisher lines */
  skipped: null | "cancelled" | "tally" | "already" | "none";
  refilledUnits: number;
  addedUnits: number;
  newUnits: number;
  changes: InvoiceRefillChange[];
};

const emptyResult = (skipped: InvoiceRefillResult["skipped"]): InvoiceRefillResult => ({ skipped, refilledUnits: 0, addedUnits: 0, newUnits: 0, changes: [] });

async function tallyRefillsOn(db: DbOrTx): Promise<boolean> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, TALLY_REFILLS_SETTING)).limit(1);
  return row?.value === true;
}

export async function isPulledFromTally(db: DbOrTx, invoiceId: number): Promise<boolean> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(tallyLinks)
    .where(and(eq(tallyLinks.entityType, "sales_invoice"), eq(tallyLinks.entityId, invoiceId), sql`${tallyLinks.hash} like 'pulled%'`));
  return n > 0;
}

/** The invoice's lines that refill or supply extinguishers, with their whole unit count. */
export async function invoiceExtinguisherLines(db: DbOrTx, invoiceId: number) {
  const rows = await db
    .select({
      id: salesInvoiceLines.id, itemId: salesInvoiceLines.itemId, description: salesInvoiceLines.description, qty: salesInvoiceLines.qty,
      amount: salesInvoiceLines.amount, nextRefillDate: salesInvoiceLines.nextRefillDate, system: items.system, name: items.name, groupName: items.groupName, size: items.size, make: items.make,
    })
    .from(salesInvoiceLines)
    .leftJoin(items, eq(items.id, salesInvoiceLines.itemId))
    .where(eq(salesInvoiceLines.invoiceId, invoiceId))
    .orderBy(asc(salesInvoiceLines.id));
  const out: { ext: ExtLine; units: number; amount: number; description: string; nextRefillDate: string | null }[] = [];
  for (const r of rows) {
    const ext = extinguisherLine(r);
    const units = wholeUnits(Number(r.qty));
    if (ext && units) out.push({ ext, units, amount: Number(r.amount), description: r.description, nextRefillDate: r.nextRefillDate });
  }
  return out;
}

const meta = (m: InvoiceServiceMeta) => JSON.stringify(m);

/**
 * Applies the invoice's extinguisher lines to the customer's register (see the file comment). Runs inside the
 * caller's transaction; does nothing a second time for the same invoice.
 */
export async function applyInvoiceRefills(tx: Tx, invoiceId: number, userId: number | null): Promise<InvoiceRefillResult> {
  const [inv] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
  if (!inv || inv.status === "cancelled") return emptyResult("cancelled");
  if ((await isPulledFromTally(tx, invoiceId)) && !(await tallyRefillsOn(tx))) return emptyResult("tally");
  const [{ done }] = await tx.select({ done: sql<number>`count(*)`.mapWith(Number) }).from(refillServices).where(eq(refillServices.salesInvoiceId, invoiceId));
  if (done > 0) return emptyResult("already");
  const lines = await invoiceExtinguisherLines(tx, invoiceId);
  if (!lines.length) return emptyResult("none");

  const date = inv.invoiceDate;
  const defaultDue = computeNextDue(date, INVOICE_REFILL_INTERVAL_MONTHS);
  const walkName = inv.walkInName?.trim() || null;
  const walkPhone = inv.walkInPhone?.trim() || null;
  const location = (walkName ? `Walk-in: ${walkName}${walkPhone ? `, ${walkPhone}` : ""} (bill ${inv.number})` : `From invoice ${inv.number}`).slice(0, 200);
  const addedNote = walkName
    ? `Added from cash bill ${inv.number} on ${fmtDate(date)} for walk-in buyer ${walkName}${walkPhone ? `, phone ${walkPhone}` : ""}. ` +
      "Reminder e-mails cannot go to a walk-in buyer, so call them when the refill is due."
    : `Added from invoice ${inv.number} on ${fmtDate(date)}.`;

  const assets = await tx.select().from(extinguisherAssets)
    .where(and(eq(extinguisherAssets.customerId, inv.customerId), eq(extinguisherAssets.status, "active")))
    .orderBy(asc(extinguisherAssets.nextDueDate), asc(extinguisherAssets.id));
  const keyed = assets.map((a) => ({ a, k: assetKeys(a.extType, a.capacity) }));
  const used = new Set<number>();
  const res = emptyResult(null);

  const addService = (assetId: number, kind: "refill" | "supply", amount: number | null, m: Omit<InvoiceServiceMeta, "src" | "number">) =>
    tx.insert(refillServices).values({
      assetId, date, kind, salesInvoiceId: invoiceId, userId, amount: amount == null ? null : round2(amount),
      notes: meta({ src: "invoice", number: inv.number, ...m }),
    });
  const newAsset = async (ext: ExtLine, qty: number, refilled: boolean, nextDue: string) => {
    const [row] = await tx.insert(extinguisherAssets).values({
      customerId: inv.customerId, location, extType: ext.extType, capacity: ext.capacity, make: ext.make, qty,
      installDate: refilled ? null : date, lastRefillDate: refilled ? date : null, refillIntervalMonths: INVOICE_REFILL_INTERVAL_MONTHS,
      nextDueDate: nextDue, hptDueDate: refilled ? null : addMonths(date, HPT_INTERVAL_MONTHS), status: "active", notes: addedNote,
    }).returning({ id: extinguisherAssets.id });
    return row.id;
  };

  for (const { ext, units, amount, description, nextRefillDate } of lines) {
    const perUnit = units > 0 ? amount / units : 0;
    // the date typed on the line wins; else invoice date + 12 months (units already in the register: their own interval)
    const nextDue = nextRefillDate && nextRefillDate > date ? nextRefillDate : defaultDue;
    const lineDue = (a: { refillIntervalMonths: number; status: string }) => {
      const p = refillPatch(a, "refill", date);
      return nextRefillDate && nextRefillDate > date ? { ...p, nextDueDate: nextRefillDate } : p;
    };
    if (ext.mode === "new") {
      const id = await newAsset(ext, units, false, nextDue);
      await addService(id, "supply", amount, { qty: units, created: true, splitFrom: null, prev: null });
      res.newUnits += units;
      res.changes.push({ assetId: id, action: "supplied", qty: units, extType: ext.extType, nextDueDate: nextDue });
      continue;
    }
    let left = units;
    const cands = rankAssets(
      keyed.filter(({ a, k }) => !used.has(a.id) && k.kind === ext.kindKey && k.cap === ext.capKey).map(({ a }) => a),
      { make: ext.make, description },
    );
    for (const a of cands) {
      if (left <= 0) break;
      used.add(a.id);
      // a back-dated invoice older than the unit's last refill is recorded but does not move its dates back
      const patch: { lastRefillDate?: string; nextDueDate?: string } = !a.lastRefillDate || a.lastRefillDate <= date ? lineDue(a) : {};
      if (a.qty <= left) {
        if (Object.keys(patch).length) await tx.update(extinguisherAssets).set(patch).where(eq(extinguisherAssets.id, a.id));
        await addService(a.id, "refill", perUnit * a.qty, {
          qty: a.qty, created: false, splitFrom: null, prev: { lastRefillDate: a.lastRefillDate, nextDueDate: a.nextDueDate, installDate: a.installDate },
        });
        left -= a.qty;
        res.refilledUnits += a.qty;
        res.changes.push({ assetId: a.id, action: "refilled", qty: a.qty, extType: a.extType, nextDueDate: patch.nextDueDate ?? a.nextDueDate });
      } else {
        // only some of a multi-unit line were refilled: split them off so each part keeps its own due date
        await tx.update(extinguisherAssets).set({ qty: a.qty - left }).where(eq(extinguisherAssets.id, a.id));
        const [row] = await tx.insert(extinguisherAssets).values({
          customerId: a.customerId, location: a.location, extType: a.extType, make: a.make, qty: left, installDate: a.installDate,
          lastRefillDate: a.lastRefillDate, refillIntervalMonths: a.refillIntervalMonths, nextDueDate: a.nextDueDate, hptDueDate: a.hptDueDate,
          status: "active", notes: a.notes, contractId: a.contractId, site: a.site, capacity: a.capacity, sortOrder: a.sortOrder,
          ...patch,
        }).returning({ id: extinguisherAssets.id });
        await addService(row.id, "refill", perUnit * left, { qty: left, created: true, splitFrom: a.id, prev: null });
        res.refilledUnits += left;
        res.changes.push({ assetId: row.id, action: "split", qty: left, extType: a.extType, nextDueDate: patch.nextDueDate ?? a.nextDueDate });
        left = 0;
      }
    }
    if (left > 0) {
      const id = await newAsset(ext, left, true, nextDue);
      await addService(id, "refill", perUnit * left, { qty: left, created: true, splitFrom: null, prev: null });
      res.addedUnits += left;
      res.changes.push({ assetId: id, action: "added", qty: left, extType: ext.extType, nextDueDate: nextDue });
    }
  }
  return res;
}

export type InvoiceRefillUndo = { services: number; restored: number; retired: number; removed: number; merged: number };

/**
 * Takes back what the invoice did to the register: its service rows go, refilled units get their earlier dates
 * back (unless a later refill moved them since), and units the invoice added are retired on a cancellation
 * (removed when an edit is applied again) unless they have other service history. Split units go back to
 * the line they came from.
 */
export async function undoInvoiceRefills(tx: Tx, invoiceId: number, mode: "cancel" | "edit"): Promise<InvoiceRefillUndo> {
  const out: InvoiceRefillUndo = { services: 0, restored: 0, retired: 0, removed: 0, merged: 0 };
  const rows = await tx.select().from(refillServices).where(eq(refillServices.salesInvoiceId, invoiceId)).orderBy(sql`${refillServices.id} desc`);
  for (const r of rows) {
    const m = parseServiceMeta(r.notes);
    if (!m) continue;
    await tx.delete(refillServices).where(eq(refillServices.id, r.id));
    out.services++;
    const [a] = await tx.select().from(extinguisherAssets).where(eq(extinguisherAssets.id, r.assetId));
    if (!a) continue;
    if (m.created) {
      const [{ n }] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(refillServices).where(eq(refillServices.assetId, a.id));
      const [{ c }] = await tx.select({ c: sql<number>`count(*)`.mapWith(Number) }).from(amcExtinguisherChecks).where(eq(amcExtinguisherChecks.assetId, a.id));
      if (n + c > 0) continue;
      const [src] = m.splitFrom ? await tx.select().from(extinguisherAssets).where(eq(extinguisherAssets.id, m.splitFrom)) : [];
      if (src) {
        await tx.update(extinguisherAssets).set({ qty: src.qty + a.qty }).where(eq(extinguisherAssets.id, src.id));
        await tx.delete(extinguisherAssets).where(eq(extinguisherAssets.id, a.id));
        out.merged++;
      } else if (mode === "edit") {
        await tx.delete(extinguisherAssets).where(eq(extinguisherAssets.id, a.id));
        out.removed++;
      } else {
        const note = `Retired: invoice ${m.number} was cancelled.`;
        await tx.update(extinguisherAssets).set({ status: "retired", notes: a.notes ? `${a.notes}\n${note}`.slice(0, 2000) : note }).where(eq(extinguisherAssets.id, a.id));
        out.retired++;
      }
    } else if (m.prev && a.lastRefillDate === r.date) {
      await tx.update(extinguisherAssets).set({ lastRefillDate: m.prev.lastRefillDate, nextDueDate: m.prev.nextDueDate }).where(eq(extinguisherAssets.id, a.id));
      out.restored++;
    }
  }
  return out;
}

/** Runs `fn` in a savepoint: a failure is logged and rolled back, and never stops the invoice itself. */
export async function refillSafely<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<T | null> {
  try {
    return await tx.transaction((sp) => fn(sp as unknown as Tx));
  } catch (e) {
    console.error("refill tracker update from invoice failed", e);
    return null;
  }
}

/** Audit entries for what an invoice changed in the register (one on the invoice, one per unit). */
export async function auditInvoiceRefills(db: DB, userId: number | null, invoiceId: number, r: InvoiceRefillResult | null, undo?: InvoiceRefillUndo | null) {
  if (undo && undo.services > 0) await audit(db, userId, "refill_tracker_undo", "sales_invoice", invoiceId, undo);
  if (!r || !r.changes.length) return;
  await audit(db, userId, "refill_tracker", "sales_invoice", invoiceId, {
    refilledUnits: r.refilledUnits, addedUnits: r.addedUnits, newUnits: r.newUnits, changes: r.changes,
  });
  for (const c of r.changes) {
    await audit(db, userId, c.action === "refilled" ? "update" : "create", "extinguisher_asset", c.assetId, {
      fromInvoice: invoiceId, action: c.action, qty: c.qty, extType: c.extType, nextDueDate: c.nextDueDate,
    });
  }
}

export type InvoiceRefillUnit = {
  assetId: number;
  extType: string;
  qty: number;
  location: string | null;
  nextDueDate: string;
  status: string;
  kind: "refilled" | "added" | "supplied";
};

/** What the invoice did to the register, for the "Refill tracker" card on the invoice page. */
export async function invoiceRefillSummary(db: DbOrTx, invoiceId: number): Promise<InvoiceRefillUnit[]> {
  const rows = await db
    .select({
      assetId: refillServices.assetId, kind: refillServices.kind, notes: refillServices.notes, extType: extinguisherAssets.extType,
      location: extinguisherAssets.location, nextDueDate: extinguisherAssets.nextDueDate, status: extinguisherAssets.status,
    })
    .from(refillServices)
    .innerJoin(extinguisherAssets, eq(extinguisherAssets.id, refillServices.assetId))
    .where(eq(refillServices.salesInvoiceId, invoiceId))
    .orderBy(asc(refillServices.id));
  return rows.flatMap((r) => {
    const m = parseServiceMeta(r.notes);
    if (!m) return [];
    const kind: InvoiceRefillUnit["kind"] = r.kind === "supply" ? "supplied" : m.created && !m.splitFrom ? "added" : "refilled";
    return [{ assetId: r.assetId, extType: r.extType, qty: m.qty, location: r.location, nextDueDate: r.nextDueDate, status: r.status, kind }];
  });
}
