/**
 * What to buy (purchase advisor). Maintainer: Sirah Digital.
 * Tabs: Short now (open orders vs stock and incoming POs), Coming up (open quotes), Next 3 months (suggested stock).
 * v10: new orders count only after the order acceptance is sent; free-text order lines are listed to link to an item.
 * Suggestions only: every buy is a person clicking "Raise PO", which opens the normal PO form pre-filled.
 * v10 (31 Dec 2026): on Short now, tick items (or a whole customer order), pick the vendor per item and raise one PO per vendor.
 */
import { KeepFresh } from "@/components/keep-fresh";
import Link from "@/components/link";
import { Lightbulb } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canRead, canSeeVendorRates, canWrite } from "@/lib/rbac";
import { qty } from "@/lib/format";
import { withParams } from "@/lib/url";
import { PLAN_HISTORY_MONTHS, PLAN_HORIZON_MONTHS, comingUp, shortfalls, stockPlans, vendorAdvice, type ItemInfo } from "@/lib/advisor";
import { EmptyState, Flash, LinkButton, cx } from "@/components/ui";
import { Callout, ListPage, Metric, MetricStrip, ResponsiveTable, StatusPill, Tabs, statusLabel, type Column } from "@/components/patterns";
import { RaisePoButton, VendorPick } from "./_components/vendor-pick";
import { OrderIntake } from "./_components/order-intake";
import { toMultiPoRows } from "./_components/multi-po";
import { MultiPoBar, MultiPoProvider, MultiPoToolbar, RowCheck, RowVendorChoice, SelectAllCheck } from "./_components/multi-po-select";

export const metadata = { title: "What to buy" };

type SP = { tab?: string; item?: string; ok?: string; err?: string };
const TABS = ["short", "coming", "plan"] as const;
type Tab = (typeof TABS)[number];

function ItemCell({ item, dataHelp }: { item: ItemInfo; dataHelp?: string }) {
  return (
    <div data-help={dataHelp}>
      <Link href={`/purchase-advisor/items/${item.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{item.name}</Link>
      <div className="font-mono text-caption text-ink-faint">{item.code}</div>
    </div>
  );
}

export default async function PurchaseAdvisorPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("advisor");
  const sp = await searchParams;
  const db = await getDb();
  const role = user.role;
  const seeCost = canSeeVendorRates(role);
  const canPo = canWrite(user, "purchaseOrders");
  const seeOrders = canRead(user, "orders");
  const seeQuotes = canRead(user, "quotations");
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "short";
  const itemId = Number(sp.item);
  const only = Number.isInteger(itemId) && itemId > 0 ? [itemId] : undefined;

  const [allShort, allComing, plans] = await Promise.all([shortfalls(db, only), comingUp(db, only), stockPlans(db, { itemIds: only })]);
  const short = allShort.filter((s) => s.alloc.short > 0);
  const coming = allComing.filter((c) => c.soft.total > 0);
  const comingExtra = coming.filter((c) => c.soft.extraNeeded > 0);
  const shortOrders = new Set(short.flatMap((s) => s.alloc.lines.filter((l) => l.short > 0).map((l) => l.orderId)));

  const shownIds = tab === "short" ? short.map((s) => s.item.id) : tab === "coming" ? coming.map((c) => c.item.id) : plans.map((p) => p.item.id);
  const advice = await vendorAdvice(db, shownIds, { showCost: seeCost });
  const filteredItem = only ? (allShort[0]?.item ?? allComing[0]?.item ?? plans[0]?.item ?? null) : null;

  const href = (t: Tab) => withParams("/purchase-advisor", { tab: t === "short" ? undefined : t, item: only ? itemId : undefined });
  const tabs = (
    <Tabs label="What to buy views" active={tab} items={[
      { id: "short", label: <span data-help="advisor-tab-short">Short now</span>, count: short.length, alert: short.length > 0, href: href("short") },
      { id: "coming", label: <span data-help="advisor-tab-coming">Coming up</span>, count: comingExtra.length, href: href("coming") },
      { id: "plan", label: <span data-help="advisor-tab-plan">Next 3 months</span>, count: plans.length, href: href("plan") },
    ]} />
  );
  const notices = (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      {/* v10: shows colleagues' changes (an approval, a PO check) without leaving and coming back */}
      <KeepFresh renderedAt={Date.now()} />
      {tab === "short" && !only && <OrderIntake db={db} canLink={canWrite(user, "orders") || canWrite(user, "advisor")} seeOrders={seeOrders} />}
      {only && (
        <Callout tone="info" action={<LinkButton href={withParams("/purchase-advisor", { tab: tab === "short" ? undefined : tab })} variant="secondary" size="sm">Show all items</LinkButton>}>
          Showing advice for {filteredItem ? <strong className="text-ink">{filteredItem.name}</strong> : "one item"} only.
        </Callout>
      )}
    </>
  );
  const stats = (
    <MetricStrip>
      <Metric dataHelp="advisor-metric-short" label="Items short now" value={short.length} tone={short.length ? "bad" : "good"} href={href("short")} hint="Open orders need more than you have and have ordered" />
      <Metric href={href("short")} label="Orders going short" value={shortOrders.size} tone={shortOrders.size ? "warn" : "good"} />
      <Metric label="Quotes that need more" value={comingExtra.length} href={href("coming")} hint="Extra stock needed if they are won" />
      <Metric label="Stock to consider" value={plans.length} href={href("plan")} hint={`For the next ${PLAN_HORIZON_MONTHS} months`} />
    </MetricStrip>
  );
  const common = {
    title: "What to buy",
    subtitle: "Which items will run short, how many to buy and who to buy from, based on your own purchase history. Suggestions only: you decide and raise the PO.",
    tabs, notices, stats,
  };
  // ------------------------------------------------------------------ short now
  if (tab === "short") {
    type R = (typeof short)[number];
    const cols: Column<R>[] = [
      ...(canPo ? [{ key: "pick", header: <SelectAllCheck />, label: "Select", card: "badge" as const, className: "w-8",
        cell: (r: R, i: number) => <RowCheck itemId={r.item.id} dataHelp={i === 0 ? "advisor-select" : undefined} /> }] : []),
      { key: "item", header: "Item", card: "title", className: "max-w-64 whitespace-normal", cell: (r) => <ItemCell item={r.item} /> },
      { key: "short", header: "Short by", align: "right", card: "amount", nowrap: true,
        cell: (r) => <span className="font-semibold text-danger">{qty(r.alloc.short)} <span className="text-caption font-normal text-ink-faint">{r.item.uom}</span></span> },
      { key: "position", header: "Stock and orders", className: "whitespace-normal text-caption",
        cell: (r) => (
          <span>
            {qty(r.alloc.onHand)} in stock{r.alloc.blocked > 0 && ` (${qty(r.alloc.blocked)} reserved elsewhere)`}
            {r.alloc.incoming > 0 && <> · {qty(r.alloc.incoming)} on order</>} · orders need {qty(r.alloc.demand)}
          </span>
        ) },
      { key: "orders", header: "Orders going short", className: "min-w-48 whitespace-normal",
        cell: (r) => (
          <ul data-help="advisor-short-orders" className="relative z-[1] space-y-0.5 text-caption">
            {r.alloc.lines.filter((l) => l.short > 0).map((l) => (
              <li key={l.lineId}>
                {seeOrders ? <Link href={`/orders/${l.orderId}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{l.orderNumber}</Link> : <span className="font-medium">{l.orderNumber}</span>}
                <span className="text-ink-soft">{l.customerName ? ` · ${l.customerName}` : ""} · needs {qty(l.need)}, short {qty(l.short)}</span>
              </li>
            ))}
          </ul>
        ) },
      { key: "vendor", header: "Suggested vendor", className: "min-w-64 max-w-96 whitespace-normal",
        cell: (r, i) => (
          <>
            <VendorPick advice={advice.get(r.item.id)} showCost={seeCost} dataHelp="advisor-vendor" />
            {canPo && <RowVendorChoice itemId={r.item.id} dataHelp={i === 0 ? "advisor-buy-from" : undefined} />}
          </>
        ) },
      ...(canPo ? [{ key: "act", header: <span className="sr-only">Actions</span>, label: "Actions", card: "actions" as const,
        cell: (r: R) => <RaisePoButton advice={advice.get(r.item.id)} itemId={r.item.id} qty={r.alloc.short} dataHelp="advisor-raise-po"
          salesOrderId={(() => { const ids = [...new Set(r.alloc.lines.filter((l) => l.short > 0).map((l) => l.orderId))]; return ids.length === 1 ? ids[0] : null; })()} /> }] : []),
    ];
    const table = <div data-help="advisor-short-list"><ResponsiveTable rows={short} columns={cols} rowKey={(r) => r.item.id} caption="Items short now" /></div>;
    return (
      <ListPage {...common}
        isEmpty={short.length === 0}
        empty={<EmptyState icon={Lightbulb} title="Nothing is short" action={only && <LinkButton href={href("short")} variant="secondary">Show all items</LinkButton>}>
          Every open customer order is covered by stock or by vendor POs on the way.
        </EmptyState>}
        resultSummary={`${short.length} item${short.length === 1 ? "" : "s"} short · most urgent first · the oldest order gets the stock first`}>
        {canPo ? (
          <MultiPoProvider rows={toMultiPoRows(short, advice, seeCost)} showCost={seeCost}>
            <MultiPoToolbar dataHelp="advisor-select-order" />
            {table}
            <MultiPoBar dataHelp="advisor-po-bar" />
          </MultiPoProvider>
        ) : table}
      </ListPage>
    );
  }

  // ------------------------------------------------------------------ coming up (quotes)
  if (tab === "coming") {
    type R = (typeof coming)[number];
    const cols: Column<R>[] = [
      { key: "item", header: "Item", card: "title", className: "max-w-64 whitespace-normal", cell: (r) => <ItemCell item={r.item} /> },
      { key: "extra", header: "Extra needed if won", align: "right", card: "amount", nowrap: true,
        cell: (r) => r.soft.extraNeeded > 0
          ? <span className="font-semibold text-warning">{qty(r.soft.extraNeeded)} <span className="text-caption font-normal text-ink-faint">{r.item.uom}</span></span>
          : <StatusPill semantic="success" label="Covered" /> },
      { key: "quotes", header: "Open quotes", className: "min-w-48 whitespace-normal",
        cell: (r) => (
          <ul data-help="advisor-coming-quotes" className="relative z-[1] space-y-0.5 text-caption">
            {r.soft.quotes.map((q) => (
              <li key={q.quotationId}>
                {seeQuotes ? <Link href={`/quotations/${q.quotationId}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{q.quotationNumber}</Link> : <span className="font-medium">{q.quotationNumber}</span>}
                <span className="text-ink-soft">{q.customerName ? ` · ${q.customerName}` : ""} · {statusLabel(q.status)} · {qty(q.need)}</span>
              </li>
            ))}
          </ul>
        ) },
      { key: "free", header: "Free after orders", align: "right", nowrap: true,
        cell: (r) => <span className={cx(r.alloc.short > 0 && "text-danger")}>{r.alloc.short > 0 ? `short ${qty(r.alloc.short)}` : qty(r.alloc.freeAfter)}</span> },
      { key: "vendor", header: "Suggested vendor", className: "min-w-64 max-w-96 whitespace-normal",
        cell: (r) => <VendorPick advice={advice.get(r.item.id)} showCost={seeCost} /> },
      ...(canPo ? [{ key: "act", header: <span className="sr-only">Actions</span>, label: "Actions", card: "actions" as const,
        cell: (r: R) => <RaisePoButton variant="secondary" advice={advice.get(r.item.id)} itemId={r.item.id} qty={r.soft.extraNeeded} /> }] : []),
    ];
    return (
      <ListPage {...common}
        isEmpty={coming.length === 0}
        empty={<EmptyState icon={Lightbulb} title="No open quotes for stocked items">Quotes that are sent, in negotiation or won (and not yet an order) show here.</EmptyState>}
        resultSummary={`${coming.length} item${coming.length === 1 ? "" : "s"} in open quotes · not counted in Short now until the quote becomes an order`}>
        <div data-help="advisor-coming-list"><ResponsiveTable rows={coming} columns={cols} rowKey={(r) => r.item.id} caption="Items in open quotes" /></div>
      </ListPage>
    );
  }

  // ------------------------------------------------------------------ next 3 months
  type R = (typeof plans)[number];
  const cols: Column<R>[] = [
    { key: "item", header: "Item", card: "title", className: "max-w-64 whitespace-normal", cell: (r) => <ItemCell item={r.item} /> },
    { key: "keep", header: "Consider keeping", align: "right", card: "amount", nowrap: true,
      cell: (r) => <span data-help="advisor-plan-keep" className="font-semibold text-ink">{qty(r.plan.suggest)} <span className="text-caption font-normal text-ink-faint">{r.item.uom}</span></span> },
    { key: "use", header: "Used per month", align: "right", nowrap: true, cell: (r) => qty(r.plan.monthly) },
    { key: "free", header: "Free now", align: "right", nowrap: true,
      cell: (r) => <span title={`${qty(r.onHand)} in stock + ${qty(r.incoming)} on order, less ${qty(r.openDemand)} for open orders`}>{qty(r.plan.free)}</span> },
    { key: "vendor", header: "Suggested vendor", className: "min-w-64 max-w-96 whitespace-normal",
      cell: (r) => <VendorPick advice={advice.get(r.item.id)} showCost={seeCost} /> },
    ...(canPo ? [{ key: "act", header: <span className="sr-only">Actions</span>, label: "Actions", card: "actions" as const,
      cell: (r: R) => <RaisePoButton variant="secondary" advice={advice.get(r.item.id)} itemId={r.item.id} qty={r.plan.suggest} /> }] : []),
  ];
  return (
    <ListPage {...common}
      isEmpty={plans.length === 0}
      empty={<EmptyState icon={Lightbulb} title="No stock suggestions">Suggestions appear once items are delivered to customers or issued to projects.</EmptyState>}
      resultSummary={`Average use over the last ${PLAN_HISTORY_MONTHS} months × ${PLAN_HORIZON_MONTHS}, less what is free after open orders. A guide, not a reorder level.`}>
      <div data-help="advisor-plan-list"><ResponsiveTable rows={plans} columns={cols} rowKey={(r) => r.item.id} caption="Suggested stock for the next 3 months" /></div>
    </ListPage>
  );
}
