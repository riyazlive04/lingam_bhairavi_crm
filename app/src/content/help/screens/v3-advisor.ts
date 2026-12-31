/**
 * v3 help screens for the purchase advisor (What to buy) and the item advice page.
 * Step targets are data-help ids on src/app/(app)/purchase-advisor/**. Maintainer: Sirah Digital.
 */
import type { HelpScreen } from "../types";

const ITEM_ADVICE = "{first:/purchase-advisor|/purchase-advisor/items/\\d+}";

export const advisorHelpScreens: HelpScreen[] = [
  {
    route: "/purchase-advisor",
    title: "What to buy",
    intro: "Shows which items your open orders will run short of, how many to buy and which vendor to call, based on your own purchase history. It only suggests. You raise the PO.",
    topics: [
      {
        id: "advisor-short-now",
        title: "See which items will run short",
        summary: "Find items that open customer orders need more of than you have in stock and on order.",
        roles: ["admin", "purchase", "store", "sales"],
        captureAs: "purchase",
        capturePath: "/purchase-advisor",
        steps: [
          { target: "advisor-metric-short", text: "This count shows how many items are short right now.", action: { kind: "look" } },
          { target: "advisor-tab-short", text: "Open Short now to see the list.", action: { kind: "click" } },
          { target: "advisor-short-list", text: "Each row is one item. The most urgent order comes first.", action: { kind: "look" } },
          { target: "advisor-short-orders", text: "These are the orders that go short. The oldest order gets the stock first.", action: { kind: "look" } },
          { target: "advisor-vendor", text: "Read who to buy from and why.", action: { kind: "look" } },
        ],
        tips: [
          "Stock on hand and vendor POs not yet received both count as supply.",
          "Cancelling a customer order frees its stock straight away.",
        ],
      },
      {
        id: "advisor-link-lines",
        title: "Link order lines typed as free text",
        summary: "Order lines typed without picking an item cannot be counted. Link each to an item, or mark it as a service line.",
        roles: ["admin", "purchase", "store", "sales"],
        captureAs: "purchase",
        capturePath: "/purchase-advisor#to-link",
        steps: [
          { target: "advisor-to-link", text: "These order lines are not linked to an item yet, so What to buy cannot count them.", action: { kind: "look" } },
          { target: "advisor-link-item", text: "Type the item code or name, pick it from the list and click Link.", action: { kind: "type", text: "HV-01" } },
          { target: "advisor-no-purchase", text: "For installation, testing or transport, click Service, nothing to buy.", action: { kind: "click" } },
          { target: "advisor-awaiting-acceptance", text: "New orders waiting for the order acceptance are listed here. They count once Sales sends it.", action: { kind: "look" } },
        ],
        tips: ["Lines whose description matches one item's name exactly are linked automatically when the order is saved."],
      },
      {
        id: "advisor-raise-po",
        title: "Raise a PO with the suggested vendor",
        summary: "Open a new PO with the vendor and quantity already filled in, then check and save it.",
        roles: ["admin", "purchase"],
        captureAs: "purchase",
        capturePath: "/purchase-advisor",
        steps: [
          { target: "advisor-vendor", text: "Check the suggested vendor and the reason given.", action: { kind: "look" } },
          { target: "advisor-vendor", text: "Click Other vendors to compare the rest.", action: { kind: "click" } },
          { target: "advisor-raise-po", text: "Click Raise PO to open the PO form with the vendor and quantity filled in.", action: { kind: "click" } },
          { target: null, text: "Confirm the rate with the vendor, then save the PO as usual." },
        ],
        tips: ["Nothing is bought automatically. The PO is only created when you save it."],
      },
      {
        id: "advisor-multi-po",
        title: "Order many items in one PO per vendor",
        summary: "Tick the short items, or a whole customer order, pick the vendor for each and raise one PO per vendor.",
        roles: ["admin", "purchase"],
        captureAs: "purchase",
        capturePath: "/purchase-advisor",
        steps: [
          { target: "advisor-select-order", text: "Tick a customer order to select all its short items, or tick Select all.", action: { kind: "click" } },
          { target: "advisor-select", text: "Or tick items one by one.", action: { kind: "click" } },
          { target: "advisor-buy-from", text: "Pick the vendor for each item. The suggested vendor is picked already.", action: { kind: "look" } },
          { target: "advisor-po-bar", text: "Click Raise PO with a vendor. One PO form opens with all that vendor's items.", action: { kind: "click" } },
          { target: null, text: "Check the rates and save the PO. Then do the same for the next vendor." },
        ],
        tips: [
          "Items with no vendor yet open a PO form where you choose the vendor.",
          "A PO is linked to a customer order when all its items are short for that one order.",
        ],
      },
      {
        id: "advisor-coming-up",
        title: "Check stock for quotes not yet won",
        summary: "See what you would also need if open quotes turn into orders.",
        roles: ["admin", "purchase", "store", "sales"],
        captureAs: "purchase",
        capturePath: "/purchase-advisor?tab=coming",
        steps: [
          { target: "advisor-tab-coming", text: "Open Coming up.", action: { kind: "click" } },
          { target: "advisor-coming-list", text: "Each item shows the extra quantity needed if the quotes are won.", action: { kind: "look" } },
          { target: "advisor-coming-quotes", text: "These are the quotes that need the item.", action: { kind: "look" } },
        ],
        tips: ["Quotes are not counted in Short now until they become an order."],
      },
      {
        id: "advisor-next-months",
        title: "Plan stock for the next 3 months",
        summary: "See how much of each item you usually use, and how much to consider keeping.",
        roles: ["admin", "purchase", "store"],
        captureAs: "purchase",
        capturePath: "/purchase-advisor?tab=plan",
        steps: [
          { target: "advisor-tab-plan", text: "Open Next 3 months.", action: { kind: "click" } },
          { target: "advisor-plan-list", text: "Items are listed by how much you use each month.", action: { kind: "look" } },
          { target: "advisor-plan-keep", text: "Consider keeping this much for the next 3 months.", action: { kind: "look" } },
        ],
        tips: ["Use is worked out from deliveries and issues to projects in the last 6 months. It is a guide, not a reorder level."],
      },
    ],
  },
  {
    route: "/purchase-advisor/items/[id]",
    title: "Item advice",
    intro: "Everything about buying one item: vendors compared side by side, the buying price over the year and the orders that need it.",
    topics: [
      {
        id: "advisor-item-compare",
        title: "Compare vendors for an item",
        summary: "See price, on-time delivery and lead time for every vendor of an item before you call.",
        roles: ["admin", "purchase", "store", "sales"],
        captureAs: "purchase",
        capturePath: ITEM_ADVICE,
        steps: [
          { target: "advisor-item-vendors", text: "Vendors are ranked by a score out of 100.", action: { kind: "look" } },
          { target: "advisor-item-prices", text: "Check how the buying price moved over the year.", action: { kind: "look" } },
          { target: "advisor-item-plan", text: "See how much you use and how much to consider keeping.", action: { kind: "look" } },
          { target: "advisor-item-raise-po", text: "Click Raise PO to order from the suggested vendor.", action: { kind: "click" } },
        ],
        tips: ["Price counts most in the score, then on-time delivery, then how often and how recently you bought."],
      },
    ],
  },
];
