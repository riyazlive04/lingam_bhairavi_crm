/**
 * Bell notifications for things waiting on the owner (16 Dec meetings, REQ-101 and REQ-110): a quote waiting for
 * price approval, a request to cancel an invoice. One open alert per request for the admins; closed when decided.
 * The person who asked gets a bell note with the decision. Not a scheduled agent, so the daily run never closes these.
 * Maintainer: Sirah Digital.
 */
import "server-only";
import { and, eq, inArray, like } from "drizzle-orm";
import type { DB } from "@/db";
import { alerts } from "@/db/schema";

export const OWNER_APPROVAL_AGENT = "owner_approval";

export const quoteApprovalKey = (quotationId: number) => `approve:quote:${quotationId}`;
/** One open "update this quotation" alert per person when the owner requests changes. */
export const quoteChangesKey = (quotationId: number, userId: number) => `changes:quote:${quotationId}:${userId}`;
export const invoiceCancelKey = (invoiceId: number) => `approve:invoice-cancel:${invoiceId}`;
/** v8: invoice an order before all its goods are delivered (part delivery or in advance) */
export const earlyInvoiceKey = (orderId: number) => `approve:invoice-early:${orderId}`;
/** v8: change an issued invoice (lines, rates, dates, notes) */
export const invoiceEditKey = (invoiceId: number) => `approve:invoice-edit:${invoiceId}`;

type Content = { title: string; message: string; link: string; entityType: string; entityId: number };

/** Opens (or re-opens) the admin alert for a request. */
export async function openOwnerApproval(db: DB, key: string, c: Content) {
  const content = { severity: "warning", title: c.title.slice(0, 200), message: c.message, link: c.link, entityType: c.entityType, entityId: c.entityId, assignedRole: "admin" as const, assignedUserId: null };
  await db.insert(alerts)
    .values({ agent: OWNER_APPROVAL_AGENT, dedupeKey: key, status: "open", ...content })
    .onConflictDoUpdate({ target: alerts.dedupeKey, set: { ...content, status: "open", snoozedUntil: null, resolvedAt: null } });
}

/** Closes the admin alert once the request is decided. */
export async function closeOwnerApproval(db: DB, key: string) {
  await db.update(alerts).set({ status: "done", resolvedAt: new Date(), snoozedUntil: null })
    .where(and(eq(alerts.dedupeKey, key), inArray(alerts.status, ["open", "snoozed"])));
}

/** True while a request is waiting (its admin alert is open or snoozed). */
export async function ownerApprovalOpen(db: DB, key: string): Promise<boolean> {
  const [a] = await db.select({ id: alerts.id }).from(alerts).where(and(eq(alerts.dedupeKey, key), inArray(alerts.status, ["open", "snoozed"])));
  return !!a;
}

/** Tells the person who asked what the owner decided (one note per decision). */
export async function notifyRequester(db: DB, userId: number | null | undefined, key: string, c: Content & { severity?: "info" | "warning" }) {
  if (!userId) return;
  const content = { severity: c.severity ?? "info", title: c.title.slice(0, 200), message: c.message, link: c.link, entityType: c.entityType, entityId: c.entityId, assignedRole: null, assignedUserId: userId };
  await db.insert(alerts)
    .values({ agent: OWNER_APPROVAL_AGENT, dedupeKey: `${key}:decided:${userId}:${Date.now()}`, status: "open", ...content })
    .onConflictDoNothing({ target: alerts.dedupeKey });
}

/**
 * The owner requested changes on a quotation: each person who should act (who asked for approval, who prepared it)
 * gets an open alert assigned to them until the quotation goes back for approval or is approved.
 */
export async function openChangeRequests(db: DB, quotationId: number, userIds: (number | null | undefined)[], c: Omit<Content, "entityType" | "entityId">) {
  const people = [...new Set(userIds.filter((x): x is number => typeof x === "number" && x > 0))];
  for (const userId of people) {
    const content = {
      severity: "warning", title: c.title.slice(0, 200), message: c.message, link: c.link, entityType: "quotation", entityId: quotationId,
      assignedRole: null, assignedUserId: userId,
    };
    await db.insert(alerts)
      .values({ agent: OWNER_APPROVAL_AGENT, dedupeKey: quoteChangesKey(quotationId, userId), status: "open", ...content })
      .onConflictDoUpdate({ target: alerts.dedupeKey, set: { ...content, status: "open", snoozedUntil: null, resolvedAt: null } });
  }
  return people;
}

/** Closes the change-request alerts of a quotation (sent back for approval, approved, or carried to a revision). */
export async function closeChangeRequests(db: DB, quotationId: number) {
  await db.update(alerts).set({ status: "done", resolvedAt: new Date(), snoozedUntil: null })
    .where(and(eq(alerts.agent, OWNER_APPROVAL_AGENT), like(alerts.dedupeKey, `changes:quote:${quotationId}:%`), inArray(alerts.status, ["open", "snoozed"])));
}
