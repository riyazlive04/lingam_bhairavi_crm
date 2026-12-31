/**
 * Help screens for Tally sync (/integrations/tally). Step targets are data-help ids on that page.
 * Maintainer: Sirah Digital.
 */
import type { HelpScreen } from "../types";

const PAGE = "/integrations/tally";

export const tallyHelpScreens: HelpScreen[] = [
  {
    route: PAGE,
    title: "Tally sync",
    intro: "Keeps your Tally books in step with the CRM, so nothing is typed twice. Runs every morning and whenever you press Sync now.",
    topics: [
      {
        id: "tally-connect",
        title: "Connect your Tally",
        summary: "Enter the Tally address, company and ledger names, then test the connection.",
        roles: ["admin", "accounts"],
        captureAs: "accounts",
        capturePath: `${PAGE}?tab=connect`,
        steps: [
          { target: "tally-guide", text: "Give this guide to your IT person. It shows how to turn on Tally's server safely.", action: { kind: "look" } },
          { target: "tally-mode", text: "In Settings, choose Live once Tally can be reached.", action: { kind: "click" }, path: `${PAGE}?tab=settings` },
          { target: "tally-url", text: "Type the Tally address your IT person gave you.", action: { kind: "type", text: "https://tally.example.com" }, path: `${PAGE}?tab=settings` },
          { target: "tally-ledgers", text: "Type each ledger name exactly as it is in Tally.", action: { kind: "look" }, path: `${PAGE}?tab=settings` },
          { target: "tally-save", text: "Save the settings.", action: { kind: "click" }, path: `${PAGE}?tab=settings` },
          { target: "tally-test", text: "Press Test connection. It should list your company.", action: { kind: "click" }, path: PAGE },
        ],
        tips: ["Demo mode uses a practice Tally, so you can try everything without touching your books."],
      },
      {
        id: "tally-sync-now",
        title: "Sync now",
        summary: "Send new documents to Tally and bring back receipts entered in Tally.",
        roles: ["admin", "accounts"],
        captureAs: "accounts",
        capturePath: PAGE,
        steps: [
          { target: "tally-connection", text: "Check that sync is on and see how the last run went.", action: { kind: "look" } },
          { target: "tally-sync-now", text: "Press Sync now. Only new or changed records are sent.", action: { kind: "click" } },
          { target: "tally-metrics", text: "See how many records went to Tally and how many receipts came back.", action: { kind: "look" } },
        ],
        tips: ["The daily sync runs at 8:00 AM on its own.", "A receipt from Tally marks the invoice paid when its number is in the bill reference or the narration."],
      },
      {
        id: "tally-fix-error",
        title: "Read the run history and fix an error",
        summary: "Find the record Tally refused, fix it in the CRM and sync again.",
        roles: ["admin", "accounts"],
        captureAs: "accounts",
        capturePath: PAGE,
        steps: [
          { target: "tally-history", text: "Each run shows what was sent, what came back and how many errors.", action: { kind: "look" } },
          { target: "tally-run", text: "Find a run marked Partial or Error.", action: { kind: "look" } },
          { target: "tally-run-errors", text: "Open the list and click the record name to fix it, for example add a missing GSTIN.", action: { kind: "click" } },
          { target: "tally-customer-checks", text: "Customer name differs from Tally lists invoices whose CRM customer is not the Tally party, and possible duplicate customers. Vendor name differs from Tally and Possible duplicate vendors do the same for suppliers and their purchase bills. Open the customer or vendor and correct its name or GSTIN to match Tally. The sync never changes it for you.", action: { kind: "look" } },
          { target: "tally-sync-now", text: "Sync again. The fixed record is sent and the rest are skipped.", action: { kind: "click" } },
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
        tips: ["Common causes: a receipt entered in only one system, an opening balance in Tally, or a sale dated before the sync start date."],
      },
      {
        id: "tally-connector-controls",
        title: "Fix the Tally PC from the CRM",
        summary: "Check, start Tally, restart or update the connector on the Tally PC without going to it.",
        roles: ["admin"],
        captureAs: "admin",
        capturePath: PAGE,
        steps: [
          { target: "tally-connector-controls", text: "Connector controls shows whether the Tally PC is online, whether Tally answers and which company is open.", action: { kind: "look" } },
          { target: "tally-cmd-check", text: "Press Check now. The PC tests Tally and reports back in a few seconds.", action: { kind: "click" } },
          { target: "tally-cmd-start_tally", text: "Tally closed? Press Start Tally to open it on the PC.", action: { kind: "click" } },
          { target: "tally-cmd-restart", text: "Restart connector closes the connector; Windows starts it again within a minute.", action: { kind: "look" } },
          { target: "tally-cmd-update", text: "Update connector puts the newest version on the PC. It also updates by itself.", action: { kind: "look" } },
        ],
        tips: [
          "Switch to read-only or 2-way sends the Sync direction from Settings to the PC. No new file is needed.",
          "The connector starts Tally by itself when Tally stops answering, at most once every 10 minutes.",
          "Every button press is kept in the audit log.",
        ],
      },
      {
        id: "tally-connector-repair",
        title: "When the Tally PC stays offline",
        summary: "Use the repair file when the connector does not come back by itself.",
        roles: ["admin", "accounts"],
        captureAs: "admin",
        capturePath: PAGE,
        steps: [
          { target: "tally-connector-offline", text: "First check that the Tally PC is on, logged in to Windows and online.", action: { kind: "look" } },
          { target: "tally-connector-repair", text: "Still offline after 5 minutes? Download the repair file.", action: { kind: "click" } },
          { target: null, text: "On the Tally PC, right-click the file and choose Run with PowerShell. It reinstalls the connector with the same key." },
        ],
        tips: [
          "The admin and the accounts team get an alert when the Tally PC has been offline for 10 minutes in office hours. It clears by itself when the PC is back.",
          "Office hours and the minutes are set on the Agents page, under Tally PC watch.",
        ],
      },
    ],
  },
];
