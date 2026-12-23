import { redirect } from "next/navigation";
import { getActiveCompany } from "@/lib/active-company";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canEditItemHsn, canRead, canWrite } from "@/lib/rbac";
import { gstLookupReady } from "@/lib/gst-lookup";
import { addDays, qty, todayIST } from "@/lib/format";
import { getPoTerms, soPrefill } from "@/lib/purchase-orders";
import { parsePrefillLines } from "@/lib/advisor-core";
import { Flash, LinkButton } from "@/components/ui";
import { Callout, FormPage } from "@/components/patterns";
import { PurchaseOrderForm, type POFLine } from "../_components/po-form";
import { poFormData } from "../_lib/data";
import { savePurchaseOrder } from "../actions";

export const metadata = { title: "New purchase order" };

export default async function NewPurchaseOrderPage({ searchParams }: { searchParams: Promise<{ salesOrderId?: string; so?: string; vendor?: string; project?: string; lines?: string; err?: string }> }) {
  const user = await requireUser("purchaseOrders");
  const company = await getActiveCompany(user); // v7: active company
  if (!canWrite(user, "purchaseOrders")) redirect("/forbidden");
  const sp = await searchParams;
  const db = await getDb();
  const today = todayIST();

  // Rule 16: /purchase-orders/new?salesOrderId=X prefills the customer order's pending lines.
  const soId = Number(sp.salesOrderId);
  const pre = Number.isInteger(soId) && soId > 0 ? await soPrefill(db, soId) : null;
  if (sp.salesOrderId && !pre) redirect("/purchase-orders/new?err=" + encodeURIComponent("Customer order not found"));
  // ?so=X with ?lines= (from What to buy or a shortfall on the order): the advised lines, linked to that customer order
  const linkSoId = !pre && sp.lines ? Number(sp.so) : NaN;
  const linked = Number.isInteger(linkSoId) && linkSoId > 0 ? await soPrefill(db, linkSoId) : null;

  const [data, terms] = await Promise.all([
    poFormData(db, { includeItemIds: pre?.lines.map((l) => l.itemId) ?? [], includeSalesOrderId: pre?.so.id ?? linked?.so.id ?? null, company }),
    getPoTerms(db, company),
  ]);
  const vendor = data.vendors.find((v) => v.active && String(v.id) === sp.vendor);
  // ?lines=itemId:qty,... from the purchase advisor (What to buy); rate 0 = the form fills this vendor's last rate
  const advised: POFLine[] = pre ? [] : parsePrefillLines(sp.lines).flatMap((l, i) => {
    const it = data.items.find((x) => x.id === l.itemId);
    const soLine = linked?.lines.find((x) => x.itemId === it?.id);
    return it ? [{ key: `adv${it.id}-${i}`, itemId: it.id, description: "", qty: l.qty, rate: 0, gstRate: it.gstRate, salesOrderLineId: soLine?.salesOrderLineId ?? null, soInfo: linked ? `Short on ${linked.so.number}` : "Suggested by What to buy" }] : [];
  });
  const lines: POFLine[] = advised.length ? advised : (pre?.lines ?? []).map((l, i) => ({
    key: `so${l.salesOrderLineId}-${i}`, itemId: l.itemId, description: "", qty: l.toOrder, rate: 0, gstRate: l.gstRate,
    salesOrderLineId: l.salesOrderLineId,
    soInfo: `${qty(l.soQty)} ordered by customer, ${qty(l.deliveredQty)} delivered${l.alreadyOrdered ? `, ${qty(l.alreadyOrdered)} already on other POs` : ""}`,
  }));
  const so = pre?.so;
  const soLabel = so ? data.salesOrders.find((s) => s.id === so.id) : null;
  const ordersLink = so && canRead(user, "orders");

  return (
    <FormPage
      width="wide"
      title={so ? `Vendor PO for ${so.number}` : "New purchase order"}
      subtitle={so
        ? <>Lines still to buy for {soLabel?.customerName ?? "the customer"}&apos;s order{so.customerPoNumber ? ` (PO ${so.customerPoNumber})` : ""}. Remove lines you will buy from another vendor. You can raise a second PO for them.</>
        : "Order material from a vendor. Rates start from this vendor's last price, else the latest cost."}
      back={so && ordersLink ? { href: `/orders/${so.id}`, label: so.number } : { href: "/purchase-orders", label: "Purchase orders" }}
      notices={
        <>
          <Flash err={sp.err} />
          {pre && (pre.noItem > 0 || pre.covered > 0) && (
            <Callout tone="info" action={ordersLink && <LinkButton href={`/orders/${so!.id}`} variant="secondary" size="sm">View the order</LinkButton>}>
              {pre.covered > 0 && `${pre.covered} line${pre.covered === 1 ? " is" : "s are"} already delivered or fully on other POs. `}
              {pre.noItem > 0 && `${pre.noItem} free-text line${pre.noItem === 1 ? " is" : "s are"} not linked to the item master, so ${pre.noItem === 1 ? "it" : "they"} cannot go on a PO.`}
            </Callout>
          )}
          {pre && pre.lines.length === 0 && (
            <Callout tone="warning">Nothing is left to buy for this order. You can still add items by hand.</Callout>
          )}
        </>
      }
    >
      <PurchaseOrderForm
        action={savePurchaseOrder}
        vendors={data.vendors.filter((v) => v.active)}
        projects={data.projects}
        salesOrders={data.salesOrders}
        items={data.items}
        vendorRates={data.vendorRates}
        canSaveToItem={canEditItemHsn(user)} canCreateVendor={canWrite(user, "vendors")} lookup={await gstLookupReady(db)}
        initial={{
          vendorId: vendor?.id ?? null, poDate: today, expectedDate: addDays(today, 7), salesOrderId: so?.id ?? linked?.so.id ?? null,
          projectId: so?.projectId ?? linked?.so.projectId ?? (Number(sp.project) || null), terms, notes: "", lines,
        }}
      />
    </FormPage>
  );
}
