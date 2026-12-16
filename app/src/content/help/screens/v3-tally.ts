/**
 * Help screens for Tally sync (/integrations/tally). Step targets are data-help ids on that page.
 * One-way sync since 16 Dec 2026: the CRM reads from Tally and never writes into it.
 * Maintainer: Sirah Digital.
 */
import type { HelpScreen } from "../types";

const PAGE = "/integrations/tally";

export const tallyHelpScreens: HelpScreen[] = [
  {
    route: PAGE,
    title: "Tally sync",
    intro: "Brings what you make in Tally into the CRM: customers, vendors, stock items, invoices, bills, receipts, payments, returns and stock levels. One way only: the CRM never writes into Tally. Runs every 30 minutes and whenever you press Sync now.",
    topics: [
      {
        id: "tally-connect",
        title: "Connect your Tally",
        summary: "Enter the Tally address and company, choose what to bring in, then test the connection.",
        roles: ["admin", "accounts"],
        captureAs: "accounts",
        capturePath: `${PAGE}?tab=connect`,
        steps: [
          { target: "tally-guide", text: "Give this guide to your IT person. It shows how to turn on Tally's server safely.", action: { kind: "look" } },
          { target: "tally-mode", text: "In Settings, choose Live once Tally can be reached.", action: { kind: "click" }, path: `${PAGE}?tab=settings` },
          { target: "tally-url", text: "Type the Tally address your IT person gave you.", action: { kind: "type", text: "https://tally.example.com" }, path: `${PAGE}?tab=settings` },
          { target: "tally-what", text: "Choose what to bring in from Tally. Everything is on to begin with.", action: { kind: "look" }, path: `${PAGE}?tab=settings` },
          { target: "tally-save", text: "Save the settings.", action: { kind: "click" }, path: `${PAGE}?tab=settings` },
          { target: "tally-test", text: "Press Test connection. It should list your company.", action: { kind: "click" }, path: PAGE },
        ],
        tips: ["Demo mode reads from a practice Tally with sample data, so you can try everything first.", "The CRM only reads from Tally. It never changes your books."],
      },
      {
        id: "tally-sync-now",
        title: "Sync now",
        summary: "Bring in what changed in Tally since the last run.",
        roles: ["admin", "accounts"],
        captureAs: "accounts",
        capturePath: PAGE,
        steps: [
          { target: "tally-connection", text: "Check that sync is on and see how the last run went.", action: { kind: "look" } },
          { target: "tally-sync-now", text: "Press Sync now. Only what changed in Tally since the last run is read.", action: { kind: "click" } },
          { target: "tally-metrics", text: "See how many records changed and how many receipts came in from Tally.", action: { kind: "look" } },
        ],
        tips: [
          "The CRM reads from Tally every 30 minutes from 9 AM to 8 PM, and does a full check every morning at 8 AM.",
          "Make invoices, bills, receipts and payments in Tally. They come into the CRM on the next run.",
          "A receipt from Tally marks the invoice paid when its number is in the bill reference or the narration.",
        ],
      },
      {
        id: "tally-review",
        title: "Review differences and unlinked invoices",
        summary: "Decide what to keep when Tally and the CRM disagree, and link invoices made in Tally to their orders.",
        roles: ["admin", "accounts"],
        captureAs: "accounts",
        capturePath: PAGE,
        steps: [
          { target: "tally-one-way", text: "The CRM only reads from Tally. Nothing you do here changes your Tally books.", action: { kind: "look" } },
          { target: "tally-review", text: "Differences to review lists customers, vendors and items whose details differ between Tally and the CRM.", action: { kind: "look" } },
          { target: "tally-review", text: "Invoices not linked to an order lists invoices made in Tally that still need their CRM order.", action: { kind: "look" } },
          { target: "tally-review", text: "Open a list and work through it. The count drops as you go.", action: { kind: "click" } },
        ],
        tips: ["A difference is never overwritten on its own. You choose whether the Tally or the CRM value is right.", "Check both lists once a day."],
      },
      {
        id: "tally-fix-error",
        title: "Read the run history and fix a problem",
        summary: "Find the record that could not be brought in, fix it in Tally and sync again.",
        roles: ["admin", "accounts"],
        captureAs: "accounts",
        capturePath: PAGE,
        steps: [
          { target: "tally-history", text: "Each run shows what came in from Tally, what changed and how many errors.", action: { kind: "look" } },
          { target: "tally-run", text: "Find a run marked Partial or Error.", action: { kind: "look" } },
          { target: "tally-run-errors", text: "Open the list and read the message. Fix the record in Tally, for example a missing GSTIN or unit.", action: { kind: "click" } },
          { target: "tally-sync-now", text: "Sync again. The fixed record comes in and the rest stay as they are.", action: { kind: "click" } },
        ],
        tips: ["One bad record never stops the rest of the run.", "Notes are for your attention only, they are not errors."],
      },
      {
        id: "tally-reconcile",
        title: "Check the reconciliation",
        summary: "Compare each customer's CRM outstanding with the Tally balance.",
        roles: ["admin", "accounts"],
        captureAs: "accounts",
        capturePath: PAGE,
        steps: [
          { target: "tally-metrics", text: "Balance differences shows how many customers do not match.", action: { kind: "look" } },
          { target: "tally-recon", text: "Rows marked Differs are at the top. Open the customer to see their invoices and receipts.", action: { kind: "look" } },
        ],
        tips: ["Common causes: a receipt or credit note entered in the CRM by hand, an opening balance in Tally, or a document dated before the start date."],
      },
    ],
  },
];
