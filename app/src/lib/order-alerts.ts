/**
 * v10 (client meetings 31 Dec 2026): "as soon as Sales punches the customer order it has to come to me, I need an
 * alert" and "the order acceptance should come to me or to What to buy".
 *  - a new order: an alert for the owner (waiting for the PO check and the order acceptance);
 *  - order acceptance sent: that alert closes and the owner and Purchase get "ready to buy" (links to What to buy).
 * Alerts only; nothing is bought automatically. Maintainer: Sirah Digital.
 */
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { alerts, customers, salesOrders } from "@/db/schema";
import { money } from "@/lib/format";

export const ORDER_FLOW_AGENT = "order_flow";
export const orderPunchedKey = (orderId: number) => `order:punched:${orderId}`;
export const orderReadyKey = (orderId: number, role: string) => `order:ready:${orderId}:${role}`;
/** who buys once an order is ready: the owner and Purchase */
const READY_ROLES = ["admin", "purchase"] as const;

async function orderInfo(db: DB, orderId: number) {
  const [o] = await db.select({ id: salesOrders.id, number: salesOrders.number, po: salesOrders.customerPoNumber, total: salesOrders.total, customer: customers.name })
    .from(salesOrders).leftJoin(customers, eq(customers.id, salesOrders.customerId)).where(eq(salesOrders.id, orderId));
  return o ?? null;
}

async function upsert(db: DB, key: string, v: { severity: string; title: string; message: string; link: string; orderId: number; role: string }) {
  const content = { severity: v.severity, title: v.title.slice(0, 200), message: v.message, link: v.link.slice(0, 200), entityType: "sales_order", entityId: v.orderId, assignedRole: v.role, assignedUserId: null };
  await db.insert(alerts).values({ agent: ORDER_FLOW_AGENT, dedupeKey: key, status: "open", ...content })
    .onConflictDoUpdate({ target: alerts.dedupeKey, set: { ...content, status: "open", snoozedUntil: null, resolvedAt: null } });
}

/** A customer order was punched (New order or Mark won). Never throws: an alert must not stop the order. */
export async function alertOrderPunched(db: DB, orderId: number, byName: string) {
  try {
    const o = await orderInfo(db, orderId);
    if (!o) return;
    await upsert(db, orderPunchedKey(o.id), {
      severity: "info", role: "admin", orderId: o.id, link: `/orders/${o.id}#po-acceptance`,
      title: `New customer order ${o.number}${o.customer ? ` · ${o.customer}` : ""}`,
      message: `${byName} punched ${o.po ? `PO ${o.po}` : "the order"} for ${money(Number(o.total))} before GST. Next: check the customer's PO and send the order acceptance. It goes to What to buy after that.`,
    });
  } catch (e) {
    console.error("order alert (punched) failed", e);
  }
}

/** The order acceptance went to the customer: the order's items are now in What to buy. Never throws. */
export async function alertOrderReadyToBuy(db: DB, orderId: number, byName: string, via: string) {
  try {
    const o = await orderInfo(db, orderId);
    if (!o) return;
    await db.update(alerts).set({ status: "done", resolvedAt: new Date(), snoozedUntil: null })
      .where(and(eq(alerts.dedupeKey, orderPunchedKey(o.id)), inArray(alerts.status, ["open", "snoozed"])));
    for (const role of READY_ROLES) {
      await upsert(db, orderReadyKey(o.id, role), {
        severity: "info", role, orderId: o.id, link: "/purchase-advisor",
        title: `Order ${o.number} is ready to buy${o.customer ? ` · ${o.customer}` : ""}`,
        message: `${byName} sent the order acceptance (${via}). Its items are now in What to buy: check what is short and raise the POs.`,
      });
    }
  } catch (e) {
    console.error("order alert (ready) failed", e);
  }
}
