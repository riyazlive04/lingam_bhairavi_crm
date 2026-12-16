/**
 * Suggested vendor for an item, with the reason and the other vendors behind a native disclosure.
 * Server-safe (no hooks). Maintainer: Sirah Digital.
 */
import { ShoppingCart } from "lucide-react";
import { money, money0 } from "@/lib/format";
import { poPrefillHref } from "@/lib/advisor-core";
import type { VendorAdvice } from "@/lib/advisor";
import { LinkButton } from "@/components/ui";

/** Top vendor, its reason, and "Other vendors (n)" on expand. */
export function VendorPick({ advice, showCost, dataHelp }: { advice: VendorAdvice | undefined; showCost: boolean; dataHelp?: string }) {
  const top = advice?.options[0];
  if (!advice || !top) {
    return (
      <div data-help={dataHelp} className="text-caption text-ink-soft">
        <span className="font-medium text-ink">No purchase history.</span>{" "}
        {showCost && advice?.fallbackRate != null
          ? `Latest cost ${money(advice.fallbackRate)} (${advice.fallbackSource === "purchase" ? "last purchase" : "list price"}). Ask two vendors for a rate.`
          : "Ask two vendors for a rate."}
      </div>
    );
  }
  const others = advice.options.slice(1);
  return (
    <div data-help={dataHelp} className="relative z-[1] min-w-0 space-y-1">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium text-ink">{top.vendorName}</span>
        <span className="text-caption text-ink-faint">score {top.score}</span>
      </div>
      <p className="text-caption text-ink-soft">{top.reason}</p>
      {others.length > 0 && (
        <details className="group text-caption">
          <summary className="cursor-pointer select-none font-medium text-brand-700 hover:underline dark:text-brand-300">
            Other vendors ({others.length})
          </summary>
          <ul className="mt-1.5 space-y-1.5 border-l-2 border-line pl-3">
            {others.map((o) => (
              <li key={o.vendorId}>
                <span className="font-medium text-ink">{o.vendorName}</span>
                <span className="text-ink-faint"> · score {o.score}{showCost && o.refRate != null ? ` · ${money0(o.refRate)}` : ""}</span>
                <p className="text-ink-soft">{o.reason}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** "Raise PO with <vendor>" that opens the new PO form with the vendor and qty filled in. */
export function RaisePoButton({ advice, itemId, qty, variant = "primary", dataHelp, salesOrderId }: {
  advice: VendorAdvice | undefined; itemId: number; qty: number; variant?: "primary" | "secondary"; dataHelp?: string;
  /** links the new PO to this customer order (when the shortage is for one order) */
  salesOrderId?: number | null;
}) {
  if (!(qty > 0)) return null;
  const top = advice?.options[0];
  return (
    <span data-help={dataHelp} className="relative z-[1] inline-flex">
      <LinkButton size="sm" variant={variant} href={poPrefillHref(top?.vendorId, [{ itemId, qty }], salesOrderId)}>
        <ShoppingCart className="icon-sm" aria-hidden />
        {top ? `Raise PO with ${top.vendorName.length > 28 ? `${top.vendorName.slice(0, 26)}…` : top.vendorName}` : "Raise PO"}
      </LinkButton>
    </span>
  );
}
