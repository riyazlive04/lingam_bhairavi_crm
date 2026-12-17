/**
 * v6 hand-off: when the site engineer saves the BOQ, Sales and Operations get a "BOQ ready to price" alert (one per role).
 * It closes when the quotation is sent. The dashboard's "BOQs to price" tile counts these open alerts.
 */
import { and, eq, inArray, like } from "drizzle-orm";
import type { DB } from "@/db";
import { alerts, customers, quotations } from "@/db/schema";

export const BOQ_READY_AGENT = "boq_ready";
export const BOQ_READY_ROLES = ["sales", "operations"] as const;
const key = (quotationId: number, role: string) => `boq-ready:${quotationId}:${role}`;

export async function notifyBoqReady(db: DB, quotationId: number, engineer: string) {
  const [q] = await db.select({ number: quotations.number, projectName: quotations.projectName, preparedBy: quotations.preparedBy, salespersonId: quotations.salespersonId, customer: customers.name })
    .from(quotations).leftJoin(customers, eq(customers.id, quotations.customerId)).where(eq(quotations.id, quotationId));
  if (!q) return;
  const where = [q.customer, q.projectName].filter(Boolean).join(" · ");
  for (const role of BOQ_READY_ROLES) {
    const content = {
      severity: "warning", title: `BOQ ${q.number} ready to price`.slice(0, 200),
      message: `${where ? `${where}. ` : ""}Saved by ${engineer} (site engineer). Price the lines and send the quotation.`,
      link: `/quotations/${quotationId}`, entityType: "quotation", entityId: quotationId,
      assignedRole: role, assignedUserId: role === "sales" ? (q.salespersonId ?? q.preparedBy) : null,
    };
    await db.insert(alerts).values({ agent: BOQ_READY_AGENT, dedupeKey: key(quotationId, role), status: "open", ...content })
      .onConflictDoUpdate({ target: alerts.dedupeKey, set: { ...content, status: "open", snoozedUntil: null, resolvedAt: null } });
  }
}

export async function closeBoqReady(db: DB, quotationId: number) {
  await db.update(alerts).set({ status: "done", resolvedAt: new Date(), snoozedUntil: null })
    .where(and(eq(alerts.agent, BOQ_READY_AGENT), like(alerts.dedupeKey, `boq-ready:${quotationId}:%`), inArray(alerts.status, ["open", "snoozed"])));
}
