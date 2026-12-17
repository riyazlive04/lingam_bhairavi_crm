import { and, eq, notInArray, sql } from "drizzle-orm";
import { LineChart } from "lucide-react";
import { getDb } from "@/db";
import { salesInvoices, serviceCalls } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { canSeeBuyingCost, canWrite } from "@/lib/rbac";
import { money, pct, round2 } from "@/lib/format";
import { newExpenseHref, profitAfterExpenses } from "@/lib/expense-targets";
import { amcCallExpenses, targetExpenses } from "@/lib/expense-targets-server";
import { LinkButton, cx } from "@/components/ui";
import { KeyValueGrid, SectionCard } from "@/components/patterns";

/**
 * Profit after expenses for an AMC contract or a service call (v8). Server component; renders nothing for roles
 * that may not see costs. Revenue is invoiced value before GST (cancelled and draft invoices left out). Approved
 * vouchers count as cost, pending ones are shown only. A contract also counts the vouchers on its service calls.
 */
export async function CostCard({ kind, id }: { kind: "amc" | "service_call"; id: number }) {
  const user = await getSession();
  if (!user || !canSeeBuyingCost(user.role)) return null;
  const db = await getDb();
  const excluded = ["draft", "cancelled"];
  let revenue = 0;
  if (kind === "amc") {
    const [r] = await db.select({ v: sql<number>`coalesce(sum(${salesInvoices.subtotal}),0)`.mapWith(Number) }).from(salesInvoices)
      .where(and(eq(salesInvoices.amcContractId, id), notInArray(salesInvoices.status, excluded)));
    revenue = round2(Number(r?.v ?? 0));
  } else {
    const [r] = await db.select({ v: sql<number>`coalesce(sum(${salesInvoices.subtotal}),0)`.mapWith(Number) }).from(serviceCalls)
      .innerJoin(salesInvoices, eq(salesInvoices.id, serviceCalls.salesInvoiceId))
      .where(and(eq(serviceCalls.id, id), notInArray(salesInvoices.status, excluded)));
    revenue = round2(Number(r?.v ?? 0));
  }
  const own = (await targetExpenses(db, kind, [id])).get(id) ?? { approved: 0, pending: 0 };
  const calls = kind === "amc" ? await amcCallExpenses(db, id) : { approved: 0, pending: 0 };
  const approved = round2(own.approved + calls.approved);
  const pending = round2(own.pending + calls.pending);
  const r = profitAfterExpenses(revenue, 0, approved);
  const addHref = newExpenseHref({ kind, id });
  const canAdd = canWrite(user, "expenses");

  return (
    <div data-help={kind === "amc" ? "amc-cost-card" : "service-call-cost-card"}>
      <SectionCard title={kind === "amc" ? "Profit on this contract" : "Cost of this call"} icon={LineChart}
        actions={canAdd && <LinkButton size="sm" variant="secondary" href={addHref}>Add expense</LinkButton>}>
        <KeyValueGrid columns={2} className="tabular-nums" items={[
          { label: "Invoiced", value: money(revenue), hint: "Before GST" },
          { label: "Expenses", value: money(approved), hint: pending > 0 ? `${money(pending)} more waiting for approval, not counted yet` : "Approved vouchers" },
          ...(kind === "amc" && (calls.approved > 0 || calls.pending > 0)
            ? [{ label: "Of which on its service calls", value: money(calls.approved), hint: calls.pending > 0 ? `${money(calls.pending)} pending` : undefined }]
            : []),
          { label: "Profit after expenses", value: <span className={cx("font-semibold", r.profit < 0 ? "text-danger" : "text-success")}>{money(r.profit)}</span>,
            hint: revenue > 0 ? `${pct(r.marginPct)} of invoiced` : "Nothing invoiced yet" },
        ]} />
      </SectionCard>
    </div>
  );
}
