"use server";
/**
 * Re-check today's prices on a quotation and, if wanted, move its cost snapshot to today's costs.
 * Client review 30 Nov 2026, topic 11. Maintainer: Sirah Digital.
 *
 * - recheckPrices: compares each item line's cost snapshot (rule 10) with the item's latest cost now (rule 1),
 *   saves the comparison in quotation_price_checks (applied = false). Nothing on the quotation changes.
 * - applyPriceCheck: writes the checked costs (costRate, costDate, costVendorId, costSource) to the lines.
 *   Selling rates stay as they are. Rule 11 approval is re-evaluated exactly like an edit.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { quotationLines, quotationPriceChecks, quotations } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";
import { canSeeBuyingCost } from "@/lib/rbac";
import { approvalAfterChange, approvalReasons, computeQuoteTotals, getPricingSettings, parseApprovalStatus, type ApprovalStatus } from "@/lib/pricing";
import { isEditableStatus } from "@/lib/quotations";
import { computeEstimate, getEstimateSettings, parseCheckDetails, recheckEstimate } from "@/lib/estimate";
import { currentCostInputs } from "@/lib/estimate-data";

const idSchema = z.coerce.number().int().positive();

function withMsg(path: string, key: "ok" | "err", msg: string, hash = "") {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}${hash}`;
}

/** Same approval columns as an edit (quotations/actions.ts approvalPatch). */
function approvalPatch(next: ApprovalStatus, prev: string, userId: number) {
  if (next === prev) return {};
  if (next === "pending") {
    return { approvalStatus: next, approvalRequestedAt: new Date(), approvalRequestedBy: userId, approvedBy: null, approvedAt: null, approvalNote: "Costs updated to today's prices after approval, needs a fresh approval" };
  }
  if (next === "not_required") return { approvalStatus: next, approvedBy: null, approvedAt: null };
  return { approvalStatus: next };
}

export async function recheckPrices(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = `/quotations/${id}?tab=estimate`;
  let target: string;
  try {
    if (!canSeeBuyingCost(user.role)) throw new Error("You cannot see buying prices");
    const db = await getDb();
    const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
    if (!q) throw new Error("Quotation not found");
    if (!isEditableStatus(q.status)) throw new Error("Prices can only be re-checked on a draft, sent or negotiation quotation");
    const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, id));
    const inputs = await currentCostInputs(db, lines);
    if (!inputs.length) throw new Error("This quotation has no item lines to re-check");
    const settings = await getEstimateSettings(db);
    const r = recheckEstimate(lines, q.discountPct, settings, inputs);
    const [row] = await db.insert(quotationPriceChecks).values({
      quotationId: id, userId: user.id,
      costBefore: r.before.totalCost, costAfter: r.after.totalCost,
      marginPctBefore: r.before.marginPct, marginPctAfter: r.after.marginPct,
      details: r.details, applied: false,
    }).returning({ id: quotationPriceChecks.id });
    await audit(db, user.id, "create", "quotation_price_check", row.id, {
      quotationId: id, costBefore: r.before.totalCost, costAfter: r.after.totalCost, marginBefore: r.before.marginPct, marginAfter: r.after.marginPct,
    });
    revalidatePath(`/quotations/${id}`);
    target = withMsg(back, "ok", r.headline, "#price-check");
  } catch (e) {
    target = withMsg(back, "err", publicError(e, "Could not re-check prices"), "#price-check");
  }
  redirect(target);
}

export async function applyPriceCheck(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const checkId = idSchema.parse(form.get("checkId"));
  const back = `/quotations/${id}?tab=estimate`;
  let target: string;
  try {
    if (!canSeeBuyingCost(user.role)) throw new Error("You cannot see buying prices");
    const db = await getDb();
    const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
    if (!q) throw new Error("Quotation not found");
    if (!isEditableStatus(q.status)) throw new Error("Costs can only be updated on a draft, sent or negotiation quotation");
    const [check] = await db.select().from(quotationPriceChecks)
      .where(eq(quotationPriceChecks.quotationId, id)).orderBy(desc(quotationPriceChecks.createdAt), desc(quotationPriceChecks.id)).limit(1);
    if (!check || check.id !== checkId) throw new Error("A newer re-check exists. Use the latest one");
    if (check.applied) throw new Error("These prices are already on the quotation");

    const details = parseCheckDetails(check.details);
    const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, id));
    const byId = new Map(lines.map((l) => [l.id, l]));
    let updated = 0, skipped = 0;
    const settings = await getEstimateSettings(db);
    const pricing = await getPricingSettings(db);
    const result = await db.transaction(async (tx) => {
      for (const d of details) {
        const l = byId.get(d.lineId);
        // the line was edited since the check: leave it alone
        if (!l || l.itemId !== d.itemId || Math.abs(Number(l.costRate) - d.oldRate) > 0.005) { skipped++; continue; }
        if (Math.abs(d.newRate - d.oldRate) <= 0.005 && (l.costDate ?? null) === d.newDate && (l.costVendorId ?? null) === d.newVendorId && l.costSource === d.newSource) continue;
        await tx.update(quotationLines).set({ costRate: d.newRate, costDate: d.newDate, costVendorId: d.newVendorId, costSource: d.newSource })
          .where(and(eq(quotationLines.id, d.lineId), eq(quotationLines.quotationId, id)));
        byId.set(d.lineId, { ...l, costRate: d.newRate, costDate: d.newDate, costVendorId: d.newVendorId, costSource: d.newSource });
        updated++;
      }
      const newLines = [...byId.values()];
      const t = computeQuoteTotals(newLines, q.discountPct, q.gstPct);
      // rule 11: same as an edit. Approved goes back to pending if it still needs approval; no longer needed clears it.
      const needs = approvalReasons(newLines, { mode: pricing.approvalMode, noApprovalBelow: pricing.noApprovalBelow, minMarginPct: pricing.minMarginPct, discountPct: q.discountPct, gstPct: q.gstPct }).length > 0;
      const prev = parseApprovalStatus(q.approvalStatus);
      const next = updated ? approvalAfterChange(prev, needs) : prev;
      await tx.update(quotations).set({ costTotal: t.cost, ...approvalPatch(next, prev, user.id) }).where(eq(quotations.id, id));
      await tx.update(quotationPriceChecks).set({ applied: true }).where(eq(quotationPriceChecks.id, checkId));
      return { prev, next, needs, after: computeEstimate(newLines, q.discountPct, settings) };
    });
    await audit(db, user.id, "update", "quotation", id, { priceCheckApplied: checkId, lines: updated, skipped, marginAfter: result.after.marginPct });
    if (result.next !== result.prev) {
      await audit(db, user.id, "update", "quotation", id, { approval: result.next, from: result.prev, reason: "costs updated to today's prices" });
    }
    revalidatePath("/quotations");
    revalidatePath(`/quotations/${id}`);
    revalidatePath("/");
    let msg = `Costs updated on ${updated} line${updated === 1 ? "" : "s"}. Selling prices are unchanged. Margin is now ${result.after.marginPct.toFixed(1)}%`;
    if (skipped) msg += `. ${skipped} line${skipped === 1 ? " was" : "s were"} edited since the check and left as they are`;
    if (result.next === "pending" && result.prev !== "pending") msg += ". It is back with the admin for approval";
    else if (result.needs && result.next !== "approved" && result.next !== "pending") msg += ". This quotation now needs approval before it can be sent";
    target = withMsg(back, "ok", msg, "#price-check");
  } catch (e) {
    target = withMsg(back, "err", publicError(e, "Could not update the costs"), "#price-check");
  }
  redirect(target);
}
