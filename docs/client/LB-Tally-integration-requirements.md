# LB Tally integration requirements

**For:** Linga Bhairavi Enterprise (Rajagopalan, and Vinayagam or whoever manages Tally and its cloud host) · **From:** Sirah Digital · **Date:** 7 December 2026

The CRM is ready to send your sales invoices, purchase bills, receipts, payments, credit notes and debit notes to Tally, and to read receipts entered in Tally back into the CRM, so nobody types a document twice. It has been tested against a practice copy of Tally inside the CRM. To connect your real Tally we need the 9 details below, and Tally's connection must be turned on (part B).

We will not touch your live books first. The first sync goes into a **test copy** of your company, after a full backup (part D).

## A. The 9 details we need from you

| # | What we need | Where to find it |
|---|---|---|
| 1 | **Tally version**: TallyPrime (which release, for example 4.1 or 5.0) or Tally.ERP 9 (which release) | TallyPrime: Help (F1) > About. ERP 9: shown on the left of the opening screen |
| 2 | **Where Tally runs**: the cloud host company, and the name and phone number of the person who manages it | Your cloud host invoice or login page |
| 3 | **Company name exactly as Tally shows it**, and the date to start from (for example 1 April 2026) | The company name at the top of Gateway of Tally |
| 4 | **Ledger names** you use (fill in the table in part A1), and whether you keep **one GST ledger per rate** (for example Output CGST 9% and Output CGST 6%) | TallyPrime: Display More Reports > List of Accounts. ERP 9: Display > List of Accounts |
| 5 | **Voucher type names** (if renamed) and how each is **numbered**: Manual, Automatic, or Automatic (Manual Override) | TallyPrime: Alter > Voucher Type. ERP 9: Accounts Info > Voucher Types > Alter |
| 6 | **Accounts only, or stock too**: do your sales and purchase vouchers list items with quantity (item invoice), or only amounts? If items, the units you use (Nos, Mtr, Set and so on) | Open any recent sales voucher |
| 7 | **Your customer and supplier list** from Tally (Sundry Debtors and Sundry Creditors, exported to Excel), so we can match their names to the CRM before the first sync | List of Accounts > Export (Ctrl+E in TallyPrime, Alt+E in ERP 9) > Excel |
| 8 | **Connection details** after part B and C: the address the CRM should call (for example `https://tally.yourhost.in`) and how it is protected (user name and password, or a secret header) | From your cloud host or IT person |
| 9 | **A test copy of your company** restored from today's backup (for example named "LBE Test"), and confirmation that a full backup of the live company was taken | Your cloud host or IT person |

Please send the password or secret for item 8 **separately** (a phone call or a different message), not in the same email as the address.

### A1. Ledger names

The CRM posts to these ledgers. Write your exact name next to each one. If a ledger does not exist yet, write "create" and we will tell you how to set it up.

| Used for | Name the CRM uses now | Your ledger name |
|---|---|---|
| Sales (within Tamil Nadu) | Sales Account | |
| Inter-state sales (IGST), optional | Same as Sales if left blank | |
| Purchase (within Tamil Nadu) | Purchase Account | |
| Inter-state purchase (IGST), optional | Same as Purchase if left blank | |
| Sales without GST (exempt / bill of supply), optional | Same as Sales if left blank | |
| Output CGST / SGST / IGST (sales tax) | Output CGST, Output SGST, Output IGST | |
| Input CGST / SGST / IGST (purchase tax) | Input CGST, Input SGST, Input IGST | |
| Round off | Round Off | |
| Cash | Cash | |
| Bank for receipts and payments | Bank Account | |

Sundry Debtors and Sundry Creditors must have **Maintain balances bill-by-bill** set to Yes, so invoices and receipts can be matched.

## B. Turn on Tally's connection (connection string)

Tally has a built-in connection that other programs use. It is off by default. Do this on the computer or cloud server where Tally runs.

**TallyPrime**

1. Press **F1 (Help) > Settings > Connectivity > Client/Server configuration**.
2. Set **TallyPrime acts as** to **Both**.
3. Set **Enable ODBC** to **Yes** and **Port** to **9000**. Save.
4. Close and reopen TallyPrime, and open the company.

**Tally.ERP 9**

1. From Gateway of Tally press **F12 (Configure) > Advanced Configuration**.
2. Set **Tally.ERP 9 is acting as** to **Both**, **Enable ODBC Server** to **Yes** and **Port** to **9000**. Accept.
3. Close and reopen Tally, and open the company.

**Check it works:** on that same computer, open a web browser and go to `http://localhost:9000`. It should show a line like **"TallyPrime Server is Running"**. Tally must stay open with the company loaded for the sync to work (the daily sync runs at 8:00 AM).

## C. Let the CRM reach Tally, safely

Tally's connection has **no password of its own**. Anyone who can reach port 9000 can read and change your books. So:

- **Never** open port 9000 directly to the internet.
- Ask your cloud host or IT person to put a **secure gateway** (a "reverse proxy", for example nginx or Caddy) in front of Tally that:
  - answers on **https** (a padlock address such as `https://tally.yourhost.in`), and
  - lets a request through only with a **user name and password**, or with a **secret header** that we agree on.
- An IP allow list alone is not enough: the CRM runs on cloud servers whose address changes. Use the password or secret header.

The CRM stores the password sealed (encrypted). It is never shown in full on screen and never written to the logs. Only the owner and accounts can open the Tally page in the CRM.

## D. How we go live

1. **Backup first.** You take a full Tally backup, and we back up the CRM database. Nothing starts without both.
2. **Test company.** We connect the CRM to the test copy (item 9) and press **Test connection**. It must list your company.
3. **Three sample documents.** We sync one sales invoice, one receipt and one purchase bill. Your accountant checks them in Tally: ledgers, GST split, amounts and bill references.
4. **Fix and repeat** anything the accountant points out, then sync the rest from the start date.
5. **Three days of daily sync** on the test company with no errors.
6. **Switch to the live company** with your approval. We watch the first week's runs with you.

## E. What syncs, and what you still do in Tally

| Goes from the CRM to Tally | Comes back from Tally to the CRM |
|---|---|
| Customers and suppliers (as ledgers) · Sales invoices · Purchase bills · Credit notes and debit notes · Receipts and advances · Payments to suppliers · Stock items (only if you use item invoices) | Receipts entered in Tally against a CRM invoice (the invoice is marked paid) · Customer balances, to compare with the CRM |

Still done by hand in Tally for now: cancelling a document, adjusting an advance or credit note against an invoice, expenses and stock movements.

If anything here is unclear, call us and we will do it together on a screen share.

---

Sirah Digital · https://sirahdigital.in/
