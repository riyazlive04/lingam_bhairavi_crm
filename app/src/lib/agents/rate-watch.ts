/**
 * Rate Watch agent (16 Dec meeting, REQ-121 area): flags for the owner a quotation or sales invoice whose rate for an item
 * is well below the usual rate for that customer (their last sold rate, else the item's list price), and an invoice
 * whose rate differs from the order it bills. One alert per document. Deterministic SQL + TypeScript, no AI.
 * The rule logic lives in ./rate-watch-rules (unit-tested). Maintainer: Sirah Digital.
 */
import "server-only";
import { and, desc, eq, gt, gte, inArray, isNotNull, notInArray } from "drizzle-orm";
import { customers, items, priceHistory, quotationLines, quotations, salesInvoiceLines, salesInvoices, salesOrderLines, users } from "@/db/schema";
import { addDays } from "@/lib/format";
import { defineAgent, numericParams } from "./define";
import { lastSaleBefore, lowRateLines, orderRateMismatches, rateWatchAlert, rateWatchKey, usualRate, type RateLine, type SalePoint } from "./rate-watch-rules";
import type { AlertDraft } from "./types";

const meta = {
  lowRatePct: { label: "Flag a rate this much below the usual rate (%)", hint: "Usual rate = the customer's last sold rate for the item, else its list price", min: 1, max: 90, unit: "%" },
  orderTolerancePct: { label: "Flag an invoice rate that differs from the order rate by more than (%)", min: 0, max: 50, unit: "%" },
  lookbackDays: { label: "Check quotations and invoices dated in the last (days)", min: 1, max: 365, unit: "days" },
};

const num = (v: unknown) => Number(v ?? 0) || 0;
function groupBy<T>(rows: T[], key: (r: T) => number): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const r of rows) { const k = key(r); const a = m.get(k); if (a) a.push(r); else m.set(k, [r]); }
  return m;
}

export const rateWatchAgent = defineAgent({
  key: "rate_watch",
  name: "Rate Watch",
  description: "Flags a quotation or invoice line whose rate is well below the usual rate for that item and customer (their last sold rate, else the list price), and an invoice billed at a different rate from its order. One alert per document for the owner, with the old and new rate and who entered it. Flags are prompts to look, not proof of misconduct.",
  ownerRole: "admin",
  defaultParams: { lowRatePct: 15, orderTolerancePct: 1, lookbackDays: 60 },
  paramSchema: numericParams(meta),
  paramMeta: meta,
  minutesSavedPerAlert: 8,
  async run({ db, today, params }) {
    const since = addDays(today, -params.lookbackDays);

    const [quotes, invoices] = await Promise.all([
      db.select({
        id: quotations.id, number: quotations.number, customerId: quotations.customerId, customer: customers.name, date: quotations.quoteDate,
        discountPct: quotations.discountPct, enteredBy: users.name,
      }).from(quotations)
        .innerJoin(customers, eq(customers.id, quotations.customerId))
        .leftJoin(users, eq(users.id, quotations.preparedBy))
        .where(and(inArray(quotations.status, ["draft", "sent", "negotiation", "won"]), gte(quotations.quoteDate, since))),
      db.select({
        id: salesInvoices.id, number: salesInvoices.number, customerId: salesInvoices.customerId, customer: customers.name, date: salesInvoices.invoiceDate,
        orderId: salesInvoices.orderId, enteredBy: users.name,
      }).from(salesInvoices)
        .innerJoin(customers, eq(customers.id, salesInvoices.customerId))
        .leftJoin(users, eq(users.id, salesInvoices.createdBy))
        .where(and(notInArray(salesInvoices.status, ["draft", "cancelled"]), gte(salesInvoices.invoiceDate, since))),
    ]);
    if (!quotes.length && !invoices.length) return { alerts: [], resolveKeys: () => [] };

    const [qLines, iLines] = await Promise.all([
      quotes.length
        ? db.select({ docId: quotationLines.quotationId, itemId: quotationLines.itemId, description: quotationLines.description, supply: quotationLines.supplyRate, erection: quotationLines.erectionRate })
          .from(quotationLines).where(and(inArray(quotationLines.quotationId, quotes.map((q) => q.id)), gt(quotationLines.qty, 0)))
        : Promise.resolve([]),
      invoices.length
        ? db.select({ docId: salesInvoiceLines.invoiceId, itemId: salesInvoiceLines.itemId, description: salesInvoiceLines.description, rate: salesInvoiceLines.rate, orderLineId: salesInvoiceLines.orderLineId })
          .from(salesInvoiceLines).where(inArray(salesInvoiceLines.invoiceId, invoices.map((i) => i.id)))
        : Promise.resolve([]),
    ]);

    const itemIds = [...new Set([...qLines, ...iLines].map((l) => l.itemId).filter((x): x is number => x != null))];
    const custIds = [...new Set([...quotes, ...invoices].map((d) => d.customerId))];
    const orderIds = [...new Set(invoices.map((i) => i.orderId).filter((x): x is number => x != null))];
    const [itemRows, history, orderLines] = await Promise.all([
      itemIds.length ? db.select({ id: items.id, listPrice: items.listPrice }).from(items).where(inArray(items.id, itemIds)) : Promise.resolve([]),
      itemIds.length
        ? db.select({ id: priceHistory.id, customerId: priceHistory.customerId, itemId: priceHistory.itemId, rate: priceHistory.rate, date: priceHistory.date, refType: priceHistory.refType, refId: priceHistory.refId })
          .from(priceHistory)
          .where(and(eq(priceHistory.kind, "sale"), isNotNull(priceHistory.customerId), inArray(priceHistory.customerId, custIds), inArray(priceHistory.itemId, itemIds)))
          .orderBy(desc(priceHistory.date), desc(priceHistory.id))
        : Promise.resolve([]),
      orderIds.length
        ? db.select({ id: salesOrderLines.id, orderId: salesOrderLines.orderId, itemId: salesOrderLines.itemId, rate: salesOrderLines.rate })
          .from(salesOrderLines).where(inArray(salesOrderLines.orderId, orderIds))
        : Promise.resolve([]),
    ]);
    const listPrice = new Map(itemRows.map((i) => [i.id, i.listPrice]));
    const sales: SalePoint[] = history.map((h) => ({ ...h, customerId: h.customerId as number, rate: num(h.rate) }));
    const orderLineById = new Map(orderLines.map((l) => [l.id, l]));

    const out: AlertDraft[] = [];
    const checked = new Set<string>();

    // quotations: compare the net rate after the quote discount (supply + erection against the customer's sold rate, supply against the list price)
    const qByDoc = groupBy(qLines, (l) => l.docId);
    for (const q of quotes) {
      checked.add(rateWatchKey("quotation", q.id));
      const disc = 1 - num(q.discountPct) / 100;
      const lines = (qByDoc.get(q.id) ?? []).map((l): RateLine => ({
        itemId: l.itemId, description: l.description, rate: (num(l.supply) + num(l.erection)) * disc, listRate: num(l.supply) * disc,
      }));
      const low = lowRateLines(lines, (itemId) => usualRate(lastSaleBefore(sales, q.customerId, itemId, q.date), listPrice.get(itemId)), params.lowRatePct);
      const a = rateWatchAlert({ kind: "quotation", id: q.id, number: q.number, customer: q.customer, enteredBy: q.enteredBy, date: q.date }, low, [], params.lowRatePct);
      if (a) out.push(a);
    }

    // invoices: the same low-rate check (leaving the invoice's own price history out), plus the order rate
    const iByDoc = groupBy(iLines, (l) => l.docId);
    for (const inv of invoices) {
      checked.add(rateWatchKey("invoice", inv.id));
      const raw = iByDoc.get(inv.id) ?? [];
      const self = { refType: "sales_invoice", refId: inv.id };
      const low = lowRateLines(raw.map((l) => ({ itemId: l.itemId, description: l.description, rate: num(l.rate) })),
        (itemId) => usualRate(lastSaleBefore(sales, inv.customerId, itemId, inv.date, self), listPrice.get(itemId)), params.lowRatePct);
      const mismatch = orderRateMismatches(raw.map((l) => {
        const byLink = l.orderLineId != null ? orderLineById.get(l.orderLineId) : undefined;
        const byItem = !byLink && inv.orderId != null && l.itemId != null ? orderLines.find((o) => o.orderId === inv.orderId && o.itemId === l.itemId) : undefined;
        const ol = byLink ?? byItem;
        return { description: l.description, rate: num(l.rate), orderRate: ol ? num(ol.rate) : null };
      }), params.orderTolerancePct);
      const a = rateWatchAlert({ kind: "invoice", id: inv.id, number: inv.number, customer: inv.customer, enteredBy: inv.enteredBy, date: inv.date }, low, mismatch, params.lowRatePct);
      if (a) out.push(a);
    }

    // documents older than the look-back keep their open flag until someone closes it; checked ones that are fine now clear
    return { alerts: out, resolveKeys: (open) => open.filter((k) => checked.has(k)) };
  },
});
