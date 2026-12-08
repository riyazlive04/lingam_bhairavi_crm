# Linga Bhairavi CRM: feature report, screen by screen

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 8 December 2026

## 1. Summary

This report shows every feature built in the CRM, in the order of the left menu. For each screen: what it does, the requirement numbers (REQ) it answers, one way to try it, and a screenshot. Gaps still open are stated under the screen.

| Menu group | Screens |
| --- | --- |
| Home | Home dashboard and the pop-up at login |
| Sell | Leads, Site survey & NBC, Quotations and BOQ templates, Import BOQ, Follow-ups, Customers |
| Deliver | Orders & delivery, Returns |
| Buy | What to buy, Purchase orders, Purchase invoices, Vendors, Item & price master, Stock |
| Money | Billing & outstanding, Advances, Reports & profit, Tally sync, Email outbox |
| Projects & site | Projects, Expenses |
| Service | AMC, Service calls, Refills |
| Automation | Alerts, Automation agents |
| Admin | Meeting notes, Security checks, Settings & users, Help |

**Logins to try it** (password for all: **Demo@123**): Owner admin@lbe.demo · Sales sales@lbe.demo · Purchase purchase@lbe.demo · Accounts accounts@lbe.demo · Site Engineer engineer@lbe.demo · Store store@lbe.demo. Each role sees only its own screens (REQ‑031). Screenshots were taken on 7 and 8 December 2026, logged in as the Owner, on demo data.

For the full test steps and results of each requirement, see the acceptance test report.

## 2. Home

### Home dashboard

**What it does** (REQ‑026, 015, 017, 025)
- Today's focus: quotations waiting for your approval, follow-ups due, AMC visits this week and PO lines to deliver.
- Sales, deliveries, receivables, payables, refills due, projects and alerts in one page.
- The receivables figure is the net amount after credit notes and advances, the same as the receivables page.
- A pop-up at every login lists undelivered order lines (most overdue first), refills due and follow-ups.

**Try it:** log in as the Owner; close the pop-up and read Home.

**Still open:** the monthly profit figure counts cost on delivery and sales on invoice, so a month can look like a loss (your decision needed).

<!-- shots: acceptance-shots/dashboard.jpg = Owner's Home page | acceptance-shots/login-popup.jpg = The pop-up at login -->

## 3. Sell

### Leads

**What it does** (REQ‑065)
- Every lead with its source and branch.
- Each lead links to its quotation, order, project and payment, so you can see which sources turn into business.

**Try it:** open **Leads**, then one lead, and follow its links.

<!-- shots: acceptance-shots/leads.jpg = Leads -->

### Site survey & NBC

**What it does** (REQ‑067, 068, 069)
- A site survey filled on the phone: occupancy, height, floors, areas.
- An NBC recommendation of which fire systems are required, from the NBC rule table.
- Owner approval, then a draft quotation from the approved survey.
- A **State** field: Tamil Nadu surveys show the TN Fire Act next to NBC once its rules are entered; Karnataka uses NBC only.
- Drawings (PDF) and site photos on each survey; phone photos are made smaller; Store cannot open them.

**Try it:** open a survey marked "Awaiting owner" and click **Approve as recommended**.

**Still open:** NBC rules are loaded for residential buildings only; the TN Fire Act table is needed from you.

<!-- shots: acceptance-shots/survey-recommendation.jpg = Recommendation waiting for the owner | acceptance-shots/survey-approved.jpg = Approved as recommended | acceptance-shots/v4-state-note.jpg = A Tamil Nadu survey: the TN Fire Act note | acceptance-shots/survey-files.jpg = Drawings and photos -->

### Quotations and BOQ templates

**What it does** (REQ‑001, 002, 009, 011, 013, 033 to 036, 045, 046, 061)
- A quotation starts from a standard BOQ template, so you only type quantities; only lines with a quantity are saved.
- Each line shows its cost, the date of that price, the supplier, a "Stale" badge when the price is old, and what you last quoted and sold to this customer.
- Estimate: total cost, margin against your minimum, the lowest price you can accept and the most discount you can give, re-checked against today's prices.
- A quotation below your margin rule, or with a ₹0.00 line, needs the Owner's approval before it can be sent.
- Print and Excel in LBE's format; costs and margins never go into the file.
- Draft, sent, won or lost, with revisions (-R1) and validity. Marking it won records the customer's PO and creates the order.

**Try it:** **Quotations**, **New quotation**, pick a customer and a BOQ template, type quantities and save.

**Still open:** no size-range selector on BOQ templates yet; your own quotation Excel sample is needed to match the format exactly.

<!-- shots: acceptance-shots/quote-new.jpg = New quotation from a standard BOQ | acceptance-shots/quote-detail.jpg = A quotation with Print and Download Excel | acceptance-shots/estimate.jpg = Estimate and maximum discount | acceptance-shots/quotations.jpg = Quotations with their status -->

### Import BOQ

**What it does** (REQ‑047)
- Upload a consultant's BOQ Excel; the app matches each row to your items.
- You check and fix the matches, and it creates the quotation.

**Try it:** **Import BOQ**, upload an Excel BOQ, check the matches.

**Still open:** your own sample file is needed to confirm the match rate.

<!-- shots: acceptance-shots/boq-import.jpg = Import a consultant's BOQ -->

### Follow-ups

**What it does** (REQ‑012)
- Overdue, today and next-7-days lists with the contact, value, last call and next date.

**Try it:** open **Follow-ups** and log a call on an overdue one.

<!-- shots: acceptance-shots/follow-ups.jpg = Follow-up tracker -->

### Customers

**What it does** (REQ‑043)
- One page per customer: quotations, orders, dues and extinguishers in one place.

**Try it:** open **Customers** and click a customer.

<!-- shots: acceptance-shots/customer.jpg = Customer record -->

## 4. Deliver

### Orders & delivery

**What it does** (REQ‑014, 016, 036, 060, 048)
- For each customer order line: ordered, delivered and pending, with the expected date.
- Part deliveries with a printed challan.
- A line marked "In transit" needs an expected date and turns red when it is late.
- "Short by" against stock, with a one-click vendor PO; the oldest order gets stock first.

**Try it:** open an order and record a part delivery.

<!-- shots: acceptance-shots/order.jpg = Delivery status of each order line -->

### Returns

**What it does** (REQ‑049)
- Customer returns make a GST credit note; returns to a vendor make a debit note.
- The GST on a note always comes from the original invoice line.
- Goods the customer returned are ordered again on the next vendor PO.

**Try it:** **Returns**, **Customer return**, pick an order.

<!-- shots: acceptance-shots/returns.jpg = Returns with credit and debit notes -->

## 5. Buy

### What to buy

**What it does** (REQ‑060, 064)
- Items short now, coming up, and for the next 3 months.
- Vendors ranked on price, on-time delivery and history, with the reason.
- Advice only: it never orders by itself.

**Try it:** open **What to buy** and click an item to see the ranked vendors.

<!-- shots: acceptance-shots/advisor.jpg = What to buy -->

### Purchase orders

**What it does** (REQ‑048)
- **Create vendor PO** on a customer order fills in what is still to buy.
- The PO prints, and the supplier bill receives it.

**Try it:** open a draft PO, **Edit**, then **Save and mark sent**.

<!-- shots: acceptance-shots/purchase-orders.jpg = Vendor purchase orders -->

### Purchase invoices

**What it does** (REQ‑006)
- Posting a supplier bill updates each item's latest cost, the vendor's rate, the price history and stock.
- Each line shows the previous rate and the change.

**Try it:** open a posted purchase invoice.

<!-- shots: acceptance-shots/purchase-bill.jpg = A posted purchase invoice -->

### Vendors

**What it does** (REQ‑007, 008)
- Each vendor lists the systems they supply and every item with last rate, date and how it compares with other vendors.

**Try it:** open **Vendors** and click a vendor.

<!-- shots: acceptance-shots/vendor.jpg = Vendor page -->

### Item & price master

**What it does** (REQ‑003, 004, 005, 009, 010, 028, 030, 040)
- 504 items with code, size, make, cost and source; each make is its own item with its own price.
- Price history per item: rate chart, year-wise table, month-on-month change and vendor comparison.
- Separate **Purchase prices** and **Selling prices** tabs; the selling tab shows each customer's last price.
- A price typed for the day is used for new quotations when it is the newest.
- A spares list.

**Try it:** open Pipe GI 150NB and look at its price history and **Selling prices** tab.

**Still open:** the sample prices are to be replaced with your real ones.

<!-- shots: acceptance-shots/items.jpg = Item & price master | acceptance-shots/item-history.jpg = Price history | acceptance-shots/item-selling.jpg = Last price by customer | acceptance-shots/price-feed.jpg = Daily price typed in | acceptance-shots/spares.jpg = Spares list -->

### Stock

**What it does** (REQ‑023, 039)
- On hand, reserved and available per item; reservations show which customer order they are held for.
- A low stock list.

**Try it:** open **Stock** and click **Low stock**.

<!-- shots: acceptance-shots/stock.jpg = Stock with reservations -->

## 6. Money

### Billing & outstanding

**What it does** (REQ‑021, 029, 053)
- Receivables and payables with net due and ageing (0–30, 31–60, 61–90, over 90 days), with Excel download.
- What a customer really owes after credit notes and unused advances, the same on every screen.
- A GST tax invoice with HSN, CGST and SGST (or IGST), bank details and terms.

**Try it:** open **Billing & outstanding**, then an invoice, then **Print**.

**Still open:** your own invoice format is not received yet.

<!-- shots: acceptance-shots/receivables.jpg = Customer outstanding | acceptance-shots/payables.jpg = Vendor outstanding | acceptance-shots/invoice-print.jpg = Tax invoice print -->

### Advances

**What it does** (REQ‑052)
- Record an advance with a receipt; later apply it to an invoice.

**Try it:** **Advances**, record an advance, then apply it to an invoice.

<!-- shots: acceptance-shots/advances.jpg = Advances -->

### Reports & profit

**What it does** (REQ‑054, 055)
- Monthly P&L: sales, gross profit and net profit per month, with a chart and Excel.
- Profit by order, project, customer and item; quoted vs actual.

**Try it:** open **Reports & profit** and switch between the tabs.

**Still open:** goods delivered on project orders are not costed unless issued from stock, and sales and cost can fall in different months (your decision needed).

<!-- shots: acceptance-shots/pnl.jpg = Monthly P&L | acceptance-shots/profit.jpg = Profit by order -->

### Tally sync

**What it does** (REQ‑066)
- Invoices, receipts and bills go to Tally every morning and when you press **Sync now**; receipts come back.

**Try it:** open **Tally sync**.

**Still open:** needs your Tally details to connect.

<!-- shots: acceptance-shots/tally.jpg = Tally sync -->

### Email outbox

**What it does** (REQ‑022, 059)
- Payment reminders and refill reminders, written and logged automatically, asking for the net amount due.

**Try it:** open **Email outbox**.

**Still open:** emails are only logged until your Office 365 mailbox is connected.

<!-- shots: acceptance-shots/emails.jpg = Email outbox -->

## 7. Projects & site

### Projects

**What it does** (REQ‑018, 019, 038, 056)
- A cost centre per project: material issued from stock, purchases booked to it and approved expense vouchers.
- Contract value, invoiced, received, cost so far and margin; an alert when a project passes its budget.
- One printable project history, day by day, with filters.

**Try it:** open **Projects**, a project, then its history.

<!-- shots: acceptance-shots/project.jpg = Project cost centre | acceptance-shots/history.jpg = Project history -->

### Expenses

**What it does** (REQ‑020, 037)
- Expense vouchers with a photo of the bill, approved by the Owner.
- One voucher can be shared between projects, equally or by amount.

**Try it:** as Site Engineer add a voucher with a bill photo; as Owner approve it.

<!-- shots: acceptance-shots/expenses.jpg = Vouchers waiting for approval | acceptance-shots/expense-split.jpg = A voucher split between two projects | acceptance-shots/v4-voucher-photo-owner.jpg = A voucher with its bill photo -->

## 8. Service

### AMC

**What it does** (REQ‑050)
- Contracts with visits spread over the year, a checklist per visit on the phone, print, billing and renewal.
- Renewing early keeps the running contract until its end date.

**Try it:** open **AMC** and an active contract.

**Still open:** AMC invoices are not yet tied to a billing period.

<!-- shots: acceptance-shots/amc.jpg = AMC contracts -->

### Service calls

**What it does** (REQ‑051)
- Breakdown calls with a response deadline (24 hours under contract, 48 otherwise) and an alert when it passes.
- Chargeable calls billed once.

**Try it:** **New**, **New service call**.

**Still open:** whether the deadline is judged on arrival or on the fix (your decision needed).

<!-- shots: acceptance-shots/service-calls.jpg = Service call board -->

### Refills

**What it does** (REQ‑017, 059)
- Refills due in 10 days on Home, in the login pop-up and as alerts.
- Customer emails on the days you set (45, 30, 15 and 2 days before), then weekly overdue notices; one email a day per customer.

**Try it:** **Refills**, then **Reminders sent**.

<!-- shots: acceptance-shots/refills.jpg = Refills due | acceptance-shots/refill-reminders.jpg = Reminders sent -->

## 9. Automation

### Alerts and automation agents

**What it does** (REQ‑025, 032)
- Fifteen automatic morning checks, for example a won quotation with no order, a delivery not invoiced, a late delivery or an old price.
- Each finding becomes an alert you can mark done, snooze or reopen.

**Try it:** **Automation agents**, **Run all agents now**, then **Alerts**.

**Still open:** no per-person list of missed entries yet.

<!-- shots: acceptance-shots/alerts.jpg = Alerts | acceptance-shots/agents.jpg = Automation agents -->

## 10. Admin

### Meeting notes and security checks

**What it does** (REQ‑042, 063)
- Meeting notes with every older version kept.
- A daily security check for failed logins, new admins, role changes, unused accounts, demo passwords and settings, with a weekly "all clear".

**Try it:** open **Meeting notes**, then **Security checks**.

<!-- shots: acceptance-shots/meeting-notes.jpg = Meeting notes | acceptance-shots/security.jpg = Security checks -->

### Settings & users

**What it does** (REQ‑031, 041, 044, 010)
- Six roles, each seeing only its own screens.
- An audit log of who changed what and when.
- Office 365 email settings, default markup and other business rules.

**Try it:** **Settings & users**, **Users**, then **Audit log**.

<!-- shots: acceptance-shots/users.jpg = Users and roles | acceptance-shots/audit.jpg = Audit log | acceptance-shots/system.jpg = System settings -->

### Help and training

**What it does** (REQ‑070)
- Six role videos with English captions and a printable SOP for each role.
- The **?** button explains the screen you are on.

**Try it:** open **Help** and scroll to **Training videos**.

**Still open:** the SOPs do not yet cover survey, purchase advisor, estimate and security check; no voice-over or Tamil.

<!-- shots: acceptance-shots/training.jpg = Training videos in Help -->

### On a phone

**What it does** (REQ‑057, 058)
- The same screens on the phone, arranged for the small screen, with a bottom menu.

**Try it:** open the app on your phone with the same login.

<!-- shots: acceptance-shots/mobile.jpg = On a phone | acceptance-shots/dashboard.jpg = On a laptop -->
