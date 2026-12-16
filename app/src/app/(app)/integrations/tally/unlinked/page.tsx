/**
 * Sales invoices brought in from Tally that the sync could not link to a CRM order (or an AMC contract), each with a
 * picker of that customer's orders. Linking ties the invoice to the order so order billing, P&L and project cash
 * include it. Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { Link2 } from "lucide-react";
import { getDb } from "@/db";
import { customers, salesInvoices, salesOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canRead, canWrite } from "@/lib/rbac";
import { fmtDate, money } from "@/lib/format";
import { EmptyState, Flash, Select } from "@/components/ui";
import { ListPage, ResponsiveTable, type Column } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { linkTallyInvoiceAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tally invoices without an order" };

const LIMIT = 300;

export default async function UnlinkedTallyInvoicesPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  if (!canRead(user.role, "integrations") && !canRead(user.role, "billing")) redirect("/forbidden");
  const write = canWrite(user.role, "integrations") || canWrite(user.role, "billing");
  const billingLink = canRead(user.role, "billing");
  const sp = await searchParams;
  const db = await getDb();

  const rows = await db
    .select({
      id: salesInvoices.id, number: salesInvoices.number, invoiceDate: salesInvoices.invoiceDate, total: salesInvoices.total, notes: salesInvoices.notes,
      customerId: salesInvoices.customerId, customerName: customers.name,
    })
    .from(salesInvoices)
    .innerJoin(customers, eq(customers.id, salesInvoices.customerId))
    .where(and(eq(salesInvoices.source, "tally"), isNull(salesInvoices.orderId), isNull(salesInvoices.amcContractId), ne(salesInvoices.status, "cancelled")))
    .orderBy(desc(salesInvoices.invoiceDate), desc(salesInvoices.id))
    .limit(LIMIT);
  const custIds = [...new Set(rows.map((r) => r.customerId))];
  const orders = custIds.length
    ? await db.select({ id: salesOrders.id, number: salesOrders.number, customerId: salesOrders.customerId, po: salesOrders.customerPoNumber, orderDate: salesOrders.orderDate })
      .from(salesOrders).where(and(inArray(salesOrders.customerId, custIds), ne(salesOrders.status, "cancelled"))).orderBy(desc(salesOrders.orderDate), desc(salesOrders.id))
    : [];
  const ordersOf = new Map<number, typeof orders>();
  for (const o of orders) ordersOf.set(o.customerId, [...(ordersOf.get(o.customerId) ?? []), o]);

  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    {
      key: "no", header: "Invoice", card: "title", nowrap: true,
      cell: (r) => <>
        {billingLink ? <Link href={`/billing/invoices/${r.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link> : <span className="font-medium">{r.number}</span>}
        <div className="text-caption font-normal text-ink-soft">{fmtDate(r.invoiceDate)}</div>
      </>,
    },
    { key: "customer", header: "Customer", card: "subtitle", className: "max-w-56 truncate", cell: (r) => r.customerName },
    {
      key: "tally", header: "What Tally says", priority: 3, className: "max-w-72 whitespace-normal text-caption text-ink-soft",
      cell: (r) => r.notes ? r.notes.slice(0, 200) : "No reference or narration",
    },
    { key: "total", header: "Total", align: "right", card: "amount", nowrap: true, cell: (r) => money(r.total) },
    {
      key: "link", header: <span className="sr-only">Link to an order</span>, label: "Order", card: "actions", align: "right",
      cell: (r) => {
        const list = ordersOf.get(r.customerId) ?? [];
        if (!list.length) return <span className="text-caption text-ink-soft">This customer has no orders</span>;
        if (!write) return <span className="text-caption text-ink-soft">{list.length} order{list.length === 1 ? "" : "s"}</span>;
        return (
          <form action={linkTallyInvoiceAction} className="flex items-center justify-end gap-2">
            <input type="hidden" name="invoiceId" value={r.id} />
            <Select name="orderId" required defaultValue="" aria-label={`Order for invoice ${r.number}`} className="max-w-56">
              <option value="" disabled>Choose order</option>
              {list.map((o) => <option key={o.id} value={o.id}>{o.number}{o.po ? ` · PO ${o.po}` : ""} · {fmtDate(o.orderDate)}</option>)}
            </Select>
            <SubmitButton size="sm" variant="secondary" pendingText="Linking…"><Link2 className="icon-sm" aria-hidden /> Link</SubmitButton>
          </form>
        );
      },
    },
  ];

  return (
    <ListPage
      back={{ href: "/integrations/tally", label: "Tally sync" }}
      title="Tally invoices without an order"
      subtitle="Sales invoices made in Tally that name no CRM order number or customer PO. Link each one to its order."
      notices={<Flash ok={sp.ok} err={sp.err} />}
      isEmpty={rows.length === 0}
      empty={
        <EmptyState title="Every Tally invoice is linked" icon={Link2}>
          Invoices from Tally are linked by themselves when the Tally reference or narration has the CRM order number or the customer&apos;s PO number.
        </EmptyState>
      }
      resultSummary={rows.length >= LIMIT ? `Showing the latest ${LIMIT}` : `${rows.length} invoice${rows.length === 1 ? "" : "s"} to link`}
    >
      <ResponsiveTable rows={rows} columns={columns} rowKey={(r) => r.id} caption="Tally invoices without an order" />
    </ListPage>
  );
}
