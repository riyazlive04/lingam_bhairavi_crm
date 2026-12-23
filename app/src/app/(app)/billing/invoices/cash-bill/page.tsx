import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, items } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canEditItemHsn, canWrite } from "@/lib/rbac";
import { gstLookupReady } from "@/lib/gst-lookup";
import { todayIST } from "@/lib/format";
import { isExtinguisherItem } from "@/lib/refill-invoice-match";
import { PAYMENT_MODES } from "@/lib/constants";
import { WALK_IN_CUSTOMER } from "@/lib/cash-bill";
import { Field, Flash, Input } from "@/components/ui";
import { FormFooter, FormPage, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { TallyDuplicateGuard } from "@/components/tally-duplicate-guard";
import { CashBillEditor, type CashPickItem } from "../../_components/cash-bill-editor";
import { checkCashBillTallyDuplicates, createCashBill } from "../../cash-bill-actions";
import { SalespersonSelect } from "@/components/salesperson-select";
import { salespersonOptions } from "@/lib/salesperson-server";

export const metadata = { title: "New cash bill" };

/** Quick cash bill for a small walk-in job (a refill, a few spares): buyer, lines, paid now or later. */
export default async function NewCashBillPage({ searchParams }: { searchParams: Promise<{ customerId?: string; err?: string }> }) {
  const user = await requireUser("billing", "invoices");
  if (!canWrite(user, "billing")) redirect("/billing/invoices?err=" + encodeURIComponent("You do not have permission to create bills"));
  const sp = await searchParams;
  const db = await getDb();
  const [itemRows, custRows, salespeople] = await Promise.all([
    db.select({ id: items.id, code: items.code, name: items.name, uom: items.uom, system: items.system, groupName: items.groupName, size: items.size, make: items.make, lastSaleRate: items.lastSaleRate, listPrice: items.listPrice, hsn: items.hsn })
      .from(items).where(eq(items.active, true)).orderBy(asc(items.code)),
    db.select({ id: customers.id, name: customers.name, phone: customers.phone }).from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    salespersonOptions(db),
  ]);
  const lookup = await gstLookupReady(db);
  const pick: CashPickItem[] = itemRows.map((i) => ({ id: i.id, code: i.code, name: i.name, uom: i.uom, rate: Number(i.lastSaleRate ?? i.listPrice ?? 0), ext: isExtinguisherItem(i), hsn: i.hsn }));

  return (
    <FormPage title="New cash bill" width="wide"
      subtitle="For small jobs such as a single refill, paid in advance or against the service. No GST, numbered on the cash bill series."
      back={{ href: "/billing/invoices", label: "Invoices" }} notices={<Flash err={sp.err} />}>
      <form action={createCashBill} className="space-y-4">
        <TallyDuplicateGuard check={checkCashBillTallyDuplicates} kind="sales" hrefBase="/billing/invoices/" />
        <FormSection title="Bill" columns={1}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bill date" required><Input type="date" name="invoiceDate" required defaultValue={todayIST()} data-help="cb-date" /></Field>
            <SalespersonSelect options={salespeople} value={null} />
          </div>
          <CashBillEditor customers={custRows.filter((c) => c.name !== WALK_IN_CUSTOMER)} items={pick} paymentModes={PAYMENT_MODES} initialCustomerId={Number(sp.customerId) || undefined}
            canCreateCustomer={canWrite(user, "customers")} lookup={lookup} canSaveToItem={canEditItemHsn(user)} />
        </FormSection>
        <FormFooter cancelHref="/billing/invoices" note="The bill counts in receivables, payments and reports like any bill without GST.">
          <SubmitButton data-help="cb-issue" pendingText="Issuing…">Issue cash bill</SubmitButton>
        </FormFooter>
      </form>
    </FormPage>
  );
}
