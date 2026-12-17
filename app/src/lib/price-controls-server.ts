/**
 * v5 price controls: database side (floors on lines, negotiations, credit exposure). Maintainer: Sirah Digital.
 * Pure rules live in ./price-controls. Every check here runs on the server; the UI only mirrors it.
 */
import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { auditLog, items, priceCategories, quotationLines, quotationNegotiations, quotations } from "@/db/schema";
import type { Role } from "./constants";
import { customerAdvances, netDueOf, openSalesInvoices } from "./billing";
import { round2 } from "./format";
import { getEstimateSettings } from "./estimate";
import { buildOwnerReview, type OwnerReview } from "./owner-review";
import { computeQuoteTotals, getPricingSettings, parseApprovalStatus, type PricingSettings } from "./pricing";
import { isEditableStatus } from "./quotations";
import { canSeeBuyingCost, discountTierFor } from "./rbac";
import { openCreditNotes } from "./returns";
import {
  checkFloors, creditCheck, discountCovered, floorBlockReasons, isQuoteLocked, lineFloorRate, quoteApprovalReasons, requiredTier, resolveFloorPct,
  tierCovers, TIER_LABEL, type DiscountTier, type FloorCheck,
} from "./price-controls";

type Quote = typeof quotations.$inferSelect;
type Line = typeof quotationLines.$inferSelect;

/**
 * Business-rule refusal. A plain Error on purpose: publicError() shows plain Error messages in the ?err= flash.
 * Messages never contain cost or floor amounts.
 */
export const PriceControlError = Error;

/** Audit entry with a field-level before/after diff in audit_log.changes. Never throws. */
export async function auditChange(
  db: DB, userId: number | null, action: string, entityType: string, entityId: number | null,
  details: Record<string, unknown>, changes?: Record<string, [unknown, unknown]>,
) {
  try {
    await db.insert(auditLog).values({ userId, action, entityType, entityId, details, changes: changes ?? null });
  } catch (e) {
    console.error("audit failed", e);
  }
}

// ---------------------------------------------------------------- line floors
/** itemId -> { categoryId, floorPct } using the item override, else its active category. */
export async function floorConfig(db: DB, itemIds: number[]) {
  const ids = [...new Set(itemIds)];
  const out = new Map<number, { categoryId: number | null; floorPct: number | null }>();
  if (!ids.length) return out;
  const rows = await db.select({ id: items.id, categoryId: items.categoryId, floorPct: items.floorMarkupPct }).from(items).where(inArray(items.id, ids));
  const cats = await categoryFloors(db);
  for (const r of rows) out.set(r.id, { categoryId: r.categoryId, floorPct: resolveFloorPct(r.floorPct, r.categoryId != null ? cats.get(r.categoryId) : null) });
  return out;
}

/** categoryId -> floor markup % for active categories. */
async function categoryFloors(db: DB) {
  const cats = await db.select({ id: priceCategories.id, floor: priceCategories.floorMarkupPct }).from(priceCategories).where(eq(priceCategories.active, true));
  return new Map(cats.map((c) => [c.id, c.floor]));
}

/**
 * Adds lineFloor (and categoryId) to quotation line rows about to be saved: floor = cost x (1 + floor%).
 * A manual line keeps a category it already had (prevCategory), so it still gets that category's floor.
 */
export async function withLineFloors<T extends { itemId: number | null; costRate: number; categoryId?: number | null }>(
  db: DB, rows: T[],
): Promise<(T & { lineFloor: number | null; categoryId: number | null })[]> {
  const cfg = await floorConfig(db, rows.map((r) => r.itemId).filter((x): x is number => x != null));
  const cats = rows.some((r) => r.itemId == null && r.categoryId != null) ? await categoryFloors(db) : new Map<number, number>();
  return rows.map((r) => {
    if (r.itemId != null) {
      const c = cfg.get(r.itemId);
      return { ...r, categoryId: c?.categoryId ?? null, lineFloor: lineFloorRate(r.costRate, c?.floorPct ?? null) };
    }
    const categoryId = r.categoryId ?? null;
    return { ...r, categoryId, lineFloor: lineFloorRate(r.costRate, categoryId != null ? cats.get(categoryId) ?? null : null) };
  });
}

/** Recomputes the stored floors of a quotation's lines from their cost snapshots (drafts only; issued quotes keep theirs). */
export async function refreshLineFloors(db: DB, quotationId: number) {
  const ls = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, quotationId));
  const next = await withLineFloors(db, ls);
  let changed = 0;
  for (const l of next) {
    const prev = ls.find((x) => x.id === l.id);
    if (prev && (prev.lineFloor !== l.lineFloor || prev.categoryId !== l.categoryId)) {
      await db.update(quotationLines).set({ lineFloor: l.lineFloor, categoryId: l.categoryId }).where(eq(quotationLines.id, l.id));
      changed++;
    }
  }
  return changed;
}

// ---------------------------------------------------------------- floor check of a saved quote
export function targetMarginOf(q: Pick<Quote, "targetMarginPct">, pricing: PricingSettings) {
  return q.targetMarginPct ?? pricing.targetMarginPct;
}

export function floorCheckFor(q: Pick<Quote, "discountPct" | "fixedOverheadAmount" | "targetMarginPct">, lines: readonly Line[], pricing: PricingSettings, discountPct = q.discountPct): FloorCheck {
  return checkFloors(lines, { discountPct, fixedOverhead: q.fixedOverheadAmount, targetMarginPct: targetMarginOf(q, pricing) });
}

export async function quoteNegotiations(db: DB, quotationId: number) {
  return db.select().from(quotationNegotiations).where(eq(quotationNegotiations.quotationId, quotationId))
    .orderBy(desc(quotationNegotiations.createdAt), desc(quotationNegotiations.id));
}

/**
 * Check before a quote is issued, sent, emailed or won (server side). Nothing is hard-blocked once the owner has
 * approved the quotation (owner meeting 17 Dec 2026); until then:
 * - the discount must be 0 or covered by an approved / auto negotiation;
 * - a line below its floor, or a total below the project floor, needs the owner's approval first.
 * Closed quotes (won / lost / expired) are history and are not re-checked.
 */
export async function assertPriceControls(db: DB, q: Quote, what: string) {
  if (!isEditableStatus(q.status)) return;
  if (parseApprovalStatus(q.approvalStatus) === "approved") return; // the owner decided, with the warnings in front of them
  const pricing = await getPricingSettings(db);
  if (!isQuoteLocked(q)) await refreshLineFloors(db, q.id);
  const [lines, negs] = await Promise.all([
    db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id)),
    quoteNegotiations(db, q.id),
  ]);
  if (!discountCovered(q.discountPct, negs)) {
    throw new PriceControlError(`The ${q.discountPct}% discount has not been approved. Request it from the Discount and negotiation card before you ${what}`);
  }
  const reasons = floorBlockReasons(floorCheckFor(q, lines, pricing));
  if (reasons.length) {
    throw new PriceControlError(`${reasons.join(". ")}. It needs the owner's approval: use “Request approval” on the Approval card before you ${what}`);
  }
}

/** Why this saved quotation needs the owner's approval now (rule 11 reasons and floors). Empty = it does not. */
export async function approvalReasonsForQuote(db: DB, q: Quote, pricing?: PricingSettings, lines?: readonly Line[]) {
  const p = pricing ?? await getPricingSettings(db);
  const ls = lines ?? await db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id));
  return quoteApprovalReasons(ls, p, q);
}

/** The owner's review of a quotation at a discount (default: its own): estimate, lines under cost or floor, warnings. */
export async function ownerReviewFor(db: DB, q: Quote, discountPct = q.discountPct, lines?: readonly Line[]): Promise<OwnerReview> {
  const [pricing, estimate, ls] = await Promise.all([
    getPricingSettings(db),
    getEstimateSettings(db),
    lines ? Promise.resolve(lines) : db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id)),
  ]);
  return buildOwnerReview(ls, {
    discountPct, minMarginPct: pricing.minMarginPct, ownerLimitPct: pricing.discountTiers.owner,
    fixedOverhead: q.fixedOverheadAmount, targetMarginPct: targetMarginOf(q, pricing), estimate,
  });
}

/** The owner confirmed the warnings in the popup (hidden field set by the confirm dialog). */
export const ownerConfirmed = (form: FormData) => form.get("ownerOverride") === "1";

/**
 * Refuses an owner decision that has warnings the owner has not confirmed yet (the popup normally asks first).
 * Returns the confirmed warnings, for the history.
 */
export function assertOwnerConfirmed(warnings: string[], confirmed: boolean): string[] {
  if (warnings.length && !confirmed) {
    throw new PriceControlError(`Please confirm before approving: ${warnings.join(". ")}`);
  }
  return warnings;
}

// ---------------------------------------------------------------- discounts typed in the editor
/**
 * A discount changed in the quotation editor. Returns the tier when the user may grant it themselves
 * (recorded as an `auto` negotiation after the save), null when nothing needs recording, or throws.
 * The owner may type any discount; others up to their own limit (more goes through “Request discount”).
 */
export async function checkEditorDiscount(db: DB, role: Role, existing: Quote | null, discountPct: number): Promise<DiscountTier | null> {
  const prev = existing?.discountPct ?? 0;
  if (Math.abs(discountPct - prev) < 1e-9 || discountPct <= 0) return null;
  const pricing = await getPricingSettings(db);
  const tier = requiredTier(discountPct, pricing.discountTiers, pricing.salesDiscountEnabled);
  if (tier === "none") return null;
  if (existing && discountCovered(discountPct, await quoteNegotiations(db, existing.id))) return null;
  if (tierCovers(discountTierFor(role), tier)) return tier;
  throw new PriceControlError(`A ${discountPct}% discount needs ${TIER_LABEL[tier].toLowerCase()} approval. Save the quotation without it, then use “Request discount” on the quotation page`);
}

/** Records a discount the user granted within their own limit (status auto). */
export async function recordAutoDiscount(db: DB, userId: number, quotationId: number, discountPct: number, tier: DiscountTier, note: string) {
  const [q] = await db.select().from(quotations).where(eq(quotations.id, quotationId));
  const ls = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, quotationId));
  const t = computeQuoteTotals(ls, discountPct, q?.gstPct ?? 0);
  const [n] = await db.insert(quotationNegotiations).values({
    quotationId, discountPct, proposedPrice: t.taxable, reason: note, requestedBy: userId, approverId: userId,
    approverTier: tier, status: "auto", decisionNote: "Within the user's own discount limit", decidedAt: new Date(),
  }).returning({ id: quotationNegotiations.id });
  await auditChange(db, userId, "create", "quotation_negotiation", n.id, { quotationId, status: "auto", tier, discountPct }, { discountPct: [q?.discountPct ?? 0, discountPct] });
  return n.id;
}

/**
 * Revise: the new revision takes the latest approved / auto discount of the old one (so an approval given while the
 * quote was issued reaches the customer through a proper revision) and copies those approvals across.
 */
export async function carryNegotiations(db: DB, fromId: number, toId: number) {
  const negs = (await db.select().from(quotationNegotiations).where(and(
    eq(quotationNegotiations.quotationId, fromId), inArray(quotationNegotiations.status, ["approved", "auto"]),
  )).orderBy(asc(quotationNegotiations.id)));
  if (!negs.length) return null;
  await db.insert(quotationNegotiations).values(negs.map((n) => ({
    quotationId: toId, discountPct: n.discountPct, proposedPrice: n.proposedPrice, reason: n.reason, customerRequest: n.customerRequest,
    paymentTerms: n.paymentTerms, requestedBy: n.requestedBy, approverId: n.approverId, approverTier: n.approverTier, status: n.status,
    decisionNote: [n.decisionNote, "Carried over from the previous revision"].filter(Boolean).join(". "), createdAt: n.createdAt, decidedAt: n.decidedAt,
  })));
  const latest = negs[negs.length - 1];
  const [q] = await db.select().from(quotations).where(eq(quotations.id, toId));
  if (!q || Math.abs(q.discountPct - latest.discountPct) < 1e-9) return null;
  const ls = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, toId));
  const t = computeQuoteTotals(ls, latest.discountPct, q.gstPct);
  await db.update(quotations).set({
    discountPct: latest.discountPct, subtotalSupply: t.supply, subtotalErection: t.erection, costTotal: t.cost, taxAmount: t.tax, grandTotal: t.grand,
  }).where(eq(quotations.id, toId));
  return latest.discountPct;
}

// ---------------------------------------------------------------- credit limit
/** Customer's net due (invoices due - open credit notes - unapplied advances) against their credit limit, plus this order. */
export async function customerCredit(db: DB, customerId: number, creditLimit: number, orderValue: number) {
  const [inv, cns, advs] = await Promise.all([
    openSalesInvoices(db, { customerId }),
    openCreditNotes(db, { customerId }),
    customerAdvances(db, { customerId, openOnly: true }),
  ]);
  const due = round2(inv.reduce((s, i) => s + i.outstanding, 0));
  const net = netDueOf(due, round2(cns.reduce((s, n) => s + n.balance, 0)), round2(advs.reduce((s, a) => s + a.balance, 0)));
  return creditCheck(creditLimit, net, orderValue);
}

/** What a viewer may see of a floor check: numbers only for buying-cost roles. */
export function floorSummaryFor(role: Role, c: FloorCheck) {
  return canSeeBuyingCost(role)
    ? { ok: c.ok, reasons: floorBlockReasons(c), numbers: c }
    : { ok: c.ok, reasons: floorBlockReasons(c), numbers: null };
}
