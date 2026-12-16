# Tally integration

**Prepared by:** Sirah Digital · **Status:** version 6 build (one-way, Tally → CRM), verified against the built-in demo Tally only · **Date:** 16 December 2026 · **Related:** [ARCHITECTURE.md](ARCHITECTURE.md), [integrations/tally-office-pc-setup.md](integrations/tally-office-pc-setup.md), [meetings/2026-11-30-client-review.md](meetings/2026-11-30-client-review.md) (topic 8)

> **Change in version 6 (decided with the client on 16 December 2026).** The sync is now **one-way: Tally → CRM**. Invoices and all accounting entries are made in Tally; the CRM reads them and **never writes into Tally**. Versions 3 to 5 sent CRM documents into Tally; that code path is removed and the transport refuses any write request.

## 1. Why

Linga Bhairavi Enterprise keeps its books in Tally, and its accountant works there. The CRM must show the same invoices, payments, outstanding amounts and stock without anyone typing a document twice and without the CRM ever changing the books.

## 2. How it works

Tally (TallyPrime and Tally ERP 9) has a built-in HTTP server, port 9000 by default. The CRM POSTs an XML **Export** envelope with a small inline collection definition and reads Tally's reply with a tolerant parser (`app/src/lib/tally/xml.ts`, no extra packages).

- **Read-only by construction:** every request passes `assertReadOnly` in `app/src/lib/tally/sync.ts`, which refuses anything that is not an export request, in live and demo mode alike.
- Engine: `app/src/lib/tally/sync.ts` (orchestrator, receipts, balances) and `app/src/lib/tally/pull/*` (one module per area).
- Page: **Money › Tally sync** (`/integrations/tally`), for admin and accounts.

### One sync run

Each step runs only when its switch under **Settings › Bring in from Tally** is on. One bad record never stops the run.

1. **Customers and vendors** (`pull/masters.ts`): ledgers under Sundry Debtors and Sundry Creditors. New ones are added to the CRM. For an existing record, blank CRM fields are filled; a field that differs is **never overwritten**: it is listed under **Differences to review** (`tally_diffs`).
2. **Stock items** (`pull/masters.ts`): name, unit, HSN, GST rate. Same rules.
3. **Sales invoices** and **credit notes** (`pull/sales.ts`): become CRM invoices and customer returns with `source = "tally"`. An invoice is linked to its CRM order when the order number or the customer's PO number is in the Tally reference or narration; otherwise it is listed under **Invoices not linked to an order**.
4. **Purchase bills** and **debit notes** (`pull/purchases.ts`): become posted CRM bills and vendor returns (`source = "tally"`), updating item purchase rates and vendor prices as a CRM bill would.
5. **Receipts** (`sync.ts`): receipt vouchers are matched to CRM invoices by the bill-wise reference, else the narration, and recorded as payments.
6. **Vendor payments** (`pull/purchases.ts`): payment vouchers to Sundry Creditors become CRM payments against the bills they name. Payments to other ledgers (expenses) are skipped.
7. **Stock levels** (`pull/stock.ts`): Tally's closing stock per item sets the CRM stock on hand through one "adjust" stock movement per changed item.
8. **Balances**: Sundry Debtors closing balances for the reconciliation table.
9. **Run log**: a `tally_sync_runs` row with per-type counts (new, changed, cancelled, unchanged, flagged, unlinked), warnings and a summary.

Edits and cancellations made in Tally reach the CRM: an edited voucher has a higher ALTERID and its CRM copy is updated; a cancelled voucher cancels its CRM copy. Deleted vouchers are noticed by the daily full check.

### When it runs

| Run | Scope | How |
|---|---|---|
| Every 30 minutes, 9 AM to 8 PM IST | **Changes**: only masters and vouchers edited in Tally since the last run (ALTERID watermarks, `pull/state.ts`) | Windows Task Scheduler on the Tally PC calls `POST /api/integrations/tally/pull` with `Authorization: Bearer $TALLY_SYNC_SECRET` |
| Daily 8:00 AM IST | **Full**: every voucher dated on or after the start date, including deletion checks | The existing Vercel cron (`/api/cron/agents`), after the automation agents, within the 60-second limit |
| **Sync now** | Changes (full on the very first run) | Button on the page |
| **Preview** | Like a real run, writes nothing except its own run row | Button on the page |

A run lock (`tally.lock` in settings) stops runs overlapping; an overlapping run is skipped. **Read everything again** (admin) clears the watermarks so the next run is a full read.

## 3. Who owns which record

When sync is on in **Live** mode and a type is pulled, Tally owns it (`app/src/lib/tally/mode.ts`):

- The CRM refuses to create sales invoices, customer receipts, purchase bills, vendor payments, credit notes or debit notes by hand (the buttons are hidden with a short note), so nothing exists twice.
- Any record with `source = "tally"` is read-only in the CRM and shows a **From Tally** badge, even if the setting is later switched off.
- **Demo mode never locks CRM entry**, so the demo data and the CRM's own billing flows keep working.

Quotations, orders, deliveries, projects, AMC, refills and everything else stay in the CRM.

## 4. Field mapping (Tally → CRM)

### Ledgers and stock items

| Tally | CRM | Notes |
|---|---|---|
| `NAME` | Name | Matched by Tally GUID link, then name link, then GSTIN, then CRM name |
| `PARENT` | Customer (Sundry Debtors) or vendor (Sundry Creditors) | |
| `PARTYGSTIN` or latest `LEDGSTREGDETAILS.LIST` | GSTIN | |
| `ADDRESS.LIST` or `LEDMAILINGDETAILS.LIST`, `LEDSTATENAME`, `PINCODE` | Address, city, state | |
| `LEDGERPHONE` / `LEDGERMOBILE`, `EMAIL`, `LEDGERCONTACT` | Phone, email, contact person | |
| Stock item `BASEUNITS`, HSN and GST details | Unit, HSN, GST rate | New items get a `T-xxxxxxxx` code and group "From Tally" |

### Vouchers

| Tally | CRM |
|---|---|
| `GUID`, `ALTERID` | `tally_links.tally_guid`, `tally_links.alter_id` |
| `VOUCHERNUMBER` | Invoice / credit note / debit note number (purchases use the supplier's bill number from `REFERENCE`) |
| `DATE` | Document date; due date from the bill-wise credit period, else the party's payment terms |
| Party ledger entry | Customer or vendor, and the total |
| Sales / purchase ledger entries or inventory entries | Lines (item, qty, rate, amount, GST rate) and subtotal |
| GST ledger entries | Tax amount |
| `BILLALLOCATIONS.LIST` Agst Ref | Which invoice or bill a note or payment adjusts |
| `REFERENCE`, `NARRATION` | Order link (sales), PO link (purchases) |
| `ISCANCELLED` | Cancels the CRM copy |
| Stock item `CLOSINGBALANCE`, `CLOSINGVALUE` | Stock on hand (one "adjust" movement for the difference) |

## 5. How to connect

Step by step, for the office PC: [integrations/tally-office-pc-setup.md](integrations/tally-office-pc-setup.md). In short:

1. In TallyPrime: F1 Help › Settings › Connectivity, "TallyPrime acts as" Both, port 9000; restart Tally and keep the company open.
2. Give Tally a protected HTTPS address (ngrok with basic auth, or a reverse proxy with a password or secret header).
3. In the CRM: Settings tab, Live mode, the address, the protection, the company name exactly as Tally shows it, the start date, the "Bring in from Tally" switches; save; **Test connection**; **Preview**; **Sync now**.
4. Set `TALLY_SYNC_SECRET` in Vercel and create the 30-minute Windows task on the Tally PC.

## 6. Security

- The CRM only reads from Tally; write requests are refused before they leave the server.
- Tally's HTTP server has no login of its own: port 9000 must never be open to the internet. Use a proxy or tunnel with a password or secret header; block port 9000 from the office network.
- Secrets are stored sealed (AES-256-GCM, key derived from `AUTH_SECRET`); the page shows only dots and the last 2 characters; secrets never go into the audit log.
- The 30-minute endpoint needs `TALLY_SYNC_SECRET` (constant-time comparison); without it the endpoint answers 401.
- The Tally address may not point at this server or at cloud metadata addresses.
- Only admin and accounts can see the page; every save, test, preview and run is audited.

## 7. Demo mode

The demo database ships with sync on in demo mode. The simulated Tally (`app/src/lib/tally/simulator.ts` and `pull/sim-*.ts`) answers every pull with stable, sample data built from the CRM data: one Tally-only customer, vendor and stock item, one deliberate difference each, sample sales and purchase vouchers, a credit note, a debit note, a vendor payment, a payment to a non-vendor (skipped), 2 receipts and a stock difference on one item. A second run changes nothing.

Automated tests: `app/tests/tally.test.ts`, `tally-safety.test.ts`, `tally-pull-engine.test.ts`, `tally-pull-masters.test.ts`, `tally-pull-sales.test.ts`, `tally-pull-purchases.test.ts`, `tally-pull-stock.test.ts`.

## 8. To confirm on the client's real Tally before go-live

1. **Collections.** Export uses `TALLYREQUEST Export, TYPE Collection` with inline TDL and `$AlterID` filters. Confirm on their release (TallyPrime 4/5 or ERP 9).
2. **Field names.** Ledger GST and address details (`LEDGSTREGDETAILS.LIST`, `LEDMAILINGDETAILS.LIST`), stock item HSN/GST details and inventory entries vary between releases. The parsers accept both old and new forms; confirm Tally sends them.
3. **Voucher type filters.** `$$IsSales`, `$$IsPurchase`, `$$IsCreditNote`, `$$IsDebitNote`, `$$IsReceipt`, `$$IsPayment` also match renamed types; confirm.
4. **Order and PO links.** Staff should put the CRM order number (or the customer's PO number) in the sales invoice reference or narration, and the CRM vendor PO number on purchase bills.
5. **Receipts.** Put the invoice number in the bill-wise reference (Agst Ref) or the narration.
6. **Volume.** The first full read of a year may need several runs (each stops cleanly at its time limit and the next continues).
7. **Character set.** Requests are UTF-8; ERP 9 may need UTF-16 for non-English text.

## 9. What we need from LBE

- Tally edition and release, and where it runs.
- The protected address and how it is protected.
- The company name exactly as Tally shows it, and the start date.
- Confirmation that staff will add the CRM order number to sales invoices in Tally.

---

Prepared by Sirah Digital · https://sirahdigital.in/
