# User Guide: Accounts

This guide is for accounts staff (system role **accounts**). You will keep using **Tally / Vyapar** for statutory accounts and GST returns. In the CRM you raise customer invoices for delivered orders, record payments and advances, handle credit and debit notes, approve expenses and keep track of **customer and vendor outstanding**. The system also sends **payment reminder emails** for you.

> **The CRM sends its entries to Tally for you.** Raise invoices, bills, payments and returns in the CRM, and **Tally sync** posts them into Tally every morning. Do not type them into Tally again. See section 5.

## Your first day

1. Open https://lingam.sirahagents.com and log in with the email and password your admin gave you. The first time, the CRM asks you to set your own password before anything else.
2. Open **Billing & outstanding** and look at the ageing view. This is your main screen.
3. Open **Customers** and check that each regular customer has an email address, GSTIN and credit days. Reminders depend on these.
4. Open **Expenses** and look at any vouchers waiting for approval.
5. Open **Email outbox** to see the reminder emails the system has prepared or sent.

### Finding your way around
- Your work is mostly in the **Money** group of the menu: **Billing & outstanding**, **Advances**, **Reports & profit** and **Email outbox**. You will also use **Customers**, **Orders & delivery**, **Returns**, **Purchase orders**, **Purchase invoices**, **Vendors**, **Projects**, **Expenses** and **AMC**.
- The **New** button in the top bar starts a **Record payment**, a **Record advance** or a **New expense** in one click.
- On a phone, the tab bar at the bottom gives you **Home**, **Billing & outstanding**, **Expenses** and **Reports & profit**. Tap **More** for everything else.

## 1. Daily workflow

### Morning (15 minutes)
1. Read the pop-up: overdue receivables and expenses awaiting your approval.
2. On **Home**, check **Receivables** (with the overdue amount), **Payables due in 7 days** and **Profit this month**. **Needs your attention** lists orders that are delivered but not yet invoiced.
3. Clear the expenses waiting for approval.

### Raising a sales invoice
1. Open **Orders & delivery**, select the delivered order and click **Create invoice**. For a manual invoice, open **Billing & outstanding** and choose **New invoice** (pick **With GST** or **Without GST** under **Bill type**).
2. Lines and quantities come from what was delivered. Supply and erection amounts are kept separate.
3. GST is applied for you: **CGST 9 % + SGST 9 %** for Tamil Nadu customers, and **IGST 18 %** for other states. The default is 18 %, but rates can differ by item.
4. Check the customer's GSTIN, billing address and PO reference.
5. Save. You get a number like `LBE/INV/2026-27/0001`. Then print it (A4) or save it as PDF and send it.

### Bills without GST (bill of supply)
Some sales carry no GST (exempt or non-GST supplies). For these, issue a **bill of supply** instead of a tax invoice.
1. In **Billing & outstanding → Invoices**, click **New invoice**. Under **Bill type**, pick **Without GST**.
2. The GST column disappears and every line is charged at 0 %. The bill gets its own number series, like `LBE/BOS/2026-27/0001`.
3. The print says **Bill of supply** with the line "No GST is charged on this bill".
4. Payments, receivables, statements and reminders work the same as for a tax invoice.

The **Invoices** and **Payments** tabs have **With GST** and **Without GST** filters, and the Excel download has a GST column.

### GST reports
Open **Billing & outstanding → GST reports**. It opens on this financial year. Pick a period or a From and To date, and with or without GST. There are four views:
- **Sales register:** every bill in the period, with taxable value, GST and total, split into with and without GST.
- **Receivables:** what is still open on each side, with ageing.
- **Payments received:** money received against GST bills, bills without GST and advances, and by payment mode.
- **Monthly summary:** month by month, billed and received, with and without GST.

**Download Excel** gives all four as sheets in one file. Credit notes are not netted in these reports.

### Recording a customer payment
Open the invoice and click **Record payment**. Enter the amount, date, mode (bank transfer, UPI, cheque or cash) and reference number. The outstanding updates straight away, and you can print a receipt. Money received before you invoice goes under **Advances** (see section 4).

### Vendor payments
Open the bill in **Purchase invoices** and click **Record payment**, or use **Record vendor payment** on the payments tab of **Billing & outstanding**. The payables list updates.

### Approving expenses
In **Expenses**, open the submitted vouchers. Check the amount, category, project, bill or receipt number and any split, and open the **Bill photos** to compare them with the amount. Click **Approve** (this adds it to the project cost) or **Reject** with a reason.

### Outstanding reports
- **Customer outstanding:** by customer, with ageing of 0 to 30, 31 to 60, 61 to 90 and over 90 days. You can print a customer statement (ledger) or export it to Excel.
- **Vendor outstanding:** by vendor, with due dates.

## 2. What the automation agents will do and remind you about

| Agent | What it does |
|---|---|
| Receivables & Dunning | **Sends emails to customers** from the company's Office 365 mailbox. Each customer gets one combined statement of their overdue invoices: the first when an invoice is 1 day overdue, then every 7 days, up to 3 reminders. Each email lists the invoice number, date, amount, amount received and balance. It only emails customers who have an email address and reminders switched on. When the reminders run out, or an invoice is more than 60 days overdue, you get an alert to **call** the customer. |
| Payables | Vendor bills due within 7 days, and those already overdue |
| Data Hygiene | Delivered orders not fully invoiced after 2 days, expense vouchers waiting more than 3 days for approval, and customers with unpaid invoices but no email address |

To stop reminders for a customer (for example, during a dispute or a special arrangement), open the customer in **Customers** and switch **Auto reminders** off.

## 3. What you need to enter so the system works

| Entry | When | If you skip it |
|---|---|---|
| A sales invoice for each delivered order | Within 2 days of delivery | Revenue and outstanding are wrong, and reminders can't start |
| **Every customer payment**, recorded on its invoice | The day it is received | Customers get reminder emails for amounts they have already paid, which is embarrassing |
| Vendor payments | When paid | Payables alerts keep coming |
| Customer credit days and email | When the customer is created or first invoiced | Due dates and reminders are wrong |
| Expense approvals | Within 2 days | Project costs are incomplete, and engineers lose trust in the system |

The most important rule: **record payments the same day**, because reminder emails go out automatically every morning.

## 4. New screens for you

### Advances
When a customer pays before you invoice, open **Advances** (under **Money**, or **Record advance** in the **New** menu or on the order) and record it. Later, use **Apply advance** on the invoice page to set it against that invoice. You can never apply more than the invoice balance or the unused advance.

### Credit notes and debit notes
**Returns** (under **Deliver**) shows goods coming back from customers (credit notes) and goods going back to vendors (debit notes). After a credit note is posted, use **Adjust against invoice** to reduce an open invoice. Debit notes can be adjusted against open vendor bills in the same way.

### Net due
Receivables, the Customers list and each customer page show **Invoices due** and **Net due** (invoices due, less unadjusted credit notes and unused advances). For vendors, **Net due** is bills due less unadjusted debit notes.

### Reports & profit
**Reports & profit** gives the monthly profit: sales after credit notes, cost of goods, expenses, gross and net profit, plus profit by order, project, customer and item. You can export it to Excel.

### AMC billing
**AMC** (under **Service**) shows each contract's value and billing frequency. Use **Create invoice** on the contract (or on a chargeable service call) to raise the invoice.

## 5. Tally sync

Open **Tally sync** (under **Money**). Only admin and accounts can see it.

### What goes to Tally, and what does not

| Goes to Tally | Does **not** go to Tally (enter these in Tally yourself) |
|---|---|
| Customers (as Sundry Debtors) and vendors (as Sundry Creditors) | Expense vouchers |
| Sales invoices and bills of supply (no GST lines; posted to the **Sales without GST** ledger if you set one) | Stock movements: material issued to site, deliveries, stock returns |
| Posted purchase bills | Cancelling a document that was already sent. Cancel it in Tally too |
| Receipts and advances from customers | Applying an advance or a credit note to an invoice |
| Payments to vendors | |
| Credit notes (customer returns) and debit notes (returns to vendor) | |

It also works the other way: a receipt you enter in Tally comes back to the CRM and marks the invoice paid, if the invoice number is in the bill reference or narration.

Only documents dated on or after the **Sync documents dated on or after** date in **Settings** are sent.

### Every morning, on its own
While **Turn on Tally sync** is ticked (in the **Settings** tab), the sync runs every morning at 8:00 AM. You do not need to press anything. Check the **Overview** tab once a day to see that it worked.

### Before a big sync: Preview sync
1. Click **Preview sync** at the top of the page.
2. Read the card **Preview: what Sync now would do**. Nothing is sent to Tally and nothing in the CRM changes.
3. Each line has a label:
   - **New in Tally**: this record will be created in Tally.
   - **Changes in Tally**: this record is already in Tally and was edited in the CRM, so Tally will be updated.
   - **Receipt from Tally**: a receipt entered in Tally that will mark this CRM invoice paid.
4. If you see **records would need a look**, open each one (the name is a link), fix it, and click **Preview sync** again.
5. If the card says **A sync has run since this preview**, click **Preview sync** again to see what is left.

Preview works even while the sync is turned off, so you can check everything before going live.

### Sending now: Sync now
1. Click **Sync now** (shown only while the sync is turned on).
2. Before anything is sent, the CRM takes a backup. If the backup cannot be taken, **nothing is sent** and you see a message saying so. Try again later, or call Sirah Digital.
3. When it finishes, the message at the top says how many records were sent.

A record that was already sent and has not changed is skipped, so pressing **Sync now** twice never creates duplicates in Tally.

### Run history and the backup
- **Run history** lists the last 20 runs: when, whether by hand or daily, how many were sent, how many unchanged, receipts brought in and errors.
- Each run shows a line **Backup taken …** with a **Download** link. The file lists the Tally balances before the run and every record the run created or changed. Keep it if anything looks wrong, and send it to Sirah Digital.
- This backup is not a full copy of your Tally books. **Keep taking your normal Tally backup** inside Tally as you do today.

### Fixing records that failed
1. In **Run history**, open **Show … records that need a look** on the run.
2. **Error** means the record was not sent. **Note** is for information only.
3. Click the record name. It opens in the CRM.
4. Read the message under the record and fix what it says. If the message is about a ledger, check that the ledger name in **Settings** matches Tally exactly. If you do not understand the message, send a screenshot to Sirah Digital.
5. Click **Preview sync** to check, then **Sync now**, or wait for tomorrow's run. Only the fixed record is sent.

### Checking balances: Reconciliation
The **Reconciliation** card compares each customer's CRM outstanding with their Tally balance. **Matches** is fine. **Differs** usually means a receipt, credit note or opening balance is in one system only, or a sale is dated before the sync start date. Find the missing entry and add it in the right place.

### Tally on the office PC: the LBE Tally Connector
If Tally runs on a PC in the office, use **Mode: This office PC (LBE Tally Connector)** in Settings.
1. On **Overview**, press **Set up connector**. Copy the file to the Tally PC, right-click it and choose **Run with PowerShell**.
2. The **LBE Tally Connector** card shows **Online** within a few seconds.
3. **Sync now** works from any computer logged in to the CRM, as long as the Tally PC is on with Tally open. While it runs, the page shows how many steps are done and updates by itself.
4. **Automatic sync** (Settings) runs every hour by default, from 7 AM to 9 PM.
5. **Sync direction:** **Tally to CRM sync** (the default) never writes to your books. **2-way Tally sync** also sends CRM documents to Tally, without duplicates. Under **What to bring in from Tally**, untick anything you want to stop.

### What comes in from Tally
Each kind has its own tick box in **Settings → What to bring in from Tally**: customers (Sundry Debtors), vendors (Sundry Creditors), stock items, sales invoices and bills, purchase bills, receipts, payments to vendors, credit notes, debit notes and opening balances.
- **First sync:** everything from the start of your books, a few days at a time. If Tally is slow to answer, the CRM asks for fewer days and carries on by itself. A long history takes a few syncs. The line under the tick boxes shows how far it has got.
- **After that:** each sync looks at the last 45 days again, so late entries and edits come in too.
- **No duplicates:** every record is matched by its Tally ID. A bill whose number is already in the CRM in the same financial year is matched to it, not copied. A customer already in the CRM (same name or GSTIN) is matched, and only its blank details are filled in.
- **Receipts:** settle the bills named in the bill-wise details or narration. With no reference, the customer's oldest open bills are settled first, and any extra is kept as an advance you can apply in Billing.
- **Opening balances:** what each party owed at the start of your books comes in as one opening bill (or an advance) dated the day before.
- **Edits and cancellations** made later in Tally are copied for sales and purchase bills.
- **Read all of Tally again** goes through the whole history once more. Nothing is copied twice.
- Not brought in yet: journals, contra entries and stock quantities.

### Settings (once, with your IT person)
- The **Settings** tab holds the Tally address, the company name exactly as in Tally, the ledger names and what to sync. Ledger names must match Tally letter for letter.
- **Test connection** on the **Overview** tab checks that the CRM can reach Tally.
- The **How to connect** tab is for your IT person.
- While the mode is **Demo (practice Tally)**, nothing reaches your real books.

## Quick help

**How do I change my password?**
Click your name at the bottom of the menu to open **My account**, enter your current password and the new one twice, then click **Change password**. Use at least 8 characters with letters and numbers. Any other device signed in to your account is signed out.

**A customer says they already paid but still got a reminder. What happened?**
The payment was probably not recorded against that invoice. Open the invoice in **Billing & outstanding**, record the payment (or apply the advance), then apologise to the customer. No further reminders will go for that invoice.

**Can I see exactly what email went to a customer?**
Yes. Open **Email outbox**, or open the invoice to see the reminders sent for it.

**Emails show as "logged" and not "sent". Why?**
The company's Office 365 mailbox hasn't been connected yet. Until it is, emails are only recorded in the outbox. Sirah Digital will switch this on once the mailbox details arrive.

**How do I give a customer a statement of account?**
In **Billing & outstanding**, open the customer's receivables. You can print the statement or export it to Excel.

**Do I still enter invoices in Tally?**
No. Enter them once in the CRM and **Tally sync** posts them. Enter in Tally only what is in the right-hand column of the table in section 5, such as expenses.

**A sale is in the CRM but not in Tally. Why?**
Open **Tally sync** and look at the latest run in **Run history**. Either it failed (fix it as in section 5), the sync is turned off, or the invoice is dated before the sync start date.

**Can I cancel a posted purchase bill?**
No. Posted bills can't be cancelled in the CRM. If goods went back to the supplier, record a **Return to vendor** from the bill: it becomes a debit note you can adjust against the vendor's open bills. For anything else, speak to your admin.

---

Prepared by Sirah Digital · https://sirahdigital.in/
