import type { ReactNode } from "react";
import Link from "@/components/link";
import { and, asc, count, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { Download, Plus, Upload } from "lucide-react";
import { getDb } from "@/db";
import { items, vendors } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canEditItemHsn, canSeeBuyingCost, canSeeSellingValues, canSeeVendorRates, canWrite } from "@/lib/rbac";
import { updateItemTax } from "../actions";
import { SubmitButton } from "@/components/submit-button";
import { SYSTEMS } from "@/lib/constants";
import { fmtDate, money, money0, pct, todayIST, addDays } from "@/lib/format";
import { NB_SIZES, STALE_DAYS_DEFAULT, STALE_DAYS_VOLATILE, isPriceStale, latestCostOf, normaliseNB, priceAgeDays, suggestedSupplyRate } from "@/lib/items";
import { EmptyState, Flash, LinkButton, Select, Table, Td, Th, buttonClass, cx } from "@/components/ui";
import { qs, withParams, type QueryParams } from "@/lib/url";
import {
  FilterPills, ListEmpty, ListFilters, ListPage, Pagination, ResponsiveTable, SectionCard, StatusPill, Tabs,
  type Column,
} from "@/components/patterns";

export const metadata = { title: "Item and price master" };

const PAGE_SIZE = 100;
/** Non-NB items listed under the size matrix (the item list has the rest). */
const OTHERS_LIMIT = 40;

type SP = { q?: string; system?: string; group?: string; make?: string; stale?: string; hsn?: string; view?: string; basis?: string; page?: string; ok?: string; err?: string };

/** v9: an item with no HSN (blank or spaces) */
const noHsn = sql`coalesce(trim(${items.hsn}), '') = ''`;

const itemsHref = (params: QueryParams) => withParams("/items", params);

const linkCls = "text-brand-700 hover:underline dark:text-brand-300";

export default async function ItemsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("items");
  const sp = await searchParams;
  const db = await getDb();
  const seeCost = canSeeVendorRates(user.role);
  // selling rates are hidden from site engineers and store; markup % is our margin (admin and accounts only)
  const seeSell = canSeeSellingValues(user.role);
  const seeMarkup = canSeeBuyingCost(user.role);
  const write = canWrite(user, "items");
  const hsnEdit = canEditItemHsn(user); // v9: Accounts may fill in HSN and GST %
  const missingHsn = sp.hsn === "missing";
  const today = todayIST();
  // the price matrix shows prices only, so roles that may see neither cost nor selling rates get the list
  const view = sp.view === "matrix" && (seeCost || seeSell) ? "matrix" : "list";
  const system = sp.system && sp.system in SYSTEMS ? sp.system : "";

  const conds: (SQL | undefined)[] = [eq(items.active, true)];
  if (system) conds.push(eq(items.system, system));
  if (sp.group) conds.push(eq(items.groupName, sp.group));
  if (sp.make) conds.push(eq(items.make, sp.make));
  if (sp.q) {
    const like = `%${sp.q.trim()}%`;
    conds.push(or(ilike(items.code, like), ilike(items.name, like), ilike(items.size, like), ilike(items.groupName, like), ilike(items.make, like)));
  }
  if (sp.stale === "1") {
    conds.push(sql`(${items.lastPurchaseDate} is null or (${items.volatilePrice} and ${items.lastPurchaseDate} < ${addDays(today, -STALE_DAYS_VOLATILE)}) or (not ${items.volatilePrice} and ${items.lastPurchaseDate} < ${addDays(today, -STALE_DAYS_DEFAULT)}))`);
  }
  if (missingHsn) conds.push(noHsn);
  const where = and(...conds);

  const groupConds = system ? eq(items.system, system) : undefined;
  const [groups, makes, [{ n: missingCount }]] = await Promise.all([
    db.selectDistinct({ g: items.groupName }).from(items).where(and(eq(items.active, true), groupConds)).orderBy(asc(items.groupName)),
    db.selectDistinct({ m: items.make }).from(items).where(and(eq(items.active, true), groupConds, sql`${items.make} is not null`)).orderBy(asc(items.make)),
    db.select({ n: count() }).from(items).where(and(eq(items.active, true), noHsn)),
  ]);

  const base = { q: sp.q, system, group: sp.group, make: sp.make, stale: sp.stale, hsn: missingHsn ? "missing" : undefined };
  const activeFilters = [sp.q?.trim(), system, sp.group, sp.make].filter(Boolean).length;
  const clearHref = itemsHref({ view: view === "matrix" ? "matrix" : undefined, stale: view === "list" ? sp.stale : undefined, hsn: view === "list" && missingHsn ? "missing" : undefined });

  const tabs = (
    <Tabs label="Item views" active={view} items={[
      { id: "list", label: <span data-help="item-tab-list">Item list</span>, href: itemsHref({ ...base }) },
      ...(seeCost || seeSell ? [{ id: "matrix", label: <span data-help="item-tab-matrix">Price master (size matrix)</span>, href: itemsHref({ ...base, view: "matrix" }) }] : []),
    ]} />
  );
  const filters = (
    <>
      {view === "list" && (
        <div data-help="item-stale-filter"><FilterPills label="Filter by price age" items={[
          { label: "All items", href: itemsHref({ ...base, stale: undefined }), active: sp.stale !== "1" },
          { label: "Stale prices only", href: itemsHref({ ...base, stale: "1" }), active: sp.stale === "1" },
        ]} /></div>
      )}
      {view === "list" && (
        <div data-help="item-missing-hsn"><FilterPills label="Filter by HSN" items={[
          { label: "Any HSN", href: itemsHref({ ...base, hsn: undefined }), active: !missingHsn },
          { label: `Missing HSN (${Number(missingCount)})`, href: itemsHref({ ...base, hsn: "missing" }), active: missingHsn },
        ]} /></div>
      )}
      <div data-help="item-search"><ListFilters q={sp.q} placeholder="Search code, name, size, make" clearHref={clearHref} activeCount={activeFilters}
        hidden={{ view: view === "matrix" ? "matrix" : undefined, stale: view === "list" ? sp.stale : undefined, hsn: view === "list" && missingHsn ? "missing" : undefined, basis: view === "matrix" ? sp.basis : undefined }}>
        <Select name="system" defaultValue={system} aria-label="System">
          <option value="">All systems</option>
          {Object.entries(SYSTEMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select name="group" defaultValue={sp.group ?? ""} aria-label="Group">
          <option value="">All groups</option>
          {groups.map((g) => <option key={g.g} value={g.g}>{g.g}</option>)}
        </Select>
        <Select name="make" defaultValue={sp.make ?? ""} aria-label="Make">
          <option value="">All makes</option>
          {makes.map((m) => m.m && <option key={m.m} value={m.m}>{m.m}</option>)}
        </Select>
      </ListFilters></div>
    </>
  );

  const header = {
    title: "Item and price master",
    subtitle: "Latest cost is picked up from posted supplier invoices, so you never have to re-check prices for each quotation.",
    secondaryActions: (<>
      <a href={"/items/export" + qs({ system, group: sp.group, make: sp.make, q: sp.q })} className={buttonClass("secondary")} data-help="item-export">
        <Download className="icon-sm" aria-hidden /> Download Excel
      </a>
      {canWrite(user, "settings") && <LinkButton href="/settings/imports?kind=items" variant="secondary" data-help="import-open"><Upload className="icon-sm" aria-hidden /> Import</LinkButton>}
      {write && <LinkButton href="/items/master-import" variant="secondary"><Upload className="icon-sm" aria-hidden /> Import master BOQ</LinkButton>}
    </>
    ),
    primaryAction: write && <LinkButton href="/items/new" data-help="item-new"><Plus className="icon-sm" aria-hidden /> New item</LinkButton>,
    tabs,
    notices: <Flash ok={sp.ok} err={sp.err} />,
    filters,
  };

  if (view === "matrix") {
    return <PriceMatrix header={header} where={where} seeCost={seeCost && seeSell} basis={seeCost && (!seeSell || sp.basis !== "sell") ? "cost" : "sell"} base={base} />;
  }

  // ------------------------------------------------------------------ item list
  const page = Math.max(1, Number(sp.page) || 1);
  const [[{ n }], rows] = await Promise.all([
    db.select({ n: count() }).from(items).where(where),
    db
      .select({ it: items, vendorName: vendors.name })
      .from(items)
      .leftJoin(vendors, eq(vendors.id, items.lastPurchaseVendorId))
      .where(where)
      .orderBy(asc(items.system), asc(items.groupName), asc(items.code))
      .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
  ]);
  const total = Number(n);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    { key: "code", header: "Code", card: "title", nowrap: true,
      cell: ({ it }) => <Link href={`/items/${it.id}`} className={cx("rt-stretch font-mono text-xs font-medium", linkCls)}>{it.code}</Link> },
    { key: "item", header: "Item", card: "subtitle", className: "max-w-72 whitespace-normal",
      cell: ({ it }) => (
        <>
          <div className="font-medium text-ink">{it.name}</div>
          <div className="text-caption text-ink-faint">{SYSTEMS[it.system as keyof typeof SYSTEMS] ?? it.system} · {it.groupName}</div>
        </>
      ) },
    { key: "size", header: "Size", nowrap: true, cell: ({ it }) => it.size ?? "-" },
    { key: "make", header: "Make", priority: 3, cell: ({ it }) => it.make ?? "-" },
    { key: "uom", header: "UOM", priority: 3, cell: ({ it }) => it.uom },
    // v9: with Missing HSN on, people who may edit HSN fill it in row by row
    missingHsn && hsnEdit
      ? { key: "hsn", header: "HSN/SAC", card: "badge" as const, cell: ({ it }: Row) => (
        <form action={updateItemTax} className="relative z-[1] flex items-center gap-1.5" data-help="item-hsn-inline">
          <input type="hidden" name="id" value={it.id} />
          <input type="hidden" name="back" value={itemsHref({ ...base, page: page > 1 ? page : undefined })} />
          <input name="hsn" required inputMode="numeric" maxLength={8} pattern="[0-9]{4,8}" placeholder="HSN" autoComplete="off" aria-label={`HSN for ${it.code}`}
            className="h-8 w-24 rounded-md border border-line bg-surface px-2 font-mono text-xs text-ink outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20" />
          <SubmitButton size="sm" variant="secondary" pendingText="Saving…">Save</SubmitButton>
        </form>
      ) }
      : { key: "hsn", header: "HSN", priority: 3 as const, nowrap: true, cell: ({ it }: Row) => (it.hsn ? <span className="font-mono text-xs">{it.hsn}</span> : <span className="text-ink-faint">-</span>) },
    ...(seeCost ? [
      { key: "cost", header: <span data-help="item-col-cost">Latest cost</span>, label: "Latest cost", align: "right" as const, nowrap: true, cell: ({ it }: Row) => money(latestCostOf(it).rate) },
      { key: "source", header: "Source", priority: 3 as const, className: "text-caption",
        cell: ({ it, vendorName }: Row) => {
          const c = latestCostOf(it);
          return c.source === "purchase"
            ? <span title={vendorName ?? undefined}>{fmtDate(c.date)}<div className="max-w-40 truncate text-ink-faint">{vendorName ?? "-"}</div></span>
            : c.source === "list" ? <StatusPill semantic="neutral" label="List price" noDot /> : <StatusPill semantic="danger" label="No price" noDot />;
        } },
      { key: "age", header: <span data-help="item-col-age">Age</span>, label: "Age", align: "right" as const, card: "badge" as const, nowrap: true,
        cell: ({ it }: Row) => {
          const age = priceAgeDays(it.lastPurchaseDate, today);
          if (age == null) return <span className="text-ink-faint">-</span>;
          const stale = isPriceStale(it, today);
          return <StatusPill semantic={stale ? (it.volatilePrice ? "danger" : "warning") : "success"} label={`${age}d${stale ? " · stale" : ""}`} />;
        } },
    ] : []),
    ...(seeSell ? [{ key: "lastSale", header: "Last sale", align: "right" as const, nowrap: true, priority: 3 as const,
      cell: ({ it }: Row) => it.lastSaleRate != null ? <span title={fmtDate(it.lastSaleDate)}>{money(it.lastSaleRate)}</span> : "-" }] : []),
    ...(seeMarkup ? [{ key: "markup", header: "Markup", align: "right" as const, priority: 3 as const, cell: ({ it }: Row) => pct(it.markupPct, 0) }] : []),
    ...(seeSell ? [{ key: "sell", header: <span data-help="item-col-sell">Suggested sell</span>, label: "Suggested sell", align: "right" as const, card: "amount" as const, nowrap: true, className: "font-medium",
      cell: ({ it }: Row) => money0(suggestedSupplyRate(latestCostOf(it).rate, it.markupPct)) }] : []),
  ];

  return (
    <ListPage
      {...header}
      isEmpty={rows.length === 0}
      empty={
        <ListEmpty filtered={activeFilters > 0 || sp.stale === "1" || missingHsn} noun="items" clearHref="/items"
          action={write && <LinkButton href="/items/new"><Plus className="icon-sm" aria-hidden /> Add the first item</LinkButton>}>
          Add items to the master so quotations and purchase invoices can pick them up.
        </ListEmpty>
      }
      resultSummary={
        <>
          {total} item{total === 1 ? "" : "s"}
          {seeCost && <> · prices are buying cost. Stale means volatile items over {STALE_DAYS_VOLATILE} days, others over {STALE_DAYS_DEFAULT} days since the last purchase.</>}
        </>
      }
      pagination={<Pagination page={page} pages={pages} total={total} noun="items" href={(p) => itemsHref({ ...base, page: p })} />}
    >
      <div data-help="item-list"><ResponsiveTable tall rows={rows} columns={columns} rowKey={(r) => r.it.id} caption="Items" /></div>
    </ListPage>
  );
}

type Header = {
  title: string; subtitle: string; secondaryActions: ReactNode; primaryAction: ReactNode; tabs: ReactNode; notices: ReactNode; filters: ReactNode;
};

async function PriceMatrix({ header, where, seeCost, basis, base }: {
  header: Header; where: SQL | undefined; seeCost: boolean; basis: "cost" | "sell"; base: Record<string, string | undefined>;
}) {
  const db = await getDb();
  const rows = await db
    .select({
      id: items.id, code: items.code, name: items.name, groupName: items.groupName, make: items.make, size: items.size, markupPct: items.markupPct,
      lastPurchaseRate: items.lastPurchaseRate, lastPurchaseDate: items.lastPurchaseDate, lastPurchaseVendorId: items.lastPurchaseVendorId, listPrice: items.listPrice,
    })
    .from(items).where(where).orderBy(asc(items.system), asc(items.groupName), asc(items.make));
  type Cell = { id: number; rate: number | null; source: string; code: string };
  const matrix = new Map<string, { group: string; make: string | null; cells: Map<string, Cell> }>();
  const used = new Set<string>();
  const others: typeof rows = [];
  for (const it of rows) {
    const nb = normaliseNB(it.size);
    if (!nb) { others.push(it); continue; }
    const key = `${it.groupName}||${it.make ?? ""}`;
    if (!matrix.has(key)) matrix.set(key, { group: it.groupName, make: it.make, cells: new Map() });
    const c = latestCostOf(it);
    const rate = basis === "cost" ? c.rate : suggestedSupplyRate(c.rate, it.markupPct);
    matrix.get(key)!.cells.set(nb, { id: it.id, rate, source: c.source, code: it.code });
    used.add(nb);
  }
  const sizes = NB_SIZES.filter((s) => used.has(s));
  type MatrixRow = { group: string; make: string | null; cells: Map<string, Cell> };
  const matrixRows: MatrixRow[] = [...matrix.values()];
  const othersShown = others.slice(0, OTHERS_LIMIT);
  const filtered = !!(base.q || base.system || base.group || base.make);

  return (
    <ListPage
      {...header}
      filters={
        <>
          {header.filters}
          {seeCost && (
            <div data-help="item-basis-filter"><FilterPills label="Price basis" items={[
              { label: "Buying cost", href: itemsHref({ ...base, view: "matrix" }), active: basis === "cost" },
              { label: "Selling rate", href: itemsHref({ ...base, view: "matrix", basis: "sell" }), active: basis === "sell" },
            ]} /></div>
          )}
        </>
      }
      isEmpty={rows.length === 0}
      empty={<ListEmpty filtered={filtered} noun="items" clearHref="/items?view=matrix">Add items to the master to build the price matrix.</ListEmpty>}
      resultSummary={
        <>
          Rows are item groups, columns are pipe sizes from 300 NB down to 25 NB, like the client price list. Showing{" "}
          <strong className="text-ink">{basis === "cost" ? "latest buying cost" : "suggested selling rate"}</strong>. <span className="italic">Italic</span> means list price (not yet purchased).
        </>
      }
    >
      <div className="space-y-4">
        {matrix.size === 0 ? (
          <EmptyState title="No NB sized items for these filters">The size matrix covers pipes, fittings and valves sized in NB. Other items are listed below and in the item list.</EmptyState>
        ) : (
          <div data-help="item-matrix"><ResponsiveTable cards={false} stickyFirst tall rows={matrixRows} rowKey={(r) => r.group + (r.make ?? "")} caption="Price matrix by group and size"
            rowClassName={() => "hover:bg-muted/50"}
            columns={[
              { key: "group", header: "Group / make", className: "font-medium",
                cell: (r) => <>{r.group}{r.make && <div className="text-caption font-normal text-ink-faint">{r.make}</div>}</> },
              ...sizes.map((s): Column<MatrixRow> => ({
                key: s, header: s.replace("NB", " NB"), align: "right",
                cell: (r) => {
                  const c = r.cells.get(s);
                  return c
                    ? <Link href={`/items/${c.id}`} title={c.code} className={cx("hover:underline", c.source === "list" && "italic text-ink-soft")}>{c.rate == null ? "-" : money0(c.rate)}</Link>
                    : <span className="text-ink-faint" aria-label="Not stocked">·</span>;
                },
              })),
            ]} /></div>
        )}
        {others.length > 0 && (
          <SectionCard title="Other items not sized in NB" count={others.length} flush>
            <Table className="rounded-none border-0 shadow-none">
              <caption className="sr-only">Other items</caption>
              <thead><tr><Th>Group</Th><Th>Item</Th><Th>Size</Th><Th>Make</Th><Th className="text-right">{basis === "cost" ? "Latest cost" : "Suggested sell"}</Th></tr></thead>
              <tbody>
                {othersShown.map((it) => {
                  const c = latestCostOf(it);
                  const rate = basis === "cost" ? c.rate : suggestedSupplyRate(c.rate, it.markupPct);
                  return (
                    <tr key={it.id}>
                      <Td>{it.groupName}</Td>
                      <Td className="max-w-72 whitespace-normal"><Link href={`/items/${it.id}`} className="hover:underline">{it.name}</Link></Td>
                      <Td>{it.size ?? "-"}</Td><Td>{it.make ?? "-"}</Td>
                      <Td className={cx("text-right tabular-nums", c.source === "list" && "italic text-ink-soft")}>{money0(rate)}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            {others.length > othersShown.length && (
              <p className="border-t border-line px-4 py-3 text-sm text-ink-soft">
                Showing the first {othersShown.length} of {others.length}.{" "}
                <Link href={itemsHref({ ...base })} className={cx("font-medium", linkCls)}>See every item in the item list</Link>
              </p>
            )}
          </SectionCard>
        )}
      </div>
    </ListPage>
  );
}
