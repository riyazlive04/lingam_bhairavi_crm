/**
 * Item advice: vendor comparison, buying price history, and who needs this item. Maintainer: Sirah Digital.
 * Buying prices, rates and trends are shown only to roles with canSeeVendorRates.
 */
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { BarChart3, ClipboardList, Store, Truck } from "lucide-react";
import { getDb } from "@/db";
import { items } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canRead, canSeeVendorRates, canWrite } from "@/lib/rbac";
import { addMonths, fmtDate, money, money0, pct, qty, todayIST } from "@/lib/format";
import { monthLabel } from "@/lib/reports";
import {
  PLAN_HISTORY_MONTHS, PLAN_HORIZON_MONTHS, SCORE_WEIGHTS, comingUp, consumptionByItem, monthlyAverages, purchasePrices, shortfalls, stockPlan, vendorAdvice,
  type VendorOption,
} from "@/lib/advisor";
import { LinkButton, cx } from "@/components/ui";
import { BarChart, Callout, DetailPage, MetaChip, ResponsiveTable, SectionCard, StatusPill, SummaryRows, statusLabel, type Column } from "@/components/patterns";
import { RaisePoButton, VendorPick } from "../../_components/vendor-pick";

export const metadata = { title: "Item advice" };

export default async function ItemAdvicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("advisor");
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const db = await getDb();
  const [item] = await db.select().from(items).where(eq(items.id, id));
  if (!item) notFound();

  const role = user.role;
  const seeCost = canSeeVendorRates(role);
  const canPo = canWrite(user, "purchaseOrders");
  const seeOrders = canRead(user, "orders");
  const seeQuotes = canRead(user, "quotations");
  const today = todayIST();

  const [[sf], [cu], used, adviceMap, prices] = await Promise.all([
    shortfalls(db, [id]),
    comingUp(db, [id]),
    consumptionByItem(db, addMonths(today, -PLAN_HISTORY_MONTHS), [id]),
    vendorAdvice(db, [id], { showCost: seeCost, today }),
    seeCost ? purchasePrices(db, id, today) : Promise.resolve([]),
  ]);
  const alloc = sf!.alloc;
  const advice = adviceMap.get(id);
  const options = advice?.options ?? [];
  const usedQty = used.get(id) ?? 0;
  const plan = stockPlan({ used: usedQty, onHand: alloc.onHand - alloc.blocked, incoming: alloc.incoming, openDemand: alloc.demand });
  const months = monthlyAverages(prices);
  const soft = cu?.soft;
  const buyQty = alloc.short > 0 ? alloc.short : plan.suggest;

  const vendorCols: Column<VendorOption>[] = [
    { key: "rank", header: "#", align: "right", priority: 3, cell: (v) => v.rank },
    { key: "vendor", header: "Vendor", card: "title", className: "max-w-56 whitespace-normal",
      cell: (v) => <span className="font-medium text-ink">{v.vendorName}{v.rank === 1 && <StatusPill className="ml-2" semantic="success" label="Suggested" />}</span> },
    { key: "score", header: "Score", align: "right", card: "amount", cell: (v) => <span className="font-semibold">{v.score}</span> },
    ...(seeCost ? [
      { key: "last", header: "Last rate", align: "right" as const, nowrap: true, cell: (v: VendorOption) => money(v.lastRate) },
      { key: "avg", header: "Average, 6 months", align: "right" as const, nowrap: true,
        cell: (v: VendorOption) => <span className={cx(v.cheapest && "font-semibold text-success")}>{money(v.avgRate)}</span> },
      { key: "trend", header: "Trend", align: "right" as const, nowrap: true, priority: 3 as const,
        cell: (v: VendorOption) => v.trendPct == null ? <span className="text-ink-faint">-</span>
          : <span className={cx(v.trendPct > 0 ? "text-danger" : v.trendPct < 0 ? "text-success" : "")}>{v.trendPct > 0 ? "+" : ""}{pct(v.trendPct)}</span> },
    ] : []),
    { key: "ontime", header: "On time", align: "right", nowrap: true, cell: (v) => (v.rated ? `${v.onTime} of ${v.rated}` : <span className="text-ink-faint">-</span>) },
    { key: "lead", header: "Lead time", align: "right", nowrap: true, cell: (v) => (v.leadDays != null ? `${v.leadDays} days` : <span className="text-ink-faint">-</span>) },
    { key: "buys", header: "Buys, 12 months", align: "right", priority: 3, cell: (v) => v.purchases },
    { key: "lastDate", header: "Last bought", nowrap: true, priority: 3, cell: (v) => fmtDate(v.lastDate) },
    { key: "reason", header: "Why", className: "min-w-64 whitespace-normal text-caption text-ink-soft", cell: (v) => v.reason },
  ];

  type L = (typeof alloc.lines)[number];
  const orderCols: Column<L>[] = [
    { key: "order", header: "Order", card: "title", nowrap: true,
      cell: (l) => seeOrders ? <Link href={`/orders/${l.orderId}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{l.orderNumber}</Link> : l.orderNumber },
    { key: "cust", header: "Customer", card: "subtitle", className: "max-w-56 whitespace-normal", cell: (l) => l.customerName ?? "-" },
    { key: "date", header: "Order date", nowrap: true, cell: (l) => fmtDate(l.orderDate) },
    { key: "due", header: "Due", nowrap: true, priority: 3, cell: (l) => fmtDate(l.expectedDate) },
    { key: "need", header: "Needs", align: "right", cell: (l) => qty(l.need) },
    { key: "stock", header: "From stock", align: "right", cell: (l) => qty(l.fromStock) },
    { key: "inc", header: "From POs", align: "right", cell: (l) => qty(l.fromIncoming) },
    { key: "short", header: "Short", align: "right", card: "badge",
      cell: (l) => (l.short > 0 ? <StatusPill semantic="danger" label={`Short ${qty(l.short)}`} /> : <StatusPill semantic="success" label="Covered" />) },
  ];

  type P = (typeof prices)[number];
  const priceCols: Column<P>[] = [
    { key: "date", header: "Date", nowrap: true, card: "title", cell: (p) => fmtDate(p.date) },
    { key: "vendor", header: "Vendor", card: "subtitle", className: "whitespace-normal", cell: (p) => p.vendorName ?? "-" },
    { key: "qty", header: "Qty", align: "right", cell: (p) => (p.qty != null ? qty(p.qty) : "-") },
    { key: "rate", header: "Rate", align: "right", card: "amount", nowrap: true, cell: (p) => money(p.rate) },
  ];

  const w = SCORE_WEIGHTS;
  return (
    <DetailPage
      back={{ href: `/purchase-advisor?item=${id}`, label: "What to buy" }}
      eyebrow="Item advice"
      title={item.name}
      status={alloc.short > 0 ? <StatusPill semantic="danger" label={`Short by ${qty(alloc.short)}`} /> : <StatusPill semantic="success" label="Covered" />}
      meta={
        <>
          <MetaChip label="Code">{item.code}</MetaChip>
          <MetaChip label="In stock">{`${qty(alloc.onHand)} ${item.uom}`}</MetaChip>
          <MetaChip label="On order">{qty(alloc.incoming)}</MetaChip>
          <MetaChip label="Open orders need">{qty(alloc.demand)}</MetaChip>
        </>
      }
      primaryAction={canPo && buyQty > 0 ? <RaisePoButton advice={advice} itemId={id} qty={buyQty} dataHelp="advisor-item-raise-po" /> : undefined}
      secondaryActions={
        <>
          {canRead(user, "stock") && <LinkButton variant="secondary" href={`/stock/${id}`}><Store className="icon-sm" aria-hidden /> Stock card</LinkButton>}
          {canRead(user, "items") && <LinkButton variant="secondary" href={`/items/${id}`}>Item master</LinkButton>}
        </>
      }
      notices={
        <>
          {alloc.short > 0 && (
            <Callout tone="danger" title={`Open orders need ${qty(alloc.short)} ${item.uom} more than you have and have ordered`}>
              The oldest order gets the stock first. The orders below that show Short are the ones at risk.
            </Callout>
          )}
          {advice?.noHistory && (
            <Callout tone="info" title="No purchase history for this item in the last 12 months">
              {seeCost && advice.fallbackRate != null
                ? `Latest cost on record is ${money(advice.fallbackRate)} (${advice.fallbackSource === "purchase" ? "last purchase" : "list price"}). Ask two vendors for a rate before ordering.`
                : "Ask two vendors for a rate before ordering."}
            </Callout>
          )}
        </>
      }
      aside={
        <>
          <SectionCard title={`Next ${PLAN_HORIZON_MONTHS} months`} icon={ClipboardList} dataHelp="advisor-item-plan">
            <SummaryRows rows={[
              [`Used in the last ${PLAN_HISTORY_MONTHS} months`, qty(usedQty)],
              ["Average per month", qty(plan.monthly)],
              ["Free after open orders", qty(plan.free)],
              ["Consider keeping", <strong key="k" className="text-ink">{qty(plan.suggest)} {item.uom}</strong>],
            ]} />
            <p className="mt-3 text-caption text-ink-faint">A guide from past deliveries and project issues, not a reorder level.</p>
          </SectionCard>
          <SectionCard title="Open quotes" count={soft?.quotes.length ?? 0}
            empty={!soft?.quotes.length && "No open quote has this item."}>
            {soft && soft.quotes.length > 0 && (
              <>
                <ul className="space-y-1 text-sm">
                  {soft.quotes.map((q) => (
                    <li key={q.quotationId} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">{seeQuotes ? <Link href={`/quotations/${q.quotationId}`} className="text-brand-700 hover:underline dark:text-brand-300">{q.quotationNumber}</Link> : q.quotationNumber}
                        <span className="text-caption text-ink-faint"> · {statusLabel(q.status)}</span></span>
                      <span className="tabular-nums">{qty(q.need)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-caption text-ink-soft">
                  {soft.extraNeeded > 0 ? `If these quotes are won you will also need ${qty(soft.extraNeeded)} ${item.uom}.` : "Covered even if these quotes are won."}
                </p>
              </>
            )}
          </SectionCard>
          <SectionCard title="Vendor POs on the way" icon={Truck} count={sf!.incomingLines.length}
            empty={!sf!.incomingLines.length && "Nothing on order for this item."}>
            <ul className="space-y-1.5 text-sm">
              {sf!.incomingLines.map((p) => (
                <li key={p.poLineId} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    {canRead(user, "purchaseOrders") ? <Link href={`/purchase-orders/${p.poId}`} className="text-brand-700 hover:underline dark:text-brand-300">{p.poNumber}</Link> : p.poNumber}
                    <span className="block text-caption text-ink-faint">{p.vendorName ?? "-"} · due {fmtDate(p.expectedDate)}{p.expectedDate && p.expectedDate < today ? " (late)" : ""}</span>
                  </span>
                  <span className="tabular-nums">{qty(p.qty)}</span>
                </li>
              ))}
            </ul>
          </SectionCard>
        </>
      }
    >
      <SectionCard title="Vendor comparison" count={options.length} flush dataHelp="advisor-item-vendors"
        description={`Score out of 100: price ${w.price * 100}%, on-time delivery ${w.reliability * 100}%, how often you buy ${w.trust * 100}%, how recent ${w.recency * 100}%.`}
        empty={options.length === 0 && "No vendor has supplied this item yet."}>
        {options.length > 0 && <ResponsiveTable flush rows={options} columns={vendorCols} rowKey={(v) => v.vendorId} caption="Vendor comparison" />}
      </SectionCard>
      {options.length > 0 && (
        <SectionCard title="Suggested vendor">
          <VendorPick advice={advice} showCost={seeCost} />
        </SectionCard>
      )}
      <SectionCard title="Open orders for this item" count={alloc.lines.length} flush icon={ClipboardList}
        empty={alloc.lines.length === 0 && "No open customer order needs this item."}>
        {alloc.lines.length > 0 && <ResponsiveTable flush rows={alloc.lines} columns={orderCols} rowKey={(l) => l.lineId} caption="Open orders, oldest first" />}
      </SectionCard>
      {seeCost && (
        <SectionCard title="Buying price, last 12 months" icon={BarChart3} dataHelp="advisor-item-prices"
          description={advice?.trendPct != null ? `Last purchase is ${advice.trendPct >= 0 ? "up" : "down"} ${pct(Math.abs(advice.trendPct))} on the 6 month average before it.` : undefined}
          empty={prices.length === 0 && "No purchases in the last 12 months."}>
          {prices.length > 0 && (
            <div className="space-y-4">
              <BarChart data={months} title="Average buying rate per month" description="The purchases are listed below the chart."
                category={(m) => monthLabel(m.month, true)} categoryLong={(m) => monthLabel(m.month)}
                series={[{ key: "avg", label: "Average rate", value: (m) => m.avg }]}
                tooltipExtra={(m) => [["Purchases", String(m.buys)], ["Average", money0(m.avg)]]} />
              <ResponsiveTable rows={[...prices].reverse()} columns={priceCols} rowKey={(p) => p.id} caption="Purchases" />
            </div>
          )}
        </SectionCard>
      )}
    </DetailPage>
  );
}
