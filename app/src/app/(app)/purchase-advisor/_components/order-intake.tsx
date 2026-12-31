/**
 * v10 (client meeting 31 Dec 2026) on What to buy: punched orders reach What to buy once the order acceptance is sent.
 * Shows (1) order lines typed as free text that What to buy cannot plan until they are linked to an item, and
 * (2) orders still waiting for the order acceptance. Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { and, asc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { items } from "@/db/schema";
import { fmtDate, qty } from "@/lib/format";
import { orderLinesToLink, ordersAwaitingAcceptance } from "@/lib/orders";
import { buyReady, poDiffers } from "@/lib/order-acceptance";
import { uomLabel } from "@/lib/units";
import { Input } from "@/components/ui";
import { SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { linkOrderLineItem, markLineNoPurchase } from "../../orders/po-actions";

const SHOW = 30;

export async function OrderIntake({ db, canLink, seeOrders }: { db: DB; canLink: boolean; seeOrders: boolean }) {
  const [toLink, waiting] = await Promise.all([orderLinesToLink(db, buyReady()), ordersAwaitingAcceptance(db)]);
  if (toLink.length === 0 && waiting.length === 0) return null;
  const options = canLink && toLink.length
    ? await db.select({ code: items.code, name: items.name }).from(items).where(and(eq(items.active, true))).orderBy(asc(items.code))
    : [];
  const orderRef = (id: number, n: string) => seeOrders
    ? <Link href={`/orders/${id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{n}</Link>
    : <span className="font-medium">{n}</span>;

  return (
    <div className="grid gap-4">
      {toLink.length > 0 && (
        <SectionCard id="to-link" title="Order lines to link" count={toLink.length} dataHelp="advisor-to-link"
          description="These order lines were typed as free text, so What to buy cannot count them. Link each to the item to buy, or mark it as a service line (installation, testing, transport) with nothing to buy.">
          {options.length > 0 && <datalist id="advisor-item-options">{options.map((o) => <option key={o.code} value={`${o.code} · ${o.name}`} />)}</datalist>}
          <ul className="divide-y divide-line">
            {toLink.slice(0, SHOW).map((l, i) => (
              <li key={l.lineId} className="grid gap-2 py-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                <div className="min-w-0">
                  <p className="line-clamp-2 whitespace-pre-line text-sm text-ink">{l.description}</p>
                  <p className="text-caption text-ink-soft">{orderRef(l.orderId, l.orderNumber)}{l.customerName ? ` · ${l.customerName}` : ""} · {qty(l.pending)} {uomLabel(l.uom)} to deliver</p>
                </div>
                {canLink && (
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={linkOrderLineItem} className="flex items-center gap-2">
                      <input type="hidden" name="lineId" value={l.lineId} />
                      <Input name="item" list="advisor-item-options" required placeholder="Type item code or name" className="h-8 w-64"
                        aria-label={`Item for line ${i + 1}`} data-help={i === 0 ? "advisor-link-item" : undefined} />
                      <SubmitButton size="sm" pendingText="Linking…">Link</SubmitButton>
                    </form>
                    <form action={markLineNoPurchase}>
                      <input type="hidden" name="lineId" value={l.lineId} />
                      <SubmitButton size="sm" variant="secondary" pendingText="Saving…" data-help={i === 0 ? "advisor-no-purchase" : undefined}>Service, nothing to buy</SubmitButton>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {toLink.length > SHOW && <p className="pt-2 text-caption text-ink-soft">Showing the oldest {SHOW} of {toLink.length}. Link these and the rest will appear.</p>}
        </SectionCard>
      )}
      {waiting.length > 0 && (
        <SectionCard id="awaiting-acceptance" title="Waiting for the order acceptance" count={waiting.length} dataHelp="advisor-awaiting-acceptance"
          description="New orders count in What to buy only after Sales checks the customer's PO and sends the order acceptance.">
          <ul className="space-y-1 text-sm">
            {waiting.map((w) => (
              <li key={w.id} className="flex flex-wrap justify-between gap-2">
                <span>{orderRef(w.id, w.number)}{w.customerName ? <span className="text-ink-soft"> · {w.customerName}</span> : null}<span className="text-ink-soft"> · {fmtDate(w.orderDate)}</span></span>
                <span className="text-caption text-ink-soft">
                  {!w.poCheckedAt ? "PO not checked yet" : w.poValue != null && poDiffers(Number(w.poValue), Number(w.total)) && !w.poApprovedAt ? "Waiting for the owner to approve the PO difference" : "Ready to send the order acceptance"}
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}
