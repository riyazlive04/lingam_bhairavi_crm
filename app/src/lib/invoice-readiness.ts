/**
 * Delivery challan before invoice (meeting 17 Dec 2026). Maintainer: Sirah Digital.
 *
 * Rule: an order's goods are invoiced once the order is fully delivered. If the customer ordered 10 and 7 went
 * on the first challan, the invoice waits for the remaining 3; it then covers every challan of the order.
 *
 * - Goods lines are order lines with an item. They count as delivered when the net delivered quantity
 *   (delivered less returned) reaches the ordered quantity. Cancelled lines are left out.
 * - Lines without an item (erection, labour, service charges, AMC, transport typed by hand) never wait for a
 *   challan. They are billed with the goods, so an order with goods waits for its goods; an order with only
 *   such lines (service only) can be invoiced at any time.
 * - A closed order is ready: closing it means the rest will not be delivered, so what went out can be billed.
 * - Invoicing before that (part delivery or in advance) needs the owner: the admin after a confirmation popup,
 *   anyone else with an approval request the owner approves (one invoice per approval).
 *
 * Pure functions only, unit tested in tests/unit/invoice-readiness.test.ts.
 */
import { round2 } from "./format";

const EPS = 1e-6;

export type ReadinessLine = {
  itemId: number | null;
  qty: number;
  deliveredQty: number;
  returnedQty?: number | null;
  deliveryStatus: string;
};

export type InvoiceReadiness = {
  /** true when invoicing needs no owner approval */
  ready: boolean;
  /** no goods lines at all (service, erection or AMC only) */
  serviceOnly: boolean;
  /** goods quantities across the order's open goods lines */
  ordered: number;
  delivered: number;
  remaining: number;
  /** goods lines still waiting for a delivery */
  pendingLines: number;
  /** why the invoice has to wait, in plain words; null when ready */
  message: string | null;
};

/** True for a line that is goods (has an item) and still counts on the order. */
export const isGoodsLine = (l: Pick<ReadinessLine, "itemId" | "deliveryStatus">) => l.itemId != null && l.deliveryStatus !== "cancelled";

const netDelivered = (l: ReadinessLine) => Math.max(0, round2(Number(l.deliveredQty) - Number(l.returnedQty ?? 0)));

const fmt = (n: number) => String(round2(n));

/** Works out whether an order can be invoiced now without the owner. */
export function invoiceReadiness(lines: ReadinessLine[], orderStatus: string): InvoiceReadiness {
  const goods = lines.filter(isGoodsLine);
  let ordered = 0, delivered = 0, pendingLines = 0;
  for (const l of goods) {
    const q = Number(l.qty);
    const d = Math.min(q, netDelivered(l));
    ordered += q;
    delivered += d;
    if (d < q - EPS) pendingLines++;
  }
  ordered = round2(ordered);
  delivered = round2(delivered);
  const remaining = round2(Math.max(0, ordered - delivered));
  const serviceOnly = goods.length === 0;
  const ready = serviceOnly || pendingLines === 0 || orderStatus === "closed";
  return {
    ready, serviceOnly, ordered, delivered, remaining, pendingLines,
    message: ready ? null : `${fmt(delivered)} of ${fmt(ordered)} delivered. Invoice after the remaining ${fmt(remaining)} ${remaining === 1 ? "is" : "are"} delivered`,
  };
}

/**
 * Default quantity to bill on a line of the invoice form. Goods: delivered (less returns) minus already invoiced
 * (less credit notes). Lines without an item: what is left to bill once the order is ready, nothing before that
 * (they are billed with the goods).
 */
export function defaultInvoiceQty(l: ReadinessLine & { invoicedQty: number }, room: number, credited: number, ready: boolean): number {
  if (room <= EPS) return 0;
  if (l.itemId == null) return ready ? round2(room) : 0;
  const netInvoiced = Number(l.invoicedQty) - credited;
  return Math.max(0, Math.min(room, round2(netDelivered(l) - netInvoiced)));
}
