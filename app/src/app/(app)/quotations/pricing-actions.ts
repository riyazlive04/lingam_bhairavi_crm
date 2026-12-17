"use server";
/**
 * v5 price controls (Quotation Reference Pack): discount requests and approvals, price categories,
 * the discount policy and an item's price category / floor. Maintainer: Sirah Digital.
 *
 * Discount authority (settings pricing.discountTiers): up to sales% sales (when pricing.salesDiscountEnabled),
 * up to operations% operations, up to owner% owner (admin). Anything above that, or a discount that breaks a line
 * floor or the project floor, goes to the owner, who may approve it after confirming the warnings (popup).
 * Nothing is blocked once the owner approves (owner meeting 17 Dec 2026).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { items, priceCategories, quotationLines, quotationNegotiations, quotations, settings } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { publicError } from "@/lib/errors";
import { assertQuoteInScope } from "@/lib/record-scope-server";
import { approvalAfterChange, computeQuoteTotals, getPricingSettings, parseApprovalStatus } from "@/lib/pricing";
import { closeChangeRequests, closeOwnerApproval, quoteApprovalKey } from "@/lib/owner-approvals";
import { isEditableStatus } from "@/lib/quotations";
import { discountTierFor } from "@/lib/rbac";
import { floorBlockReasons, isQuoteLocked, quoteApprovalReasons, requiredTier, tierCovers, TIER_LABEL, type DiscountTier } from "@/lib/price-controls";
import {
  PriceControlError, approvalReasonsForQuote, assertOwnerConfirmed, auditChange, floorCheckFor, ownerConfirmed, ownerReviewFor, refreshLineFloors,
} from "@/lib/price-controls-server";

const idSchema = z.coerce.number().int().positive();
const reqText = (label: string, max: number) => z.string().trim().min(2, `${label} is required`).max(max);
const optText = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));

function errMsg(e: unknown) {
  if (e instanceof z.ZodError) {
    const i = e.issues[0];
    return i ? `${i.path.length ? i.path.join(".") + ": " : ""}${i.message}` : "Invalid input";
  }
  return publicError(e, "Something went wrong");
}
function withMsg(path: string, key: "ok" | "err", msg: string, hash = "") {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}${hash}`;
}
function revalidateQuote(id: number) {
  revalidatePath("/quotations");
  revalidatePath(`/quotations/${id}`);
}
async function loadQuote(db: DB, id: number) {
  const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
  if (!q) throw new PriceControlError("Quotation not found");
  await assertQuoteInScope(q); // sales only acts on its own quotations
  return q;
}

/**
 * Works out who must approve a discount % on this quote. A discount above the operations limit, or one that takes a
 * line or the total under its floor, goes to the owner (never refused outright).
 */
async function vetDiscount(db: DB, q: typeof quotations.$inferSelect, discountPct: number) {
  const pricing = await getPricingSettings(db);
  const byPct = requiredTier(discountPct, pricing.discountTiers, pricing.salesDiscountEnabled);
  if (byPct === "none") throw new PriceControlError("Enter a discount above 0%");
  if (!isQuoteLocked(q)) await refreshLineFloors(db, q.id);
  const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id));
  const check = floorCheckFor(q, lines, pricing, discountPct);
  const floorReasons = floorBlockReasons(check);
  const tier: DiscountTier = floorReasons.length ? "owner" : byPct;
  return { tier, check, pricing, floorReasons, lines };
}

/**
 * The owner granted or approved a discount: when that leaves the (not yet issued) quote needing approval, the owner's
 * decision counts as the approval too, so nobody has to ask again. The confirmed warnings go into the history.
 */
async function approveQuoteAsOwner(db: DB, quotationId: number, userId: number, note: string, warnings: string[]) {
  const [q] = await db.select().from(quotations).where(eq(quotations.id, quotationId));
  if (!q || isQuoteLocked(q) || !isEditableStatus(q.status)) return false;
  const st = parseApprovalStatus(q.approvalStatus);
  if (st === "approved" || !(await approvalReasonsForQuote(db, q)).length) return false;
  await db.update(quotations).set({
    approvalStatus: "approved", approvedBy: userId, approvedAt: new Date(), approvalNote: note,
    ...(q.approvalRequestedAt ? {} : { approvalRequestedAt: new Date(), approvalRequestedBy: userId }),
  }).where(eq(quotations.id, quotationId));
  await auditChange(db, userId, "update", "quotation", quotationId, {
    approval: "approved", from: st, reason: "with the discount", note, ...(warnings.length ? { override: warnings } : {}),
  });
  await closeOwnerApproval(db, quoteApprovalKey(quotationId));
  await closeChangeRequests(db, quotationId);
  return true;
}

/**
 * Applies an approved / auto discount to a quote that is not issued yet (totals and rule 11 approval are updated).
 * An issued quote is never changed in place: the approval waits for "Revise", which carries it over.
 */
async function applyDiscount(db: DB, q: typeof quotations.$inferSelect, discountPct: number, userId: number) {
  if (isQuoteLocked(q)) return false;
  const lines = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id));
  const t = computeQuoteTotals(lines, discountPct, q.gstPct);
  const pricing = await getPricingSettings(db);
  const needs = quoteApprovalReasons(lines, pricing, { ...q, discountPct }).length > 0;
  const prev = parseApprovalStatus(q.approvalStatus);
  const next = approvalAfterChange(prev, needs);
  const approvalPatch = next === prev ? {} : next === "pending"
    ? { approvalStatus: next, approvalRequestedAt: new Date(), approvalRequestedBy: userId, approvedBy: null, approvedAt: null, approvalNote: "Discount changed after approval, needs a fresh approval" }
    : next === "not_required" ? { approvalStatus: next, approvedBy: null, approvedAt: null } : { approvalStatus: next };
  await db.update(quotations).set({
    discountPct, subtotalSupply: t.supply, subtotalErection: t.erection, costTotal: t.cost, taxAmount: t.tax, grandTotal: t.grand, ...approvalPatch,
  }).where(eq(quotations.id, q.id));
  await auditChange(db, userId, "update", "quotation", q.id, { discount: "applied", ...(next !== prev ? { approval: next, from: prev, reason: "discount" } : {}) },
    { discountPct: [q.discountPct, discountPct], grandTotal: [q.grandTotal, t.grand] });
  return true;
}

// ---------------------------------------------------------------- request / approve / reject / withdraw
const requestSchema = z.object({
  id: idSchema,
  discountPct: z.coerce.number().gt(0, "Enter a discount above 0%").max(100),
  customerRequest: reqText("What the customer asked for", 1000),
  reason: reqText("The reason", 1000),
  paymentTerms: reqText("Payment terms", 500),
});

/** Request a discount. Within the user's own limit it is granted at once (auto); otherwise it waits for the right approver. */
export async function requestDiscount(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = `/quotations/${id}`;
  let target: string;
  try {
    const p = requestSchema.parse(Object.fromEntries(form));
    const db = await getDb();
    const q = await loadQuote(db, p.id);
    if (!isEditableStatus(q.status)) throw new PriceControlError(`A ${q.status} quotation cannot be discounted`);
    const [pending] = await db.select({ id: quotationNegotiations.id }).from(quotationNegotiations)
      .where(and(eq(quotationNegotiations.quotationId, id), eq(quotationNegotiations.status, "pending")));
    if (pending) throw new PriceControlError("A discount request is already waiting for approval. Withdraw it first");
    const { tier, check, floorReasons, lines } = await vetDiscount(db, q, p.discountPct);
    const auto = tierCovers(discountTierFor(user.role), tier);
    // the owner giving it themselves confirms the warnings first (popup), the same as approving one
    const warnings = auto && user.role === "admin" ? assertOwnerConfirmed((await ownerReviewFor(db, q, p.discountPct, lines)).warnings, ownerConfirmed(form)) : [];
    const [n] = await db.insert(quotationNegotiations).values({
      quotationId: id, discountPct: p.discountPct, proposedPrice: check.finalPrice, reason: p.reason, customerRequest: p.customerRequest,
      paymentTerms: p.paymentTerms, requestedBy: user.id, approverTier: tier, status: auto ? "auto" : "pending",
      ...(auto ? { approverId: user.id, decidedAt: new Date(), decisionNote: "Within the user's own discount limit" } : {}),
    }).returning({ id: quotationNegotiations.id });
    await auditChange(db, user.id, "create", "quotation_negotiation", n.id, {
      quotationId: id, status: auto ? "auto" : "pending", tier, discountPct: p.discountPct, ...(warnings.length ? { override: warnings } : {}),
    });
    let msg: string;
    if (auto) {
      const applied = await applyDiscount(db, q, p.discountPct, user.id);
      const approved = applied && user.role === "admin" && await approveQuoteAsOwner(db, id, user.id, `Approved with the ${p.discountPct}% discount`, warnings);
      msg = applied ? `${p.discountPct}% discount applied${approved ? " and the quotation approved" : ""}` : `${p.discountPct}% discount approved. Use Revise to issue the new price`;
    } else {
      msg = `Discount request sent for ${TIER_LABEL[tier].toLowerCase()} approval${floorReasons.length ? ". It takes the price under the minimum, so the owner decides" : ""}`;
    }
    revalidateQuote(id);
    target = withMsg(back, "ok", msg, "#negotiation");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e), "#negotiation");
  }
  redirect(target);
}

const decideSchema = z.object({ negotiationId: idSchema, note: optText(1000) });

async function loadPending(db: DB, negotiationId: number) {
  const [n] = await db.select().from(quotationNegotiations).where(eq(quotationNegotiations.id, negotiationId));
  if (!n) throw new PriceControlError("Discount request not found");
  if (n.status !== "pending") throw new PriceControlError("This discount request has already been decided");
  return n;
}

function assertCanDecide(role: Parameters<typeof discountTierFor>[0], tier: string | null) {
  const needed: DiscountTier = tier === "owner" ? "owner" : tier === "operations" ? "operations" : "sales";
  const mine = discountTierFor(role);
  if (mine === "sales" || !tierCovers(mine, needed)) {
    throw new PriceControlError(`Only ${needed === "owner" ? "the owner" : "operations or the owner"} can decide this discount request`);
  }
}

export async function approveDiscount(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = `/quotations/${id}`;
  let target: string;
  try {
    const p = decideSchema.parse({ negotiationId: form.get("negotiationId"), note: form.get("note") });
    const db = await getDb();
    const n = await loadPending(db, p.negotiationId);
    if (n.quotationId !== id) throw new PriceControlError("Discount request not found");
    assertCanDecide(user.role, n.approverTier);
    const q = await loadQuote(db, id);
    if (!isEditableStatus(q.status)) throw new PriceControlError(`A ${q.status} quotation cannot be discounted`);
    // re-check at decision time: costs, floors or the policy may have changed since the request
    const { tier, lines } = await vetDiscount(db, q, n.discountPct);
    assertCanDecide(user.role, tier);
    const warnings = user.role === "admin" ? assertOwnerConfirmed((await ownerReviewFor(db, q, n.discountPct, lines)).warnings, ownerConfirmed(form)) : [];
    const upd = await db.update(quotationNegotiations).set({ status: "approved", approverId: user.id, decidedAt: new Date(), decisionNote: p.note })
      .where(and(eq(quotationNegotiations.id, n.id), eq(quotationNegotiations.status, "pending"))).returning({ id: quotationNegotiations.id });
    if (!upd.length) throw new PriceControlError("Someone else just decided this request. Please reload");
    await auditChange(db, user.id, "update", "quotation_negotiation", n.id, {
      quotationId: id, decision: "approved", note: p.note, ...(warnings.length ? { override: warnings } : {}),
    }, { status: ["pending", "approved"] });
    const applied = await applyDiscount(db, q, n.discountPct, user.id);
    const approved = applied && user.role === "admin" && await approveQuoteAsOwner(db, id, user.id, p.note ?? `Approved with the ${n.discountPct}% discount`, warnings);
    revalidateQuote(id);
    target = withMsg(back, "ok", applied ? `${n.discountPct}% discount approved and applied${approved ? ". The quotation is approved too" : ""}` : `${n.discountPct}% discount approved. Revise the quotation to issue the new price`, "#negotiation");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e), "#negotiation");
  }
  redirect(target);
}

export async function rejectDiscount(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = `/quotations/${id}`;
  let target: string;
  try {
    const p = z.object({ negotiationId: idSchema, note: reqText("A note for sales", 1000) })
      .parse({ negotiationId: form.get("negotiationId"), note: form.get("note") });
    const db = await getDb();
    const n = await loadPending(db, p.negotiationId);
    if (n.quotationId !== id) throw new PriceControlError("Discount request not found");
    assertCanDecide(user.role, n.approverTier);
    await db.update(quotationNegotiations).set({ status: "rejected", approverId: user.id, decidedAt: new Date(), decisionNote: p.note })
      .where(eq(quotationNegotiations.id, n.id));
    await auditChange(db, user.id, "update", "quotation_negotiation", n.id, { quotationId: id, decision: "rejected", note: p.note }, { status: ["pending", "rejected"] });
    revalidateQuote(id);
    target = withMsg(back, "ok", "Discount request rejected. Sales can see your note", "#negotiation");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e), "#negotiation");
  }
  redirect(target);
}

export async function withdrawDiscount(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = `/quotations/${id}`;
  let target: string;
  try {
    const db = await getDb();
    const n = await loadPending(db, idSchema.parse(form.get("negotiationId")));
    if (n.quotationId !== id) throw new PriceControlError("Discount request not found");
    if (n.requestedBy !== user.id && user.role !== "admin") throw new PriceControlError("Only the person who asked, or the owner, can withdraw this request");
    await db.update(quotationNegotiations).set({ status: "withdrawn", decidedAt: new Date() }).where(eq(quotationNegotiations.id, n.id));
    await auditChange(db, user.id, "update", "quotation_negotiation", n.id, { quotationId: id, decision: "withdrawn" }, { status: ["pending", "withdrawn"] });
    revalidateQuote(id);
    target = withMsg(back, "ok", "Discount request withdrawn", "#negotiation");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e), "#negotiation");
  }
  redirect(target);
}

// ---------------------------------------------------------------- project floor inputs of one quotation (owner)
const floorInputsSchema = z.object({
  id: idSchema,
  fixedOverheadAmount: z.coerce.number().min(0, "Overhead cannot be negative").max(1e10),
  targetMarginPct: z.union([z.literal(""), z.coerce.number().min(0, "Target margin cannot be negative").max(90, "Target margin must be under 90%")])
    .nullish().transform((v) => (typeof v === "number" ? v : null)),
});

/** Re-costing: the quote's overhead / risk allowance and target margin (blank = the policy default). Internal figures only. */
export async function setProjectFloorInputs(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  const id = idSchema.parse(form.get("id"));
  const back = `/quotations/${id}`;
  let target: string;
  try {
    assertOwner(user.role);
    const p = floorInputsSchema.parse({ id, fixedOverheadAmount: form.get("fixedOverheadAmount"), targetMarginPct: form.get("targetMarginPct") });
    const db = await getDb();
    const q = await loadQuote(db, id);
    if (!isEditableStatus(q.status)) throw new PriceControlError(`A ${q.status} quotation is closed`);
    await db.update(quotations).set({ fixedOverheadAmount: p.fixedOverheadAmount, targetMarginPct: p.targetMarginPct }).where(eq(quotations.id, id));
    const changes: Record<string, [unknown, unknown]> = {};
    if (q.fixedOverheadAmount !== p.fixedOverheadAmount) changes.fixedOverheadAmount = [q.fixedOverheadAmount, p.fixedOverheadAmount];
    if (q.targetMarginPct !== p.targetMarginPct) changes.targetMarginPct = [q.targetMarginPct, p.targetMarginPct];
    await auditChange(db, user.id, "update", "quotation", id, { projectFloor: "inputs" }, changes);
    revalidateQuote(id);
    target = withMsg(back, "ok", "Project floor inputs saved", "#negotiation");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e), "#negotiation");
  }
  redirect(target);
}

// ---------------------------------------------------------------- settings: price categories and discount policy (admin)
const SETTINGS_BACK = "/settings/price-controls";
function assertOwner(role: string) {
  if (role !== "admin") throw new PriceControlError("Only the owner (admin) can change price controls");
}

const categorySchema = z.object({
  categoryId: z.union([idSchema, z.literal("")]).nullish(),
  name: z.string().trim().min(2, "Category name is required").max(120),
  markupPct: z.coerce.number().min(0, "Markup cannot be negative").max(500),
  floorMarkupPct: z.coerce.number().min(0, "Floor cannot be negative").max(500),
  sortOrder: z.coerce.number().int().min(0).max(9999).catch(0),
  active: z.boolean(),
}).refine((c) => c.floorMarkupPct <= c.markupPct, { message: "The floor markup cannot be higher than the starting markup", path: ["floorMarkupPct"] });

export async function savePriceCategory(form: FormData) {
  const user = await requireWrite("settings", "priceControls");
  let target: string;
  try {
    assertOwner(user.role);
    const p = categorySchema.parse({
      categoryId: form.get("categoryId"), name: form.get("name"), markupPct: form.get("markupPct"), floorMarkupPct: form.get("floorMarkupPct"),
      sortOrder: form.get("sortOrder") ?? 0, active: form.get("active") === "on",
    });
    const db = await getDb();
    const [dupe] = await db.select({ id: priceCategories.id }).from(priceCategories).where(eq(priceCategories.name, p.name));
    const value = { name: p.name, markupPct: p.markupPct, floorMarkupPct: p.floorMarkupPct, sortOrder: p.sortOrder, active: p.active, updatedAt: new Date() };
    if (typeof p.categoryId === "number") {
      if (dupe && dupe.id !== p.categoryId) throw new PriceControlError("Another category already has that name");
      const [before] = await db.select().from(priceCategories).where(eq(priceCategories.id, p.categoryId));
      if (!before) throw new PriceControlError("Category not found");
      await db.update(priceCategories).set(value).where(eq(priceCategories.id, p.categoryId));
      const changes: Record<string, [unknown, unknown]> = {};
      for (const k of ["name", "markupPct", "floorMarkupPct", "sortOrder", "active"] as const) if (before[k] !== value[k]) changes[k] = [before[k], value[k]];
      await auditChange(db, user.id, "update", "price_category", p.categoryId, { name: p.name }, changes);
      target = withMsg(SETTINGS_BACK, "ok", `${p.name} saved`);
    } else {
      if (dupe) throw new PriceControlError("A category with that name already exists");
      const [row] = await db.insert(priceCategories).values(value).returning({ id: priceCategories.id });
      await auditChange(db, user.id, "create", "price_category", row.id, { name: p.name, markupPct: p.markupPct, floorMarkupPct: p.floorMarkupPct });
      target = withMsg(SETTINGS_BACK, "ok", `${p.name} added`);
    }
    revalidatePath(SETTINGS_BACK);
  } catch (e) {
    target = withMsg(SETTINGS_BACK, "err", errMsg(e));
  }
  redirect(target);
}

const policySchema = z.object({
  sales: z.coerce.number().min(0).max(100),
  operations: z.coerce.number().min(0).max(100),
  owner: z.coerce.number().min(0).max(100),
  salesDiscountEnabled: z.boolean(),
  targetMarginPct: z.coerce.number().min(0, "Target margin cannot be negative").max(90, "Target margin must be under 90%"),
  defaultFixedOverhead: z.coerce.number().min(0, "Overhead cannot be negative").max(1e9),
}).refine((p) => p.sales <= p.operations && p.operations <= p.owner, { message: "Limits must rise: sales ≤ operations ≤ owner", path: ["operations"] });

export async function saveDiscountPolicy(form: FormData) {
  const user = await requireWrite("settings", "priceControls");
  let target: string;
  try {
    assertOwner(user.role);
    const p = policySchema.parse({
      sales: form.get("sales"), operations: form.get("operations"), owner: form.get("owner"),
      salesDiscountEnabled: form.get("salesDiscountEnabled") === "on", targetMarginPct: form.get("targetMarginPct"),
      defaultFixedOverhead: form.get("defaultFixedOverhead"),
    });
    const db = await getDb();
    const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, "pricing"));
    const existing = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? (row.value as Record<string, unknown>) : {};
    const next = {
      discountTiers: { sales: p.sales, operations: p.operations, owner: p.owner }, salesDiscountEnabled: p.salesDiscountEnabled,
      targetMarginPct: p.targetMarginPct, defaultFixedOverhead: p.defaultFixedOverhead,
    };
    const value = { ...existing, ...next };
    await db.insert(settings).values({ key: "pricing", value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    const changes: Record<string, [unknown, unknown]> = {};
    for (const [k, v] of Object.entries(next)) if (JSON.stringify(existing[k]) !== JSON.stringify(v)) changes[k] = [existing[k] ?? null, v];
    await auditChange(db, user.id, "update", "settings", null, { key: "pricing", section: "price controls" }, changes);
    revalidatePath("/", "layout");
    target = withMsg(SETTINGS_BACK, "ok", p.salesDiscountEnabled ? "Discount policy saved" : "Discount policy saved. Sales can no longer give any discount on their own");
  } catch (e) {
    target = withMsg(SETTINGS_BACK, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- item: price category and floor override (admin)
const itemSchema = z.object({
  itemId: idSchema,
  categoryId: z.union([idSchema, z.literal("")]).nullish().transform((v) => (typeof v === "number" ? v : null)),
  floorMarkupPct: z.union([z.literal(""), z.coerce.number().min(0, "Floor cannot be negative").max(500)]).nullish()
    .transform((v) => (typeof v === "number" ? v : null)),
});

export async function setItemPriceCategory(form: FormData) {
  const user = await requireWrite("items");
  const itemId = idSchema.parse(form.get("itemId"));
  const back = `/items/${itemId}`;
  let target: string;
  try {
    assertOwner(user.role);
    const p = itemSchema.parse({ itemId, categoryId: form.get("categoryId"), floorMarkupPct: form.get("floorMarkupPct") });
    const db = await getDb();
    const [before] = await db.select({ categoryId: items.categoryId, floorMarkupPct: items.floorMarkupPct }).from(items).where(eq(items.id, itemId));
    if (!before) throw new PriceControlError("Item not found");
    if (p.categoryId != null) {
      const [c] = await db.select({ id: priceCategories.id }).from(priceCategories).where(eq(priceCategories.id, p.categoryId));
      if (!c) throw new PriceControlError("Price category not found");
    }
    await db.update(items).set({ categoryId: p.categoryId, floorMarkupPct: p.floorMarkupPct }).where(eq(items.id, itemId));
    const changes: Record<string, [unknown, unknown]> = {};
    if (before.categoryId !== p.categoryId) changes.categoryId = [before.categoryId, p.categoryId];
    if (before.floorMarkupPct !== p.floorMarkupPct) changes.floorMarkupPct = [before.floorMarkupPct, p.floorMarkupPct];
    await auditChange(db, user.id, "update", "item", itemId, { priceControls: true }, changes);
    revalidatePath(back);
    target = withMsg(back, "ok", "Price category and floor saved. New and re-saved draft quotations use them");
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}
