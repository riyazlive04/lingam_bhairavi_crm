# Linga Bhairavi CRM: what you asked, what we built, how to test it

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 8 December 2026

## 1. Summary

We tested every requirement LBE asked for in the four rounds (20 November to 2 December) against your own words from the meetings. Testing found 14 problems. All 14 are fixed and tested again.

| Result | Requirements | Meaning |
| --- | --- | --- |
| Works | 27 | Tested on the screens and does what was asked |
| Works, fixed in testing | 9 | A problem was found, fixed and tested again |
| Partly | 12 | Works, with a gap that is stated under the feature |
| Needs LBE input | 4 | Built; needs your details or data before full use |
| Not measured yet | 1 | Speed on the live server |
| Later phase | 1 | Sales to dealers and distributors, as agreed |
| **Total asked by LBE** | **54** | Sirah Digital added 16 more to make these work (section 8) |

The fixes are in version 4, which goes live after your final review. Items marked **Partly** or **Needs LBE input** are listed in section 9 with what we need to close them.

## 2. How we tested

1. **Your words first.** Three testers worked independently, each on one set of meetings. Each read what LBE said in the meeting recording, at the minute it was said, and wrote down what "done" means before opening the app.
2. **On the screens.** Each requirement was tried in the app with the six staff logins (Owner, Sales, Purchase, Accounts, Site Engineer, Store), the way your staff would use it.
3. **Numbers checked by hand.** GST on credit and debit notes, net outstanding, profit per order and the monthly profit and loss were worked out separately and compared with the app.
4. **Automatic tests.** 462 automatic checks in 37 groups test the rules behind the screens. Every fix got its own check. All 462 pass after the fixes.

## 3. Before you start testing

- **Where:** the test link we share with you. Everything you see is demo data, marked "Demo data" at the top, so you can change and delete freely.
- **Logins** (password for all: **Demo@123**):

| Role | Email |
| --- | --- |
| Owner / Admin | admin@lbe.demo |
| Sales | sales@lbe.demo |
| Purchase | purchase@lbe.demo |
| Accounts | accounts@lbe.demo |
| Site Engineer | engineer@lbe.demo |
| Store | store@lbe.demo |

- **Menu names** in the steps are the names in the left menu, for example **Quotations** or **Item & price master**.
- **Each feature below** has: what you asked, what we built, the steps to try it yourself, what you should see, and a screenshot of that screen. Screenshots were taken on 7 and 8 December 2026, logged in as the Owner.
- **Found a problem?** Note the feature number (for example REQ‑005), the login you used and what you saw, and send it to us with a screenshot.

## 4. Round 1: kickoff meeting, 20 November 2026

### REQ‑001 · A standard BOQ for each system and size range

**Result: Partly** · Tested on screen

**What we built:** Standard BOQ templates per system. A quotation starts from a template, so you only type quantities. Gap: there is no "hydrant, 100 to 150 NB" size-range selector yet; the hydrant template is one fixed list; there is no separate sprinkler-only or PA-only template.

**How to test it** (Owner or Sales)
1. Open **Quotations**, click **New**.
2. Pick a customer, type a project name and site, choose a standard BOQ, then click **Next: enter quantities**.
3. Type quantities on a few lines and leave the rest at zero. Click **Save quotation**.

**You should see:** every line of the template with its supply and erection rate already filled from the latest purchase price plus markup.

<!-- shots: acceptance-shots/quote-new.jpg = New quotation from a standard BOQ -->

### REQ‑002 · "Whatever values we have given, only those should come"

**Result: Works** · Tested on screen

**What we built:** Only lines with a quantity are saved into the quotation. Zero lines stay available while editing, so you can add them later.

**How to test it** (Owner or Sales)
1. Make a quotation as in REQ‑001 and fill quantities on 3 lines only.
2. Save, then click **Print** or **Download Excel**.
3. Open **Edit quotation** and tick **Only lines with a quantity**.

**You should see:** the print and Excel show only the 3 lines; the editor can still show the zero lines. *Screen: as REQ‑001.*

### REQ‑003 · Item list with all sizes, 300 NB down to ½"

**Result: Works** · Tested on screen

**What we built:** 504 items from 300 NB to 25 NB, M8 to M12 and kg sizes, each with code, size, make, cost and source. ½" and ¾" can be added with **New item**.

**How to test it** (Owner or Purchase)
1. Open **Item & price master**.
2. Type a size or name (for example "150NB" or "extinguisher") in the search box and click **Apply**.
3. Use **All systems** and **All makes** to narrow the list.

**You should see:** each item with its size, make, latest cost and where that cost came from.

<!-- shots: acceptance-shots/items.jpg = Item & price master -->

### REQ‑004 · Price history: this month, last month, 1 to 3 years

**Result: Works** · Tested on screen

**What we built:** For each item: a rate chart, a year-wise table, month-on-month change and a vendor comparison.

**How to test it** (Owner or Purchase)
1. Open **Item & price master** and click an item, for example **Pipe GI 150NB**.
2. Open the **Purchase prices** tab.

**You should see:** a chart where each dot is a posted supplier bill; a year and month summary; every purchase with date, vendor, rate and change; the cheapest vendor marked.

<!-- shots: acceptance-shots/item-history.jpg = Price history of Pipe GI 150NB -->

### REQ‑005 · Latest price picked up automatically; "we will feed the price every day"

**Result: Works, fixed in testing** · Tested on screen and by automatic checks

**What we built:** The newest of three prices is used for new quotations: a posted purchase bill, a price you type for the day, or a rate a vendor quoted. **Fixed:** a price typed for the day was ignored once an item had any purchase bill.

**How to test it** (Owner or Purchase)
1. Open **Item & price master**, click **Pipe GI 150NB**. Note the latest cost.
2. Under **List price**, type a new price and today's date. Click **Update list price**.
3. Open **Quotations**, click **New** and make a quotation with that pipe.

**You should see:** the message "Price updated. New quotations use this price from (today)", and the new quotation line shows the new cost with today's date.

<!-- shots: acceptance-shots/price-feed.jpg = Daily price typed in and confirmed -->

### REQ‑006 · Purchase invoices update the item and vendor records

**Result: Works** · Tested on screen and by automatic checks

**What we built:** Posting a supplier bill updates each item's latest cost, the vendor's rate, the price history and stock.

**How to test it** (Purchase or Accounts)
1. Open **Purchase invoices**, click **New**, pick a vendor and add an item with a new rate.
2. Click **Save and post**.
3. Open that item in **Item & price master**, tab **Purchase prices**; then open **Stock**.

**You should see:** the bill shows the previous rate and the change for each line; the item shows the new cost and vendor; stock goes up by the quantity.

<!-- shots: acceptance-shots/purchase-bill.jpg = A posted purchase invoice with the previous rate and change -->

### REQ‑007 · Vendor list with category, items and rates

**Result: Works** · Tested on screen

**What we built:** Each vendor page lists the systems they supply and every item with last rate, date and how it compares with other vendors.

**How to test it** (Owner or Purchase)
1. Open **Vendors** and click a vendor.
2. Open **Items supplied**.

**You should see:** each item with its last rate and date, and a figure showing whether this vendor is cheaper (below zero) or dearer than others.

<!-- shots: acceptance-shots/vendor.jpg = Vendor page -->

### REQ‑008 · Several suppliers per item, who supplied at what rate

**Result: Works** · Tested on screen

**What we built:** The vendor comparison on each item marks the cheapest. Each quotation line names its supplier.

**How to test it:** open an item's **Purchase prices** tab as in REQ‑004 and look at the vendor comparison.

**You should see:** every vendor who supplied the item, their rate, and the cheapest marked. *Screen: as REQ‑004.*

### REQ‑009 · "The last quoted price should reflect there" while quoting

**Result: Works, fixed in testing** · Tested on screen and by automatic checks

**What we built:** While quoting, each line shows what you last quoted and sold **to this customer**, with the quotation number. Each item also has a **Selling prices** tab with every customer's last price. **Fixed:** this used to show only on the item page.

**How to test it** (Owner or Sales)
1. Open **Quotations**, click **New**, pick a customer you quoted before (for example Sri Murugan Auto Components) and a standard BOQ.
2. Look under the item name on each line.
3. Open **Item & price master**, click the item, tab **Selling prices**.

**You should see:** "This customer: quoted ₹… on (date) (quotation number)" on the quote line; the item's **Last price by customer** list.

<!-- shots: acceptance-shots/item-selling.jpg = Last price by customer -->

### REQ‑010 · Buying and selling prices kept apart, about 40 to 50 % markup

**Result: Works** · Tested on screen

**What we built:** Separate **Purchase prices** and **Selling prices** tabs on every item. A default markup of 40 %, changed in **Settings & users**.

**How to test it** (Owner)
1. Open an item and switch between **Purchase prices** and **Selling prices**.
2. Open **Settings & users**, **Company and pricing**, and look at the default markup.

**You should see:** cost and selling prices in separate tabs; Sales logins see selling prices but not your purchase prices. *Screen: as REQ‑009.*

### REQ‑011 · Quotation in LBE's standard format

**Result: Works** · Tested on screen

**What we built:** Print and Excel export with sections, supply and erection rate and amount, GST and terms. Costs and margins never go into the file. Not yet compared with your own Excel sample.

**How to test it** (Owner or Sales)
1. Open **Quotations** and click any quotation.
2. Click **Download Excel**, then **Print**.

**You should see:** BOQ ref, description, quantity, rates and amounts by section, with GST and terms; no cost or margin anywhere.

<!-- shots: acceptance-shots/quote-detail.jpg = A quotation with Print and Download Excel -->

### REQ‑012 · A proper follow-up tracker

**Result: Works** · Tested on screen

**What we built:** Overdue, today and next-7-days lists with the contact, value, last call and next date.

**How to test it** (Sales)
1. Open **Follow-ups**.
2. Click **Overdue** or **Due today**, and choose **My quotations**.
3. Log a call on one card and set the next date.

**You should see:** the card moves to the date you set, and the call shows on the quotation.

<!-- shots: acceptance-shots/follow-ups.jpg = Follow-up tracker -->

### REQ‑013 · Know whether a quotation converted

**Result: Works** · Tested on screen

**What we built:** Each quotation goes draft, sent, won or lost. Marking it won records the customer's PO and creates the order (and the project, if ticked). The conversion rate is shown.

**How to test it** (Sales)
1. Open a sent quotation and click **Mark won**. Type the customer's PO number, PO date and expected delivery, then click **Mark won and create order**.
2. On another quotation, open **Mark lost**, type the reason and click **Mark lost**.
3. Open **Quotations**.

**You should see:** the won quotation has an order under **Orders & delivery**; both show their new status in the list.

<!-- shots: acceptance-shots/quotations.jpg = Quotations with their status -->

### REQ‑014 · Delivery status of each PO line

**Result: Works** · Tested on screen

**What we built:** For each customer order line: ordered, delivered and pending, with the expected date and part-delivery challans.

**How to test it** (Store or Sales)
1. Open **Orders & delivery** and click an order.
2. Click **Record delivery**, deliver part of one line and save.

**You should see:** that line shows the delivered and pending quantity, and a challan you can print.

<!-- shots: acceptance-shots/order.jpg = Delivery status of each order line -->

### REQ‑015 · "It should pop up when we open the system"

**Result: Works** · Tested on screen

**What we built:** A summary pops up at every login: undelivered order lines (most overdue first), refills due and follow-ups.

**How to test it** (any login)
1. Log out and log in again.
2. Click any line in the pop-up, then come back and click **Start my day**.

**You should see:** the pop-up with each kind of work in its own block; each line opens its record.

<!-- shots: acceptance-shots/login-popup.jpg = The pop-up at login -->

### REQ‑016 · Reminders for items given later

**Result: Works** · Tested on screen

**What we built:** A line marked "In transit" needs an expected date and is flagged red when it is late.

**How to test it** (Store)
1. Open an order and click **Update** on a pending line.
2. Choose **In transit**, set an expected date in the past and click **Save line**.

**You should see:** the line turns red, and it appears in the login pop-up and in **Alerts**. *Screen: as REQ‑014.*

### REQ‑017 · Refill alert 10 days before expiry

**Result: Works** · Tested on screen

**What we built:** Refills due in 10 days show on the Home page, in the login pop-up and as alerts for Sales. Customer emails were added in round 3 (REQ‑059).

**How to test it** (Owner or Sales)
1. Open **Refills**.
2. Click **Overdue**, then **Due in 10 days**.

**You should see:** each row with the extinguisher type, quantity and next due date; the same count on Home.

<!-- shots: acceptance-shots/refills.jpg = Refills due -->

### REQ‑018 · Project cost centre: stock, purchases, vouchers

**Result: Partly** · Tested on screen

**What we built:** Each project collects material issued from stock, purchases booked to it and approved expense vouchers by category. Gap: goods delivered on a project's customer order are not costed unless Store also issues them to the project (decision needed, section 9).

**How to test it** (Owner)
1. Open **Projects** and click a project.
2. Open the **Costing** tab, then **Materials**.

**You should see:** material, purchases and each expense type with their totals, and the budget bar.

<!-- shots: acceptance-shots/project.jpg = Project cost centre -->

### REQ‑019 · Given, spent and still standing per project

**Result: Works** · Tested on screen

**What we built:** For each project: contract value, invoiced, received, cost so far and margin.

**How to test it** (Owner): open a project, tab **Costing**, and read billed, received and still due, then **Buy vs sell**.

**You should see:** profit is the contract value less the actual cost; lines bought above the selling rate are marked. *Screen: as REQ‑018.*

### REQ‑020 · Split an expense half and half

**Result: Works** · Tested on screen

**What we built:** One voucher can be shared between projects, equally or by amount.

**How to test it** (Site Engineer)
1. Open **Expenses**, click **New voucher**.
2. Enter the full bill amount and pick **Petrol / Fuel**.
3. Pick the first site, tap **Add project**, pick the second site, tap **Split equally**.

**You should see:** each site gets half, and the line says the full amount is allocated. After the Owner approves it, each project's cost goes up by its half.

<!-- shots: acceptance-shots/expense-split.jpg = A voucher split between two projects -->

### REQ‑021 · Vendor and customer outstanding

**Result: Works** · Tested on screen

**What we built:** Receivables and payables with net due and ageing (0–30, 31–60, 61–90, over 90 days), with Excel download.

**How to test it** (Accounts or Owner)
1. Open **Billing & outstanding**, tab **Receivables**, and click a customer.
2. Go back and open the **Payables** tab.

**You should see:** each customer's and vendor's dues split by days late; a customer statement with the closing balance.

<!-- shots: acceptance-shots/receivables.jpg = Customer outstanding | acceptance-shots/payables.jpg = Vendor outstanding -->

### REQ‑022 · Automatic payment reminder emails (Office 365)

**Result: Needs LBE input** · Tested on screen and by automatic checks

**What we built:** Payment reminders are written and logged automatically. **Fixed:** the reminder now asks for the amount after credit notes and advances, and is not sent when nothing is due. Emails are only logged until your Office 365 mailbox is connected.

**How to test it** (Accounts)
1. Open an overdue invoice under **Billing & outstanding**, click **Send reminder** and confirm.
2. Open **Email outbox**.

**You should see:** the reminder listed with status **Logged** (it becomes **Sent** once the mailbox is connected).

<!-- shots: acceptance-shots/emails.jpg = Email outbox -->

### REQ‑023 · Stock and allocations per order (future)

**Result: Works** · Tested on screen

**What we built:** On hand, reserved and available per item; reservations show which customer order they are held for.

**How to test it** (Store)
1. Open **Stock**.
2. Click **Low stock**, then open the **Allocations** tab.

**You should see:** available = on hand less reserved; who each reserved quantity is held for.

<!-- shots: acceptance-shots/stock.jpg = Stock with reservations -->

### REQ‑024 · Distributorship sales

**Result: Later phase** · Not built, as agreed in the meeting.

### REQ‑025 · "Only if they enter, this will be entered"

**Result: Partly** · Tested on screen

**What we built:** Morning checks flag skipped entries: a won quotation with no order, a delivery not invoiced, vouchers waiting for approval. Gap: there is no per-person list of missed entries yet.

**How to test it** (Owner)
1. Record a delivery on an order (REQ‑014) but do not raise its invoice.
2. Open **Automation agents** and click **Run all agents now**, then open **Alerts**.

**You should see:** an alert for the delivery not invoiced, with **Open** to go to it.

<!-- shots: acceptance-shots/alerts.jpg = Alerts raised by the morning checks -->

### REQ‑026 · A dashboard suitable for the owner

**Result: Partly** · Tested on screen

**What we built:** Home shows the pipeline, deliveries, receivables, payables, refills, projects and alerts. **Fixed:** the receivables figure now matches the receivables page (after credit notes and advances). Gap: the monthly profit figure counts cost on delivery and sales on invoice, so a month can look like a large loss (decision needed, section 9).

**How to test it** (Owner)
1. Open **Home**.
2. Compare the receivables figure with **Billing & outstanding**, tab **Receivables**.

**You should see:** the same net due on both.

<!-- shots: acceptance-shots/dashboard.jpg = Owner's Home page -->

### REQ‑027 · Budget-friendly

**Result: Works** · No AI or per-use charges. The morning checks are fixed rules, not paid AI.

### REQ‑028 · Price by brand

**Result: Works** · Tested on screen

**What we built:** Each make is its own item with its own price, for example ABC 2 kg in Chakraa and in Safex. Pipes and valves have no make in the list.

**How to test it:** in **Item & price master**, type "extinguisher" and click **Apply**, or pick a make in **All makes**.

**You should see:** the same size listed once per make, each with its own price. *Screen: as REQ‑003.*

### REQ‑029 · Bill in LBE's format

**Result: Needs LBE input** · Tested on screen

**What we built:** A standard GST tax invoice with HSN, CGST and SGST (or IGST), bank details and terms. Your own invoice format is not received yet.

**How to test it** (Accounts)
1. Open **Billing & outstanding**, tab **Invoices**, and click an invoice.
2. Click **Print or save PDF**.

**You should see:** the tax invoice ready to print or save.

<!-- shots: acceptance-shots/invoice-print.jpg = Tax invoice print -->

### REQ‑030 · Spare parts

**Result: Works** · Tested on screen

**What we built:** A spares list in the item master, and a spares section on refill quotations.

**How to test it:** in **Item & price master**, choose **Spares** under **All systems** and click **Apply**.

**You should see:** body belts, handles, horns, nozzles and the like with their prices.

<!-- shots: acceptance-shots/spares.jpg = Spares list -->

## 5. Round 2: written follow-up, 26 November 2026

### REQ‑045 · Owner approval before a quotation is sent

**Result: Works, fixed in testing** · Tested on screen and by automatic checks

**What we built:** A quotation below your margin rule needs the Owner's approval; **Send** and **Email** stay blocked until then. A price change after approval sends it back. **Fixed:** a line left at ₹0.00 now also needs approval.

**How to test it**
1. As Sales, make a quotation and set one line's supply and erection rate to 0, or a rate below cost. Save it.
2. In the **Approval** box, read the reason, add a note and click **Request approval**.
3. Log in as Owner. On **Home**, open the quotation waiting for you and click **Approve prices** (or send it back with a note).

**You should see:** the reason ("1 line has no price (0.00)" or "below cost"); Sales cannot send until you approve. *No screenshot: the demo data has no quotation waiting, so step 1 makes one.*

### REQ‑046 · Cost, price date, supplier and "too old" warning per line

**Result: Works, fixed in testing** · Tested on screen and by automatic checks

**What we built:** Each quotation line shows its cost, the date of that price, the supplier, and a "Stale" badge when the price is older than 7 days (pipes, cable) or 90 days (everything else). **Fixed:** list prices of fast-moving items that were never bought now show "Stale, not checked" too.

**How to test it** (Owner or Sales): make a quotation as in REQ‑001 and read the small text under each line.

**You should see:** "Cost ₹… · date · supplier" and a yellow "Stale, N days" badge on old prices. *Screen: as REQ‑001.*

### REQ‑047 · Import the consultant's BOQ Excel and match items

**Result: Partly** · Tested on screen

**What we built:** Upload the Excel, the app matches each row to your items, you check and fix the matches, and it creates the quotation. In our 10-line test BOQ, 5 matched, 2 needed checking, 3 did not match: wording such as "M.S. 'C' class pipe as per IS 1239" was not recognised. Your own sample file is needed to confirm the match rate.

**How to test it** (Sales)
1. Open **Import BOQ**. Choose the customer, type the project name, choose the Excel file and click **Read BOQ and match items**.
2. Click **To check** and use **Change** on any wrong row.
3. Click **Create quotation**.

**You should see:** how many rows matched; a draft quotation with the matched lines.

<!-- shots: acceptance-shots/boq-import.jpg = Import a consultant's BOQ -->

### REQ‑048 · Vendor PO from a customer PO, printed, received on the bill

**Result: Works, fixed in testing** · Tested on screen and by automatic checks

**What we built:** **Create vendor PO** on a customer order fills in what is still to buy. The PO prints, and the supplier bill receives it. **Fixed:** goods the customer returned are now ordered again.

**How to test it** (Purchase)
1. Open a customer order and click **Create vendor PO**. Choose the vendor, check rates, save and mark sent.
2. Open **Purchase orders**, click the PO, then **Print**.
3. When the bill comes, click **Create purchase invoice**, match quantities and post.

**You should see:** the order lines show as ordered; the PO shows received quantities after the bill.

<!-- shots: acceptance-shots/purchase-orders.jpg = Vendor purchase orders -->

### REQ‑049 · Returns with GST credit note; vendor returns with debit note

**Result: Works, fixed in testing** · Tested on screen, numbers checked by hand

**What we built:** Customer returns make a GST credit note; returns to a vendor make a debit note. We checked: credit note 6,000 + 540 + 540 = 7,080; debit note 2,991.31. **Fixed:** the GST on a note always comes from the original invoice line and can no longer be lowered.

**How to test it** (Accounts)
1. Open **Returns**, click **Customer return**, pick the order, click **Next: choose items** and enter what came back.
2. Check the GST rate on each line, then post the credit note.
3. For a vendor: open a posted purchase invoice, click **Return to vendor**, then **Post debit note**.

**You should see:** the GST rate shown read-only, the same as the invoice; totals that match the amount you agreed.

<!-- shots: acceptance-shots/returns.jpg = Returns with credit and debit notes -->

### REQ‑050 · AMC contracts, visits, checklists, invoicing, renewal

**Result: Partly** · Tested on screen and by automatic checks

**What we built:** Contracts with visits spread evenly over the year, a checklist per visit on the phone, print, billing and renewal. **Fixed:** renewing early used to stop the running contract; now it keeps running until its end date and cannot be renewed twice. Gap: invoices are not tied to a billing period, so a period could be billed twice.

**How to test it** (Owner)
1. Open **AMC** and click an active contract.
2. Open **Renew and assign**, check the start date and value, tap **Renew contract**.
3. Go back to the old contract.

**You should see:** the old contract still active with a link to the renewal, and no second **Renew** option.

<!-- shots: acceptance-shots/amc.jpg = AMC contracts -->

### REQ‑051 · Breakdown calls with response deadline and alert

**Result: Partly** · Tested on screen

**What we built:** Calls under a contract get 24 hours, others 48; an alert when the deadline passes; chargeable calls billed once. Gap: the deadline is judged on when the fault is fixed, not when the engineer arrives, and urgency does not change it (decision needed, section 9).

**How to test it** (Owner, then Site Engineer)
1. Open **Service calls**, tap **Log a call**, pick an AMC customer, the urgency and the engineer, describe the fault, tap **Log call**.
2. As the engineer, open the call, tap **Start work**, write what you did and tap **Mark resolved**.

**You should see:** the response deadline set from the contract; the call on the board with its status.

<!-- shots: acceptance-shots/service-calls.jpg = Service call board -->

### REQ‑052 · Advances with receipt, applied to invoices later

**Result: Works** · Tested on screen

**What we built:** Record an advance with a receipt; later apply it to an invoice. Tested: a 5,000 advance took an invoice from 35,400 to 30,400.

**How to test it** (Accounts)
1. Open **Advances**. Fill **Record advance** for a customer and click **Record advance**.
2. Open one of that customer's invoices, choose the advance under **Apply advance** and click **Apply advance**.

**You should see:** the invoice balance drops by the advance; **Advances** shows it as applied.

<!-- shots: acceptance-shots/advances.jpg = Advances -->

### REQ‑053 · Net outstanding after credit notes and advances

**Result: Works, fixed in testing** · Tested on screen, numbers checked by hand

**What we built:** Every screen shows what a customer really owes after credit notes and unused advances. Checked: 35,400 − 7,080 − 5,000 = 23,320 on every screen. **Fixed:** the Home figure and the reminder emails now use this net figure too.

**How to test it** (Accounts)
1. Give one customer an invoice, a credit note (REQ‑049) and an advance (REQ‑052).
2. Compare that customer's statement under **Billing & outstanding**, **Receivables**, and the figure on **Home**.

**You should see:** the same net amount everywhere. *Screen: as REQ‑021.*

### REQ‑054 · Monthly profit and loss with Excel

**Result: Partly** · Tested on screen and by automatic checks

**What we built:** Sales, gross profit and net profit per month, with a chart and Excel. Gap: goods delivered on project orders are not costed, and sales and cost can fall in different months (decision needed, section 9).

**How to test it** (Owner)
1. Open **Reports & profit**, tab **Monthly P&L**.
2. Pick a financial year, click **Apply**, then **Download Excel**.

**You should see:** month-by-month sales, costs and profit; the same numbers in the Excel.

<!-- shots: acceptance-shots/pnl.jpg = Monthly profit and loss -->

### REQ‑055 · Profit by order, project, customer and item

**Result: Partly** · Tested on screen, numbers checked by hand

**What we built:** Profit by order, project, customer and item. Order profit checked: 24,000 − 20,280.08 = 3,719.92. Gap: the same job can show a different profit on the order, customer and project screens (same cause as REQ‑054).

**How to test it** (Owner)
1. Open **Reports & profit**, tab **Order profit**.
2. Sort by lowest margin and click an order.

**You should see:** red margins for orders that cost more than they billed; the lines behind each figure.

<!-- shots: acceptance-shots/profit.jpg = Profit by order -->

### REQ‑056 · One printable project history

**Result: Works** · Tested on screen

**What we built:** Everything that happened on a project, day by day, with filters and print. Our test project had 41 events.

**How to test it** (Owner)
1. Open a project, tab **History**.
2. Tick the kinds of events, choose the order, tap **Apply**.
3. Tap **Printable view**.

**You should see:** each day with what happened and the amounts; a clean page to print or save as PDF.

<!-- shots: acceptance-shots/history.jpg = Project history -->

## 6. Round 3: review meeting, 30 November 2026

### REQ‑059 · Refill reminders 45, 30, 15, 2 days before, then expired notices; admin sets the days

**Result: Works, fixed in testing** · Tested on screen and by automatic checks

**What we built:** Customers are emailed on the days you set before a refill or pressure test is due, then after the due date. **Fixed:** a customer with 8 due dates got 8 emails in one morning and only one overdue notice. Now each customer gets one email a day listing everything due, and overdue notices repeat weekly (3 by default; you can set 1 to 8).

**How to test it** (Owner)
1. Open **Refills**, then **Reminders sent**.
2. Click **Reminder days**. In the Refill and HPT Reminder Agent card, set the days (for example 45, 30, 15, 2) and the number of overdue notices, then click **Save settings**.
3. In **Automation agents**, click **Run all agents now**, then open **Email outbox**.

**You should see:** one refill email per customer listing all their due units; the history shows each reminder and its result.

<!-- shots: acceptance-shots/refill-reminders.jpg = Refill reminder history -->

### REQ‑060 · Warn when orders need more than stock; no reorder levels

**Result: Works** · Tested on screen

**What we built:** Orders and quotations show "short by" against stock, with a one-click PO. The oldest order gets stock first; cancelling an order releases its stock.

**How to test it** (Purchase)
1. Open **What to buy**, tab **Short now**.
2. Open a quotation whose items are not in stock.

**You should see:** the items short, the orders that go short (oldest first), and a "short by" box on the quotation with **Raise PO**.

<!-- shots: acceptance-shots/advisor.jpg = What to buy -->

### REQ‑061 · Estimate, margin, maximum discount; "what is today's pipe cost"

**Result: Works, fixed in testing** · Tested on screen and by automatic checks

**What we built:** On each quotation: total cost, your margin against the minimum, the lowest price you can accept and the most discount you can give, and a re-check against today's prices. Today's vendor price can now be typed in (the REQ‑005 fix), and the re-check uses it.

**How to test it** (Owner)
1. Open a quotation, tab **Estimate**. Type the discount the client asks for.
2. Click **Re-check today's prices**, then **Update quote costs to today's prices**.

**You should see:** the new margin for that discount; which items moved in price and what that does to the margin.

<!-- shots: acceptance-shots/estimate.jpg = Estimate and maximum discount -->

### REQ‑062 · A faster app

**Result: Not measured yet** · Faster pages were delivered on 2 December. Speed on the live server for users in Hosur was not measured in this test. **How to test it:** after go-live, open Home, Quotations and a large quotation from the office, and tell us any page that takes more than 3 seconds.

### REQ‑063 · Daily security check with notifications

**Result: Partly** · Tested on screen and by automatic checks

**What we built:** A daily check for failed logins, new admins, role changes, unused accounts, demo passwords and settings, with a weekly "all clear". **Fixed:** the page said "Sent" while email is not connected; it now says "Logged only". Gap: no scan for software weaknesses or exposed keys.

**How to test it** (Owner)
1. Log in a few times with a wrong password, then log in properly.
2. Open **Security checks** and click **Run check now**.

**You should see:** the failed logins listed; "Logged only" next to the email until Office 365 is connected.

<!-- shots: acceptance-shots/security.jpg = Security checks -->

### REQ‑064 · Purchase advisor: what to buy and from whom, advice only

**Result: Works** · Tested on screen

**What we built:** Items short now, coming up, and for the next 3 months; vendors ranked on price, on-time delivery and history, with the reason. It never orders by itself. **Fixed:** unclear reason wording. The app cannot know a vendor's own stock.

**How to test it** (Purchase)
1. Open **What to buy** and click an item.
2. Read the vendor ranking and the reason, then click **Raise PO**.

**You should see:** vendors scored out of 100 with the reason; a draft PO only when you click. *Screen: as REQ‑060.*

### REQ‑065 · Lead sources through quotation, project and payment

**Result: Works** · Tested on screen

**What we built:** All lead sources and the branch; each lead links to its quotation, order, project and payment. The payment chase runs 1 day after the due date, then every N days (not the 2, 3, 5 day pattern; to confirm, section 9).

**How to test it** (Sales)
1. Open **Leads** and click a lead that became a quotation.
2. Read the journey at the top.

**You should see:** each step linked: customer, quotation, project and payment, with every call and visit below.

<!-- shots: acceptance-shots/leads.jpg = Leads -->

### REQ‑066 · Live Tally sync

**Result: Needs LBE input** · Tested on screen and by automatic checks

**What we built:** Invoices, receipts and bills go to Tally every morning and when you press **Sync now**; receipts come back. Tested against a Tally simulator. Needs your Tally details to connect.

**How to test it** (Owner, after Tally is connected)
1. Open **Tally sync** and check that sync is on.
2. Press **Sync now**.

**You should see:** how many records went to Tally and how many receipts came back; any error in the run history.

<!-- shots: acceptance-shots/tally.jpg = Tally sync -->

### REQ‑067 · Site survey and NBC fire-system recommendation, owner approval, draft quotation

**Result: Partly** · Tested on screen and by automatic checks

**What we built:** A site survey on the phone, an NBC recommendation of which fire systems are required, Owner approval, and a draft quotation from it. **Fixed:** Owner approval failed every time; it now works and the draft quotation follows. Gap: NBC rules are loaded for residential buildings only; industrial, commercial and other types show "owner to decide".

**How to test it**
1. As Site Engineer or Sales: open **Site survey & NBC**, click **New site survey**, fill each step and click **Save and see recommendation**, then send it to the owner.
2. As Owner: open the survey, read **Checks for the owner** and click **Approve as recommended**.
3. Click **Create draft quotation**.

**You should see:** "Approved as recommended", and a draft quotation with the approved systems.

<!-- shots: acceptance-shots/survey-recommendation.jpg = Waiting for the owner | acceptance-shots/survey-approved.jpg = Approved as recommended -->

### REQ‑069 · Drawings and site photos on the survey

**Result: Works** · Tested on screen

**What we built:** PDFs and photos on each survey. Phone photos are made smaller (13.6 MB became 1.3 MB); wrong file types and PDFs over 4 MB are refused; Store cannot open them.

**How to test it** (Site Engineer, on the phone)
1. Open a survey, find **Drawings and photos** and tap **Add drawings or photos**.
2. Add a phone photo and a PDF drawing. Then try a Word or zip file.
3. Log in as Store and try to open the survey.

**You should see:** the photo and PDF listed; the other file refused; Store has no access.

<!-- shots: acceptance-shots/survey-files.jpg = Drawings and photos on a survey -->

## 7. Round 4: review meeting, 2 December 2026

### REQ‑068 · Tamil Nadu Fire Act next to NBC; Karnataka NBC only (Jagan)

**Result: Needs LBE input** · Tested on screen and by automatic checks

**What we built:** Surveys in Tamil Nadu show the TN Fire Act next to NBC once the TN rules are entered; Karnataka shows NBC only. **Fixed:** a Tamil Nadu site with no TN rules now says the TN Act still has to be checked by hand. The TN table has to be entered (we need it from you).

**How to test it** (Owner)
1. Make a survey with the state set to **Tamil Nadu**, and one with **Karnataka**.
2. Open **Site survey & NBC**, then the rule table, to see the rows by occupancy.

**You should see:** on the Tamil Nadu survey, the note "No TN Fire Act rules loaded yet. NBC only: check the TN Fire Act by hand"; on Karnataka, NBC only.

<!-- shots: acceptance-shots/survey-rules.jpg = Fire rule table -->

### REQ‑070 · Proper training and study material per role

**Result: Partly** · Tested on screen

**What we built:** Six role videos with English captions and a printable SOP for each role in **Help**. Gaps: one video caption does not match its screen; the SOPs do not yet cover survey, purchase advisor, estimate and security check; no voice-over or Tamil.

**How to test it** (any login)
1. Open **Help** and scroll to **Training videos**.
2. Play your role's video, then open its printable SOP.

**You should see:** the video and SOP for each of the six roles.

<!-- shots: acceptance-shots/training.jpg = Training videos in Help -->

## 8. Added by Sirah Digital to make the above work

### REQ‑031 · Six roles, each seeing only its screens

**Result: Works** · Tested on screen. Reports are blocked for Sales, Store and Site Engineer.

**How to test it:** log in as **sales@lbe.demo** and look for **Reports & profit** in the menu; then as Owner open **Settings & users**, **Users**, change someone's role and tap **Save role**.

**You should see:** no reports for Sales; the changed user sees only the screens of the new role.

<!-- shots: acceptance-shots/users.jpg = Users and roles -->

### REQ‑032 · Fifteen automatic morning checks

**Result: Works, fixed in testing** · Tested on screen and by automatic checks. **Fixed:** "Mark done", "Snooze" and "Reopen" on alerts did nothing.

**How to test it** (Owner)
1. Open **Automation agents** and click **Run all agents now**.
2. Open **Alerts**. Tap **Mark done** on one, **Snooze** 3 days on another, then **Reopen** the first.

**You should see:** each alert moves as you click, and the run appears at the top of the agents' history.

<!-- shots: acceptance-shots/agents.jpg = Automation agents -->

### REQ‑033, 034 · Old price and below-margin warnings

**Result: Works** · Tested on screen and by automatic checks. **How to test it:** see REQ‑046 (stale badge) and REQ‑045 (approval below margin).

### REQ‑035, 036 · Quote validity and revisions; part-delivery challans

**Result: Works** · Tested on screen and by automatic checks. **How to test it:** on a sent quotation, use **Revise** and check the new number ends in -R1; on an order, record a part delivery and print its challan (REQ‑014).

### REQ‑037 · Expense vouchers with approval and bill photo

**Result: Works** · Tested on a phone and by automatic checks.

**How to test it**
1. As Site Engineer, add a voucher with a photo of the bill.
2. As Owner, open **Expenses**, tick it and tap **Approve selected**.

**You should see:** the voucher moves to Approved and its amount is added to the project cost.

<!-- shots: acceptance-shots/expenses.jpg = Expense vouchers waiting for approval -->

### REQ‑038, 039 · Project budget alert; low stock alert

**Result: Works** · Tested by automatic checks. **How to test it:** in **Stock**, click **Low stock**; on a project, spend past its budget and run the agents (REQ‑032). The low stock count and the budget alert show in **Alerts**. *Screen: as REQ‑023.*

### REQ‑040 · Import of LBE's price list

**Result: Works** · Tested on screen. The sample prices are to be replaced with your real ones (section 9). *Screen: as REQ‑003.*

### REQ‑041 to 043 · Change history, meeting notes, customer records

**Result: Works** · Tested by automatic checks.

**How to test it:** change a quotation, then open **Settings & users**, **Audit log**; open **Meeting notes** and a note's older versions; open **Customers** and click a customer.

**You should see:** who changed what and when; every version of a note; the customer's quotations, orders, dues and extinguishers in one place.

<!-- shots: acceptance-shots/audit.jpg = Audit log | acceptance-shots/meeting-notes.jpg = Meeting notes | acceptance-shots/customer.jpg = Customer record -->

### REQ‑044 · Office 365 email settings

**Result: Needs LBE input (mailbox)** · **How to test it:** open **Settings & users**, **System**. It shows "Not configured, emails are only logged" until your mailbox is connected.

<!-- shots: acceptance-shots/system.jpg = System settings -->

### REQ‑057, 058 · Upgrades without data loss; one design on desktop and phone

**Result: Works** · Tested by automatic checks. **How to test it:** open the app on your phone and on a laptop with the same login.

**You should see:** the same screens, arranged for each size.

<!-- shots: acceptance-shots/mobile.jpg = On a phone | acceptance-shots/dashboard.jpg = On a laptop -->

## 9. What is still open

### We need from LBE

- **Office 365 mailbox** for reminders and reports (REQ‑022, 044). We will also confirm which sign-in method your Microsoft account allows.
- **Tally details** to connect the live sync (REQ‑066).
- **Your invoice format** (REQ‑029) and **your quotation and BOQ Excel samples** (REQ‑011, 047).
- **Tamil Nadu Fire Act table** (REQ‑068) and the **NBC tables for industrial and commercial buildings** (REQ‑067); industrial first, as most of your sites are factories.
- **Real prices** to replace the sample price list (REQ‑040).

### Your decision needed

- **Project material cost (REQ‑018, 054, 055).** Today, goods delivered on a project order count as cost only when store also issues them to the project. Choose: count the cost automatically on delivery, or keep the issue step and raise an alert when it is missed.
- **How profit is shown (REQ‑026, 054, 055).** Cost is counted on delivery and sales on invoice, so a single month can look like a loss. Item margins also include erection charges. Choose the basis you want to see.
- **Service-call deadline (REQ‑051).** Judge it on arrival at site, on the fix, or both; and whether a critical call gets a shorter deadline.
- **Missed entries per person (REQ‑025)** and a **size-range selector for BOQs (REQ‑001):** confirm you want these built next.
- **Payment chase days (REQ‑065):** confirm the 2, 3 and 5 day pattern.
- **Website enquiry form:** to be linked later when site access is available.

### Next fixes from our side

- Link AMC invoices to their billing period so a period cannot be billed twice (REQ‑050).
- Refresh the help screenshots and training videos, and add the newer screens to the SOPs (REQ‑070).
- Smaller items found in testing: quotations can be printed before approval; a vendor bill can be dated before its PO; a credit note can be raised from an order with no invoice.
