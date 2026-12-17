/**
 * Stock shortfall pop-up for the sales order and quotation detail pages. Maintainer: Sirah Digital.
 * Server component: <ShortfallCallout orderId={o.id} role={user.role} /> or <ShortfallCallout quotationId={q.id} role={user.role} />.
 * Renders nothing when nothing is short or the role cannot read the advisor. No buying prices are shown here.
 */
import Link from "@/components/link";
import { PackageX } from "lucide-react";
import { getDb } from "@/db";
import type { Role } from "@/lib/constants";
import { canRead, canWrite, type Who } from "@/lib/rbac";
import { qty } from "@/lib/format";
import { describeOrderLine, describeQuoteLine, orderShortfall, poPrefillHref, quotationShortfall, vendorAdvice, type VendorAdvice } from "@/lib/advisor";
import { LinkButton } from "@/components/ui";
import { Callout } from "@/components/patterns";

type Row = { key: string; itemId: number; text: string; short: number };

export async function ShortfallCallout({ orderId, quotationId, role, who }: { orderId?: number; quotationId?: number; role: Role; who?: Who }) {
  if (!canRead(who ?? role, "advisor") || (!orderId && !quotationId)) return null;
  const db = await getDb();
  let rows: Row[] = [];
  try {
    if (orderId) {
      const ls = await orderShortfall(db, orderId);
      rows = ls.map((l) => ({ key: `l${l.lineId}`, itemId: l.item.id, short: l.line.short, text: describeOrderLine(l.item.name, l.alloc, l.line, l.item.uom) }));
    } else if (quotationId) {
      const ls = await quotationShortfall(db, quotationId);
      rows = ls.map((l) => ({ key: `i${l.item.id}`, itemId: l.item.id, short: l.short, text: describeQuoteLine(l.item.name, l.alloc, l.need, l.otherQuotes, l.item.uom) }));
    }
  } catch (e) {
    // advice must never break the order or quotation page
    console.error("shortfall check failed", e);
    return null;
  }
  if (!rows.length) return null;

  const canPo = canWrite(who ?? role, "purchaseOrders");
  const advice = canPo ? await vendorAdvice(db, rows.map((r) => r.itemId), { showCost: false }) : new Map<number, VendorAdvice>();
  const n = rows.length;
  const title = orderId
    ? `${n} item${n === 1 ? "" : "s"} on this order will be short`
    : `If this quote is won, ${n} item${n === 1 ? "" : "s"} will be short`;
  const adviceHref = n === 1 ? `/purchase-advisor?item=${rows[0].itemId}` : "/purchase-advisor";

  return (
    <div data-help="shortfall-callout">
      <Callout tone="warning" icon={PackageX} title={title}
        action={<LinkButton href={adviceHref} variant="secondary" size="sm">See what to buy</LinkButton>}>
        <ul className="mt-1 space-y-2">
          {rows.map((r) => {
            const top = advice.get(r.itemId)?.options[0];
            return (
              <li key={r.key} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-ink">{r.text}</span>
                {canPo && (
                  <Link data-help="shortfall-raise-po" href={poPrefillHref(top?.vendorId, [{ itemId: r.itemId, qty: r.short }], orderId)}
                    className="shrink-0 text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300">
                    {top ? `Raise PO with ${top.vendorName} for ${qty(r.short)}` : `Raise PO for ${qty(r.short)}`}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </Callout>
    </div>
  );
}
