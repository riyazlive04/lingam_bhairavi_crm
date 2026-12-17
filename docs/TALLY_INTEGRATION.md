# Tally integration

**Prepared by:** Sirah Digital · **Status:** version 3 build, verified against the built-in demo Tally only · **Date:** 1 December 2026 · **Related:** [ARCHITECTURE.md](ARCHITECTURE.md), [meetings/2026-11-30-client-review.md](meetings/2026-11-30-client-review.md) (topic 8)

## 1. Why

Linga Bhairavi Enterprise keeps its books in Tally on a cloud host. CSV export and import did not work for them: staff forgot to run it, the two systems drifted apart and the alerts in the CRM became wrong. This integration talks to Tally directly, every morning and whenever someone presses **Sync now**, so nobody types a document twice.

## 2. How it works

Tally (TallyPrime and Tally ERP 9) has a built-in HTTP server, port 9000 by default. Programs POST an XML "envelope" to it:

- **Import Data** with a `TALLYMESSAGE` creates or alters masters (ledgers, stock items) and vouchers.
- **Export** with a small inline collection definition reads vouchers, ledger balances and the company list.

The CRM builds this XML itself (`app/src/lib/tally/xml.ts`, no extra packages) and reads Tally's replies with a small tolerant parser. The sync engine is `app/src/lib/tally/sync.ts`. The page is **Money > Tally sync** (`/integrations/tally`), open to admin and accounts.

### One sync run

1. **Masters first:** customers (as Sundry Debtors ledgers), vendors (as Sundry Creditors ledgers) and, if turned on, stock items.
2. **Vouchers:** sales invoices, posted purchase bills, posted credit notes, posted debit notes, receipts (including advances) and payments to vendors, dated on or after the start date in the settings.
3. **Skip unchanged:** each record's XML is hashed and stored in `tally_links`. If nothing changed since the last push, the record is skipped. If it changed, it is sent again as an alteration of the same voucher or ledger.
4. **Import from Tally (v6, `lib/tally/import.ts`):** masters and every voucher from the books-from date come into the CRM (section 6, "Tally to CRM import"). Receipts entered in Tally are read back with them. When the CRM invoice number is in the bill-wise reference or the narration, the CRM records a payment and updates the invoice's paid amount and status (business rule 6). Each Tally receipt is remembered by its GUID, so pulling twice never pays an invoice twice.
5. **Balances:** the closing balance of every Sundry Debtors ledger is read for the reconciliation table.
6. **Run log:** a `tally_sync_runs` row with counts, every failed record and its reason, and a one-line summary. One bad record never stops the run.

Daily sync runs at 8:00 AM IST, right after the automation agents, inside the same scheduled job. It only runs when sync is turned on, and a Tally failure never affects the agents.

## 3. What syncs, and which way

| Record | Direction | When | Tally object |
|---|---|---|---|
| Customer | CRM to Tally | Active customers and any customer on a synced document | Ledger under Sundry Debtors, bill-wise on |
| Vendor | CRM to Tally | Active vendors and any vendor on a synced document | Ledger under Sundry Creditors, bill-wise on |
| Item | CRM to Tally | Only when "Stock items" is ticked (off by default) | Stock item with unit, HSN and GST rate |
| Sales invoice | CRM to Tally | Issued, part paid or paid | Sales voucher |
| Purchase invoice | CRM to Tally | Posted | Purchase voucher |
| Customer return | CRM to Tally | Posted | Credit Note voucher |
| Vendor return | CRM to Tally | Posted | Debit Note voucher |
| Payment received, advance | CRM to Tally | Recorded | Receipt voucher |
| Payment to vendor | CRM to Tally | Recorded | Payment voucher |
| Receipt entered in Tally | Tally to CRM | Matched to an open CRM invoice | CRM payment (direction in) |
| Debtor balances | Tally to CRM | Every run | Shown in the reconciliation table only |

Not synced in this version: cancelled documents (cancel them in Tally by hand), applying an advance or a credit note to an invoice (do the bill-wise adjustment in Tally), expenses, stock movements, and payments to vendors entered in Tally.

## 4. Field mapping

### Customer and vendor ledgers

| CRM field | Tally field | Notes |
|---|---|---|
| Name | `NAME` | A vendor whose name is also a customer gets " (Supplier)" added, because Tally ledger names must be unique |
| (fixed) | `PARENT` | Sundry Debtors or Sundry Creditors |
| (fixed) | `ISBILLWISEON` | Yes |
| Address, city | `ADDRESS.LIST` | Up to 5 lines |
| State | `LEDSTATENAME` | The state in the GSTIN wins; blank means Tamil Nadu |
| GSTIN | `PARTYGSTIN`, `GSTREGISTRATIONTYPE` | Regular with a GSTIN, Unregistered without |
| Contact person, phone, email | `LEDGERCONTACT`, `LEDGERPHONE`, `EMAIL` | |
| Payment terms days | `BILLCREDITPERIOD` | For example "30 Days" |

TallyPrime 3 and later keep GST and address details in dated lists (`LEDGSTREGDETAILS.LIST`, `LEDMAILINGDETAILS.LIST`). Both forms are sent; older releases ignore the newer tags.

### Vouchers

| CRM field | Tally field | Notes |
|---|---|---|
| Document number | `VOUCHERNUMBER` | Purchases use the supplier's bill number |
| Date | `DATE`, `EFFECTIVEDATE` | YYYYMMDD |
| Customer or vendor | `PARTYLEDGERNAME`, party ledger entry | |
| Total | Party ledger entry `AMOUNT` | Debit is negative with `ISDEEMEDPOSITIVE` Yes; credit is positive with No |
| Subtotal (taxable value) | Sales or purchase ledger entry | Or one inventory entry per item in item invoice mode |
| Tax amount | CGST and SGST (half each) or IGST ledger entries | IGST when the place of supply is not Tamil Nadu |
| Total minus subtotal minus tax | Round off ledger entry | Only when not zero |
| Invoice number | `BILLALLOCATIONS.LIST` on the party | New Ref for invoices and bills; Agst Ref for receipts, payments and notes linked to an invoice; Advance for advances |
| Lines | `NARRATION` (accounting invoice) or `ALLINVENTORYENTRIES.LIST` (item invoice) | |
| GSTIN, place of supply | `PARTYGSTIN`, `PLACEOFSUPPLY`, `STATENAME` | |
| Payment mode | Cash ledger for cash, bank ledger for bank, UPI and cheque | |
| CRM record id | `REMOTEID` (for example `LBE-CRM-sales_invoice-12`) | So a re-push alters the same voucher |

Every voucher is checked to add up to exactly zero before it is sent.

| Voucher | Party | Other side |
|---|---|---|
| Sales | Debit total | Credit sales, output GST, round off |
| Purchase | Credit total | Debit purchase, input GST, round off |
| Credit Note | Credit total | Debit sales, output GST |
| Debit Note | Debit total | Credit purchase, input GST |
| Receipt | Credit amount | Debit cash or bank |
| Payment | Debit amount | Credit cash or bank |

### Receipts pulled from Tally

| Tally field | CRM field |
|---|---|
| `GUID` | `tally_links.tally_guid` (entity "payment") |
| `VOUCHERNUMBER` | Payment reference "Tally 123" and `tally_links.tally_voucher_no` |
| `DATE` | Payment date |
| Party entry amount, or bill-wise line amount | Payment amount, never more than the invoice outstanding |
| `BILLALLOCATIONS.LIST` name, else `NARRATION` / `REFERENCE` | Which CRM invoice is paid |
| `NARRATION` | Payment notes |

The party in Tally must be the invoice's customer. Receipts that cannot be matched are listed in the run as notes, for the accounts team to record by hand.

## 5. Ledger setup in Tally

Before the first live sync, these ledgers must exist in Tally with the names typed in **Settings > Ledger names**:

- Sales and Purchase ledgers (with GST applicability set, if Tally is to compute GST returns from them)
- Optional inter-state Sales and Purchase ledgers (for example "Igst Sales @18%"). Documents whose place of supply is outside Tamil Nadu post there; left blank, they use the main Sales or Purchase ledger. Credit and debit notes follow the original document's side
- Optional **Sales without GST** ledger (for example "Sales Exempt"). Bills of supply (LBE/BOS series, no GST) post there with no tax lines; left blank, they use the Sales ledger. Credit notes against a bill of supply follow it.
- Output CGST, Output SGST, Output IGST (Duties and Taxes, type of duty GST, tax type Central, State, Integrated)
- Input CGST, Input SGST, Input IGST
- Round off (Indirect Expenses or Indirect Incomes)
- Cash and the bank account used for receipts and payments

Sundry Debtors and Sundry Creditors must have "Maintain balances bill-by-bill" on. Voucher type names can be changed in Settings if the client renamed them. For item invoices, every unit of measure (Nos, Mtr, Set and so on) must exist in Tally.

## 6. How to connect

### Direction: Tally to CRM sync by default, or 2-way Tally sync

- **Default: read-only.** The **Sync direction** radio buttons offer **Tally to CRM sync** (the default, config `direction: "pull"`) and **2-way Tally sync** (`"both"`). The sync then refuses every Import Data request, whatever else is ticked (`isImportRequest` in `sync.ts`).
- **The connector follows the setting.** A connector downloaded while the CRM is read-only also refuses write requests on the PC itself, so even a compromised CRM cannot change the books.
- **Bring-in checkboxes.** "What to bring in from Tally" holds one checkbox per kind of data, so owner or accounts can stop any of them at the next sync.
- **Avoiding duplicates is done in the CRM**, because Tally cannot be controlled.
  - Every CRM voucher goes to Tally with a fixed REMOTEID (`LBE-CRM-<type>-<id>`), and every record has a `tally_links` row.
  - Records that came from Tally are never pushed back, and the CRM's own vouchers are never imported as new.
  - Invoices are also matched by number.
- **Tally to CRM import (built 16 Dec 2026).** Read-only, Export requests only. Each kind is switched by `cfg.pull` (customers, vendors, items, sales, purchases, receipts, payments, creditNotes, debitNotes, openingBalances; all on by default; the old `pullReceipts` maps to `pull.receipts`).
  - Masters: Group, Ledger, StockItem and VoucherType collections. Sundry Debtors (and sub-groups) become customers, Sundry Creditors vendors. Matching: Tally link name, then GSTIN, then name. A match only fills blank CRM fields. New items get code `TL-...` and a system guessed from the name; purchase lines without a stock item use `TALLY-MISC`.
  - Opening balances (ledger OPENINGBALANCE at books-from): debtors owing become bill `TALLY-OB-C<id>` (bill of supply, dated the day before books-from); debtor credits become advances; creditors become purchase bill `OPENING BALANCE`.
  - Vouchers: `vouchersExportRequest` per window of a few days, from BOOKSFROM. Through the connector each answer must arrive within `RELAY_WAIT_MS` (25 s, because Vercel stops a function at 60 s) and stay under about 2 MB of XML (Vercel refuses requests over 4.5 MB, and Windows PowerShell 5.1's `ConvertTo-Json` roughly doubles XML by escaping `<` and `>`). On 16 Dec 2026 the client's half month broke both limits ("The Tally PC did not answer in time"). So the window (settings `tally.importWindow`) starts at 7 days, halves on a `TallyConnectionError` (the run then stops and the next one starts straight away from the same day), doubles while answers stay under 400 KB (up to 15 days), and gives a plain error if even one day fails. Cursor in settings `tally.import` (`vouchersThrough`, `completedAt`, `nextFrom`): a run that stops part-way carries on from `nextFrom`. After the first full pass, each pass re-reads the last 45 days. Custom voucher types are mapped to their base type through the VoucherType parents. Journals, contra and orders are counted as "other" and not imported.
  - Mapping: party ledger amount = total; Duties & Taxes ledgers = tax; inventory entries become lines (plus an "other charges" line for any difference), else one line per ledger. Tax 0 gives a bill of supply. Purchases use REFERENCE (supplier bill no) as the bill number.
  - No duplicates: links hash `pulled:<alterid>` (bills and notes), `pulled:master`, `pulled:opening`, `pulled:out` (payments), `pulled` (receipts applied to bills), `pulled:advance`. A known GUID is skipped; an ALTERID change re-copies a sales or purchase bill (or cancels it). REMOTEID `LBE-CRM-*` is skipped. A number already in the CRM in the same financial year is matched (linked), else a number from another year gets ` (2025-26)` added. `pushOne` never sends a record whose link starts with `pulled`.
  - Receipts go through `applyReceipts(ctx, receipts, { onAccount: true })`: bill reference, then narration, then the party's oldest open bills; the rest becomes an advance.
  - Preview counts what would come in (`counts.imported`, plan action `import`) and writes nothing, not even the cursor. "Read all of Tally again" clears the cursor.
- **Client decisions:** on 16 Dec 2026 the client first chose Tally → CRM only, then asked for both modes, chosen by radio button. Planned import: customers and vendors, stock items, sales and purchase vouchers, receipts and payments, credit and debit notes, journals, orders, stock by godown, opening balances and bill-wise outstanding. It covers all history and matches CRM records by number.

### Tally on an office PC (recommended): the LBE Tally Connector

The connector is a small PowerShell program (`app/public/tally-connector.ps1`) installed on the PC that runs Tally. It only makes outgoing HTTPS calls to the CRM and only talks to Tally on `127.0.0.1:9000`, so nothing is opened on the router and Tally gets no public address.

- **Protocol:** `GET /api/tally-agent/poll` returns the next XML message for Tally, or tells the connector when to check in again. `POST /api/tally-agent/reply` returns Tally's answer, and carries the next message while a sync is running. The sync engine runs unchanged on the server through `relayTransport` (`app/src/lib/tally/agent.ts`). Messages wait in `tally_agent_jobs`, and are deleted after a day.
- **Key:** one random key per connector. It is shown once, inside the downloaded file, and stored only as a SHA-256 hash. "Download a new connector file" replaces it; "Remove connector" revokes it.
- **When it syncs:**
  - Sync now and Preview sync from any logged-in computer start at the connector's next check-in, every 10 seconds from 7 AM to 9 PM and every 10 minutes at night.
  - Automatic sync runs every 15, 30, 60 (default) or 120 minutes during office hours, or daily only.
  - The 8:00 AM cron hands the daily sync to the PC.
  - A big first sync continues run after run while it is still sending records. Only one run happens at a time.
- **Progress:** while a sync runs, the Tally page refreshes itself and shows how many steps Tally has answered.
- **Install:** on Overview press Set up connector. On the Tally PC, right-click the file and choose Run with PowerShell. It copies itself to `%LOCALAPPDATA%\LBE-Tally-Connector` and registers a task with two triggers: at logon, and a keep-alive every 5 minutes that restarts it if anything stopped it (a running copy is left alone). Its log is `connector.log` in the same folder. To remove it, run the file with `-Uninstall`.
- **Connector 1.1 (16 Dec 2026):** version 1.0 was started with `powershell.exe -WindowStyle Hidden`, but Windows 11 opens PowerShell in Windows Terminal, which ignores that, so the connector showed as an empty window. On the client's PC it was closed twice and the connector stopped silently ("The Tally PC is offline", then "did not answer in time"). 1.1 starts through `conhost.exe --headless` (no window), adds the keep-alive trigger, writes the reply JSON by hand (PowerShell 5.1 `ConvertTo-Json` escapes `<` and `>` as `<` / `>`, roughly doubling Tally's XML against Vercel's 4.5 MB request limit), and logs replies the CRM refused and Tally answers that took 10 s or more, or were 1 MB or more.
- **Connector 1.2 (17 Dec 2026), never offline from our side:**
  - *Status report:* 1.2 checks in with `POST /api/tally-agent/poll` and a JSON body `{ status, acks }`: version, whether Tally answers and is running, the port, the open company (a small Export request, never an Import), the mode on the PC, the last problem, Windows user, PC name and uptime. It keeps checking in when Tally is closed. Older connectors keep using `GET` with no body, and the CRM accepts both. The report is stored with `lastSeenAt` in settings `tally.agent` (`status`, `statusAt`).
  - *Self healing:* every command in the loop is caught, so an error never ends it. A single-copy lock stops two copies running. When Tally stops answering and `tally.exe` is not running, it starts Tally (path from the CRM, else the Windows list of installed programs, else `C:\Program Files\TallyPrime\tally.exe`), at most once every 10 minutes. The keep-alive trigger is now every minute (1.2 also moves an older 5 minute trigger to 1 minute, best effort).
  - *Settings from the CRM:* every poll answer carries `readOnly` (Sync direction in Settings), `latestVersion` and `tallyExe`. The connector follows `readOnly` straight away, so changing the direction needs no new file; Import requests are refused while read-only, as before.
  - *Remote commands:* the admin's Connector controls (Check now, Start Tally, Restart connector, Update connector, Switch to read-only / 2-way) are queued in settings `tally.agent.commands`, handed out with the next idle poll answer (`commands`), and answered in the next check-in (`acks`). Each press is in the audit log. A command not answered within 15 minutes shows as failed. Connectors before 1.2 get no commands; the page asks for the repair file once.
  - *Auto update:* when `latestVersion` is newer (at most one try an hour), or on Update connector, it downloads `GET /api/tally-agent/script` with its key; the CRM fills in that key, the sync direction and its port. The connector checks the file (version line, its own key, a clean PowerShell parse), keeps its own CRM address, keeps the old file as `.old`, replaces itself and restarts. Answers to commands are kept on disk across the restart.
  - *Offline alert:* agent `tally_connector` (Tally PC watch) raises one alert for admin and one for accounts when the connector has not checked in for 10 minutes during 9:00 to 19:00 IST (both set on Agents), and resolves them when it is back (straight away at its next check-in). The ops cron calls `/api/cron/tally-watch` every 5 minutes.
  - *Repair file:* the offline banner offers Download repair file: the same connector file with the key already in use (kept sealed with `AUTH_SECRET` from 1.2 on), so running it reinstalls the task without changing the key. A key made before 1.2 was never kept, so that first repair file has a new key.

### Live mode (a Tally address the CRM calls)

The same steps are on the page under **How to connect**, written for the client's IT person.

1. In TallyPrime: F1 Help > Settings > Connectivity, set "TallyPrime acts as" to Both (or Server) and the port to 9000. In ERP 9: F12 Configure > Advanced Configuration. Restart Tally and keep the company open.
2. Make port 9000 reachable from the CRM, safely (section 7).
3. In the CRM: Settings tab, choose Live, enter the address and the company name exactly as Tally shows it, set the start date, and save.
4. Press **Test connection** on the Overview tab. It lists the open companies.
5. Press **Sync now** and read the run history.

## 7. Security

- Tally's HTTP server has no login of its own. Port 9000 must never be open to the whole internet.
- Recommended: a reverse proxy (nginx or Caddy) in front of Tally with HTTPS and either a user name and password or a shared secret header. Both are supported in Settings.
- A firewall rule that only allows the CRM server's outgoing addresses is **not enough on Vercel**: its outgoing addresses change. It works only if the CRM moves to a server with a fixed address (VPS), and even then use it together with the proxy password.
- Secrets are stored sealed (AES-256-GCM, key derived from `AUTH_SECRET`). The page only shows dots and the last 2 characters. If `AUTH_SECRET` changes, the page asks for the secret again. Secrets are never written to the audit log.
- The address may not point at this server itself or at cloud metadata addresses.
- Only admin and accounts can see the page; every save, test and sync is in the audit log.
- Demo mode uses a simulated Tally inside the CRM. The sync calls it directly in memory. It is also reachable at `/api/integrations/tally-sim`, but only for a signed-in session, only while the settings are in demo mode, and only with a server-side token derived from `AUTH_SECRET` that is never sent to browsers.

## 8. Demo mode

The demo database ships with sync turned on in demo mode, typical ledger names and three past runs (one with a "Missing GSTIN" error on a purchase bill and an unmatched receipt note). The simulated Tally:

- checks every master and voucher the way Tally would (names present, valid dates and GSTINs, `ISDEEMEDPOSITIVE` matching the sign, bill-wise lines adding up, every voucher balancing to zero) and answers in Tally's reply format, with `LINEERROR` for anything wrong
- returns 2 sample receipts for the oldest open invoices (one matched by bill reference, one by narration), with fixed GUIDs, so syncing again changes nothing
- returns debtor balances equal to the CRM figures except one customer (₹1,180 apart) and one Tally-only ledger, so the reconciliation table shows a difference

Verified in automated tests (`app/tests/tally.test.ts`, 42 tests): escaping, dates, amounts, GST split, sign conventions, zero balance on 600 random vouchers in both invoice modes, reply parsing, receipt matching, settings validation, and a full run against the simulator on a seeded database (107 records sent, 2 receipts applied, a second run sends nothing and applies nothing).

## 9. Limitations and what must be confirmed on their real Tally

Everything above is tested against the simulator only. These points follow Tally's documented XML format but must be checked on the client's Tally, edition and release before go-live:

1. **Envelope format.** Import uses the classic `Import Data` envelope; export uses `TALLYREQUEST Export, TYPE Collection` with an inline TDL collection. Both work on TallyPrime and recent ERP 9 releases; older ERP 9 releases may need a change.
2. **Re-push behaviour.** First push uses `ACTION="Create"`; changes use `ACTION="Alter"` with `REMOTEID` and `TAGNAME="Voucher Number"`. If Tally says a ledger or voucher already exists, the engine retries as Alter. Confirm Tally alters rather than duplicates.
3. **GST ledgers.** One ledger per tax type is assumed. If they keep a ledger per rate (Output CGST 9%, 6%, 2.5%), the builder must split tax by rate.
4. **GST on vouchers.** We send party GSTIN and place of supply, not the per-item GST details Tally uses for GSTR-1 in item invoices. Check GSTR-1 in Tally after a test sync.
5. **Bill-wise details.** New Ref on invoices, Agst Ref on receipts, payments and notes, Advance on advances. Confirm this matches how their accounts team adjusts bills.
6. **Voucher numbering.** If their voucher types number automatically, Tally may ignore the CRM number. Set them to Manual or "Automatic (Manual Override)".
7. **Existing ledgers.** If their customer ledgers have different names from the CRM, the first sync creates new ledgers. A name mapping screen is not built yet; for now the names should be aligned first.
8. **Character set.** Requests are UTF-8. ERP 9 may need UTF-16 for non-English text.
9. **Receipt filter.** `$$IsReceipt:$VoucherTypeName` picks all receipt-type vouchers, including renamed ones. Confirm on their release.
10. **Cancelled or edited documents.** A cancelled CRM invoice is not cancelled in Tally automatically. An edited document is altered on the next sync.
11. **Timing.** Records are sent one at a time so each error is tied to its record. A run stops pushing after about 30 seconds (daily) or 45 seconds (by hand) and continues next time. The first sync of a full year may need a few runs.
12. **Auto-push on issue** (sending a document the moment it is issued) is out of scope for now; documents go at the next daily sync or Sync now.

## 10. What we need from LBE

Sent to LBE as a PDF built from [client/LB-Tally-integration-requirements.md](client/LB-Tally-integration-requirements.md): from `app/`, run `node scripts/doc-pdf.mjs ../docs/client/LB-Tally-integration-requirements.md`. PDFs are git-ignored; the `.md` is the source.

- Tally edition and release (TallyPrime 4, 5, or ERP 9), and the cloud host.
- The address and port we can reach, and how it will be protected (proxy with password, secret header, or IP allow list).
- The company name exactly as Tally shows it, and the financial year to start from.
- Ledger names for sales and purchase (local and, if kept separately, inter-state IGST), CGST, SGST, IGST (output and input), round off, cash and bank, and whether they use one ledger per GST rate.
- Whether they keep stock in Tally (item invoices) or only accounts.
- Voucher type names and numbering method.
- A copy of their Tally company (or a test company) to run the first sync against before touching the live books.

---

Prepared by Sirah Digital · https://sirahdigital.in/
