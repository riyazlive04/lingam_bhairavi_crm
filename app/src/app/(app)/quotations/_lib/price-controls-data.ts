/** v5 price controls: data for the quotation page's negotiation card and the won form. Maintainer: Sirah Digital. */
import "server-only";
import { eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { quotationLines, quotations, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import { getPricingSettings } from "@/lib/pricing";
import { isEditableStatus } from "@/lib/quotations";
import { canSeeBuyingCost, discountTierFor } from "@/lib/rbac";
import { floorBlockReasons, isQuoteLocked } from "@/lib/price-controls";
import { customerCredit, floorCheckFor, quoteNegotiations, targetMarginOf } from "@/lib/price-controls-server";
import type { NegotiationCard, NegotiationRow } from "../_components/negotiation-card";

type Quote = typeof quotations.$inferSelect;
type CardProps = Parameters<typeof NegotiationCard>[0];

/** Props for <NegotiationCard>, or null when there is nothing to show. Cost figures only for buying-cost roles. */
export async function negotiationCardData(db: DB, q: Quote, user: { id: number; role: Role }, writable: boolean): Promise<CardProps | null> {
  const open = isEditableStatus(q.status);
  const negs = await quoteNegotiations(db, q.id);
  if (!open && !negs.length) return null;
  const [pricing, lines] = await Promise.all([
    getPricingSettings(db),
    db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id)),
  ]);
  const ids = [...new Set(negs.flatMap((n) => [n.requestedBy, n.approverId]).filter((x): x is number => x != null))];
  const names = new Map((ids.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)) : []).map((u) => [u.id, u.name]));
  const check = floorCheckFor(q, lines, pricing);
  const rows: NegotiationRow[] = negs.map((n) => ({
    id: n.id, discountPct: n.discountPct, proposedPrice: n.proposedPrice, reason: n.reason, customerRequest: n.customerRequest,
    paymentTerms: n.paymentTerms, requestedBy: n.requestedBy, requestedByName: n.requestedBy ? names.get(n.requestedBy) ?? null : null,
    approverName: n.approverId ? names.get(n.approverId) ?? null : null, approverTier: n.approverTier, status: n.status,
    decisionNote: n.decisionNote, createdAt: n.createdAt, decidedAt: n.decidedAt,
  }));
  return {
    quotationId: q.id, rows, discountPct: q.discountPct, locked: isQuoteLocked(q), open, canRequest: writable, userId: user.id,
    isAdmin: user.role === "admin", myTier: discountTierFor(user.role), tiers: pricing.discountTiers, salesDiscountEnabled: pricing.salesDiscountEnabled,
    floorOk: check.ok, floorReasons: floorBlockReasons(check),
    numbers: canSeeBuyingCost(user.role) ? { ...check, targetMarginPct: targetMarginOf(q, pricing), fixedOverhead: q.fixedOverheadAmount } : null,
    quoteTargetMarginPct: canSeeBuyingCost(user.role) ? q.targetMarginPct : null,
  };
}

/** Credit position for the won form (credit limit 0 = no limit). */
export async function wonCredit(db: DB, q: Quote, creditLimit: number, orderValue: number) {
  return customerCredit(db, q.customerId, creditLimit, orderValue);
}
