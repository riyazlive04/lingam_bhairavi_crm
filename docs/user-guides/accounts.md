# User Guide: Accounts

This guide is for accounts staff (system role **accounts**). You will keep using **Tally / Vyapar** for statutory accounts and GST returns. In the CRM you raise customer invoices for delivered orders, record payments and advances, handle credit and debit notes, approve expenses and keep track of **customer and vendor outstanding**. The system also sends **payment reminder emails** for you.

> **Invoices are made in Tally.** Once **Tally sync** is live, make invoices, bills, receipts, payments and returns in Tally as you do today. The CRM brings them in every 30 minutes and shows them read-only; it never writes into Tally. The steps below for raising them in the CRM apply only while Tally sync is off or in demo mode. See section 5.

## Your first day

1. Open https://lingam.sirahagents.com and log in with the email and password your admin gave you.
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
1. Open **Orders & delivery**, select the delivered order and click **Create invoice**. For a manual invoice, open **Billing & outstanding** and choose **New tax invoice**.
2. Lines and quantities come from what was delivered. Supply and erection amounts are kept separate.
3. GST is applied for you: **CGST 9 % + SGST 9 %** for Tamil Nadu customers, and **IGST 18 %** for other states. The default is 18 %, but rates can differ by item.
4. Check the customer's GSTIN, billing address and PO reference.
5. Save. You get a number like `LBE/INV/2026-27/0001`. Then print it (A4) or save it as PDF and send it.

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

> **One-way sync: the CRM reads from Tally and never writes into it.** Make invoices, bills, receipts, payments, credit notes and debit notes in Tally. The CRM brings them in and shows them read-only.

### What comes in from Tally

| Comes in from Tally | What the CRM does with it |
|---|---|
| Customers (Sundry Debtors) and vendors (Sundry Creditors) | Adds new ones. If a name, GSTIN, address or phone differs from the CRM, nothing is overwritten: it is listed under **Differences to review** |
| Stock items (name, HSN, unit, GST rate) | Adds new ones. Differences are listed for review the same way |
| Sales invoices and credit notes | Brings them in. An invoice edited or cancelled in Tally is updated or cancelled in the CRM too |
| Receipts from customers | Marks the CRM invoice paid when the invoice number is in the bill-wise reference (Agst Ref) or the narration |
| Purchase bills, debit notes and payments to vendors | Brings them in, so vendor outstanding matches Tally |
| Stock levels (closing stock of each item) | Sets the CRM stock on hand |

You can switch each kind on or off under **Settings**, **Bring in from Tally**. Only documents dated on or after **Read documents dated on or after** are brought in.

### When it runs
While **Turn on Tally sync** is ticked (in the **Settings** tab):
- every 30 minutes from 9 AM to 8 PM, it reads what changed in Tally since the last run;
- every morning at 8 AM, it does a **full check** of every document from the start date, which also notices vouchers deleted in Tally;
- and whenever you press **Sync now**.

You do not need to press anything. Check the **Overview** tab once a day.

### Preview sync
1. Click **Preview sync** at the top of the page.
2. Read the card **Preview: what Sync now would bring in**. Nothing in the CRM changes, and nothing is ever written into Tally.
3. Each line has a label:
   - **Would add**: a record in Tally that is not in the CRM yet.
   - **Would change**: a record edited in Tally; the CRM copy will be updated.
   - **Would cancel**: a record cancelled or deleted in Tally; the CRM copy will be cancelled.
   - **Would list for review**: a customer, vendor or item whose details differ. You will choose which to keep.
   - **Receipt from Tally**: a receipt entered in Tally that will mark this CRM invoice paid.
4. If the card says **A sync has run since this preview**, click **Preview sync** again.

Preview works even while the sync is turned off, so you can check everything before going live.

### Sync now
1. Click **Sync now** (shown only while the sync is turned on).
2. When it finishes, the message at the top says what came in.

Pulling the same data twice changes nothing, so pressing **Sync now** twice never creates duplicates in the CRM.

### Differences to review and invoices not linked to an order
- **Differences to review** lists customers, vendors and items whose details differ between Tally and the CRM. For each one, choose whether the Tally value or the CRM value is right. Nothing is overwritten until you choose.
- **Invoices not linked to an order** lists invoices made in Tally that the CRM could not match to an order. Link each one to its CRM order so deliveries and order profit stay right. Typing the CRM order number in the invoice's order or reference field in Tally helps the CRM match it on its own.

Check both once a day. The numbers are on the **Overview** tab.

### Run history
**Run history** lists the last 20 runs: when, how it ran (every 30 minutes, daily full check or by hand), how many records were added, changed or cancelled, receipts brought in and errors.

### Fixing records that failed
1. In **Run history**, open **Show … records that need a look** on the run.
2. **Error** means the record was not brought in. **Note** is for information only.
3. Read the message and fix the record **in Tally** (for example a missing GSTIN, unit or ledger). If you do not understand the message, send a screenshot to Sirah Digital.
4. Click **Sync now**, or wait for the next 30-minute run. The fixed record comes in.

### Read everything again (admin only)
**Read everything again** on the **Overview** tab makes the next sync read every document from the start date again, as on the first day. Nothing is deleted. Use it only if Sirah Digital asks you to.

### Checking balances: Reconciliation
The **Reconciliation** card compares each customer's CRM outstanding with their Tally balance. **Matches** is fine. **Differs** usually means a receipt or credit note was entered in the CRM by hand, there is an opening balance in Tally, or a document is dated before the start date.

### Settings (once, with your IT person)
- The **Settings** tab holds the Tally address, the company name exactly as in Tally, the start date and what to bring in. Ledger names are no longer needed, because the CRM does not send anything to Tally.
- **Test connection** on the **Overview** tab checks that the CRM can reach Tally.
- The **How to connect** tab is for your IT person.
- While the mode is **Demo (practice Tally)**, the CRM reads sample data from a practice Tally and your real books are not involved.

## Quick help

**A customer says they already paid but still got a reminder. What happened?**
The payment was probably not recorded against that invoice. Open the invoice in **Billing & outstanding**, record the payment (or apply the advance), then apologise to the customer. No further reminders will go for that invoice.

**Can I see exactly what email went to a customer?**
Yes. Open **Email outbox**, or open the invoice to see the reminders sent for it.

**Emails show as "logged" and not "sent". Why?**
The company's Office 365 mailbox hasn't been connected yet. Until it is, emails are only recorded in the outbox. Sirah Digital will switch this on once the mailbox details arrive.

**How do I give a customer a statement of account?**
In **Billing & outstanding**, open the customer's receivables. You can print the statement or export it to Excel.

**Do I still enter invoices in Tally?**
Yes. Invoices, bills, receipts, payments and returns are made in Tally. **Tally sync** brings them into the CRM every 30 minutes. Do not enter them in the CRM as well.

**An invoice is in Tally but not in the CRM. Why?**
Wait for the next 30-minute run, or press **Sync now** on **Tally sync**. If it is still missing, look at the latest run in **Run history**: either the invoice failed (fix it in Tally as in section 5), the sync is turned off, or the invoice is dated before the start date in **Settings**.

**Can I cancel a posted purchase bill?**
No. Posted bills can't be cancelled in the CRM. If goods went back to the supplier, record a **Return to vendor** from the bill: it becomes a debit note you can adjust against the vendor's open bills. For anything else, speak to your admin.

---

Prepared by Sirah Digital · https://sirahdigital.in/
