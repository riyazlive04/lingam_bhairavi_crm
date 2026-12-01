/**
 * Advisor agents: stock shortfall across open sales orders. Maintainer: Sirah Digital.
 * Deterministic rules on top of lib/advisor (no AI). One alert per short item, for purchase.
 * The alert resolves itself once the item is no longer short (stock received, PO raised, order cancelled).
 */
import "server-only";
import { daysBetween, qty } from "@/lib/format";
import { shortfalls } from "@/lib/advisor";
import { defineAgent, numericParams } from "./define";
import { listPreview } from "./rules";
import type { AlertDraft } from "./types";

const meta = {
  urgentDays: { label: "Critical when a short order is due within (days)", min: 0, max: 60, unit: "days" },
};

export const stockShortfallAgent = defineAgent({
  key: "stock_shortfall",
  name: "Stock Shortfall Agent",
  description: "Adds up what every open customer order still needs, item by item, against stock on hand and vendor POs on the way. Oldest order gets the stock first. Raises one alert per item that will run short, naming the orders that go short, so purchase can order in time. No reorder levels needed.",
  ownerRole: "purchase",
  defaultParams: { urgentDays: 7 },
  paramSchema: numericParams(meta),
  paramMeta: meta,
  minutesSavedPerAlert: 15,
  async run({ db, today, params }) {
    const list = await shortfalls(db);
    const out: AlertDraft[] = [];
    for (const s of list) {
      if (s.alloc.short <= 0) continue;
      const shortLines = s.alloc.lines.filter((l) => l.short > 0);
      const due = shortLines.map((l) => l.expectedDate).filter((d): d is string => !!d).sort()[0] ?? null;
      const urgent = due != null && daysBetween(today, due) <= params.urgentDays;
      const name = s.item.name;
      const orders = [...new Set(shortLines.map((l) => `${l.orderNumber}${l.customerName ? ` (${l.customerName})` : ""}`))];
      out.push({
        dedupeKey: `ss:item:${s.item.id}`,
        severity: urgent ? "critical" : "warning",
        title: `Short · ${name}: orders need ${qty(s.alloc.demand)}, have ${qty(s.alloc.onHand)}${s.alloc.incoming > 0 ? ` + ${qty(s.alloc.incoming)} on order` : ""} (short by ${qty(s.alloc.short)} ${s.item.uom})`,
        message: `Going short: ${listPreview(orders, 4)}.${due ? ` Earliest due ${due < today ? "date has passed" : `in ${daysBetween(today, due)} days`}.` : ""}` +
          ` Open What to buy to see the suggested vendor and raise a PO.`,
        entityType: "item",
        entityId: s.item.id,
        link: `/purchase-advisor?item=${s.item.id}`,
        assignedRole: "purchase",
        dueDate: due,
      });
    }
    return { alerts: out };
  },
});
