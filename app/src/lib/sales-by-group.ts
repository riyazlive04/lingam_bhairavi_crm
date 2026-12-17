/**
 * Sales by item group (owner, Dec 2026: "sales report based on item category (Group), at item level").
 *
 * Source: lines of issued sales invoices (tax invoices, bills of supply and cash bills; draft and cancelled left out)
 * dated in the period. Invoices brought in from Tally count only for lines that carry an item. Lines are grouped by
 * the item's Group (items.group_name); a line with no item, or an item with no group, goes to "Not grouped".
 * Value is before GST. Cost is known only for lines billed against an order line that was delivered with a cost
 * (average delivery cost x quantity); other lines have no cost, and margin is worked out on the costed lines only.
 * Credit notes are not taken off. Maintainer: Sirah Digital.
 */
import "server-only";
import { and, eq, gte, lte, notInArray, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import { items, salesInvoiceLines, salesInvoices } from "@/db/schema";
import type { CompanyKey } from "@/lib/companies";
import { round2 } from "@/lib/format";
import { spMatch, type SpValue } from "./salesperson-reports";

export const NOT_GROUPED = "Not grouped";

export type GroupFigures = {
  qty: number;
  invoices: number;
  /** before GST */
  value: number;
  /** cost of the lines whose cost is known; null when none is */
  cost: number | null;
  /** value of the lines whose cost is known */
  costedValue: number;
  /** (costed value - cost) / costed value, in %; null without cost */
  marginPct: number | null;
};
export type ItemSalesRow = GroupFigures & { key: string; itemId: number | null; code: string | null; name: string; size: string | null; make: string | null; unit: string | null };
export type GroupSalesRow = GroupFigures & { group: string; items: ItemSalesRow[] };
export type SalesByGroup = { groups: GroupSalesRow[]; total: GroupFigures };

/** A line as read from the database (pure input to `groupSales`). */
export type SalesLine = {
  invoiceId: number; itemId: number | null; description: string; qty: number; amount: number; unitCost: number | null;
  code: string | null; name: string | null; size: string | null; make: string | null; uom: string | null; groupName: string | null;
};

type Acc = { qty: number; inv: Set<number>; value: number; cost: number; costed: number; anyCost: boolean };
const acc = (): Acc => ({ qty: 0, inv: new Set(), value: 0, cost: 0, costed: 0, anyCost: false });
const add = (a: Acc, l: SalesLine) => {
  a.qty += l.qty; a.inv.add(l.invoiceId); a.value += l.amount;
  if (l.unitCost != null && l.unitCost > 0) { a.cost += l.unitCost * l.qty; a.costed += l.amount; a.anyCost = true; }
};
const figures = (a: Acc): GroupFigures => {
  const cost = a.anyCost ? round2(a.cost) : null;
  return {
    qty: round2(a.qty), invoices: a.inv.size, value: round2(a.value), cost, costedValue: round2(a.costed),
    marginPct: cost != null && a.costed > 0 ? round2(((a.costed - a.cost) / a.costed) * 100) : null,
  };
};

/** Pure: groups the lines, items inside each group, both sorted by value (highest first). */
export function groupSales(lines: readonly SalesLine[]): SalesByGroup {
  const groups = new Map<string, { a: Acc; items: Map<string, { a: Acc; l: SalesLine }> }>();
  const total = acc();
  for (const l of lines) {
    const g = l.itemId != null && l.groupName?.trim() ? l.groupName.trim() : NOT_GROUPED;
    let gr = groups.get(g);
    if (!gr) groups.set(g, (gr = { a: acc(), items: new Map() }));
    // free-text lines (no item) are kept apart by their description
    const k = l.itemId != null ? `i${l.itemId}` : `d:${l.description.trim().toLowerCase().slice(0, 120)}`;
    let it = gr.items.get(k);
    if (!it) gr.items.set(k, (it = { a: acc(), l }));
    add(gr.a, l); add(it.a, l); add(total, l);
  }
  const out: GroupSalesRow[] = [...groups.entries()].map(([group, gr]) => ({
    group, ...figures(gr.a),
    items: [...gr.items.entries()].map(([key, it]) => ({
      key, itemId: it.l.itemId, code: it.l.code, name: it.l.itemId != null ? it.l.name ?? it.l.description : it.l.description,
      size: it.l.size, make: it.l.make, unit: it.l.uom, ...figures(it.a),
    })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)),
  }));
  out.sort((a, b) => (a.group === NOT_GROUPED ? 1 : 0) - (b.group === NOT_GROUPED ? 1 : 0) || b.value - a.value || a.group.localeCompare(b.group));
  return { groups: out, total: figures(total) };
}

/** Sales by item group for the period (all time without dates), optionally for one salesperson and one customer. */
export async function salesByItemGroup(db: DB, opts: { from?: string; to?: string; company?: CompanyKey; salesperson?: SpValue | null; customerId?: number } = {}): Promise<SalesByGroup> {
  const conds: (SQL | undefined)[] = [
    notInArray(salesInvoices.status, ["draft", "cancelled"]),
    opts.company ? eq(salesInvoices.company, opts.company) : undefined,
    opts.from ? gte(salesInvoices.invoiceDate, opts.from) : undefined,
    opts.to ? lte(salesInvoices.invoiceDate, opts.to) : undefined,
    opts.customerId ? eq(salesInvoices.customerId, opts.customerId) : undefined,
    opts.salesperson != null ? spMatch(salesInvoices.salespersonId, opts.salesperson) : undefined,
    // a bill pulled from Tally counts only for its lines with an item
    sql`(${salesInvoiceLines.itemId} is not null or not exists (select 1 from tally_links tl where tl.entity_type = 'sales_invoice' and tl.entity_id = ${salesInvoices.id} and tl.hash like 'pulled:%'))`,
  ];
  const rows = await db.select({
    invoiceId: salesInvoices.id, itemId: salesInvoiceLines.itemId, description: salesInvoiceLines.description,
    qty: salesInvoiceLines.qty, amount: salesInvoiceLines.amount,
    unitCost: sql<number | null>`(select sum(dl.qty * dl.cost_rate) / nullif(sum(dl.qty), 0) from delivery_lines dl
      where ${salesInvoiceLines.orderLineId} is not null and dl.order_line_id = ${salesInvoiceLines.orderLineId} and dl.cost_rate > 0)`,
    code: items.code, name: items.name, size: items.size, make: items.make, uom: sql<string | null>`coalesce(${items.uom}, ${salesInvoiceLines.unit})`, groupName: items.groupName,
  })
    .from(salesInvoiceLines)
    .innerJoin(salesInvoices, eq(salesInvoices.id, salesInvoiceLines.invoiceId))
    .leftJoin(items, eq(items.id, salesInvoiceLines.itemId))
    .where(and(...conds));
  return groupSales(rows.map((r) => ({
    ...r, qty: Number(r.qty) || 0, amount: Number(r.amount) || 0, unitCost: r.unitCost == null ? null : Number(r.unitCost),
  })));
}
