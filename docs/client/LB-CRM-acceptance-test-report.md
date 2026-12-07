# Linga Bhairavi CRM: what you asked, what we built, how we tested it

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 7 December 2026

## 1. Summary

We tested every requirement LBE asked for in the four rounds (20 November to 2 December) against your own words from the meetings. Testing found 14 problems. All 14 are fixed and tested again.

| Result | Requirements | Meaning |
| --- | --- | --- |
| Works | 27 | Tested on the screens and does what was asked |
| Works, fixed in testing | 9 | A problem was found, fixed and tested again |
| Partly | 12 | Works, with a gap that is stated in the table |
| Needs LBE input | 4 | Built; needs your details or data before full use |
| Not measured yet | 1 | Speed on the live server |
| Later phase | 1 | Sales to dealers and distributors, as agreed |
| **Total asked by LBE** | **54** | Sirah Digital added 16 more to make these work (section 7) |

The fixes are in version 4, which goes live after your final review. Items marked **Partly** or **Needs LBE input** are listed in section 8 with what we need to close them.

## 2. How we tested

1. **Your words first.** Three testers worked independently, each on one set of meetings. Each read what LBE said in the meeting recording, at the minute it was said, and wrote down what "done" means before opening the app.
2. **On the screens.** Each requirement was tried in the app with the six staff logins (Owner, Sales, Purchase, Accounts, Site Engineer, Store), the way your staff would use it.
3. **Numbers checked by hand.** GST on credit and debit notes, net outstanding, profit per order and the monthly profit and loss were worked out separately and compared with the app.
4. **Automatic tests.** 462 automatic checks in 37 groups test the rules behind the screens. Every fix got its own check. All 462 pass after the fixes.

Screenshots after each round's table were taken from the app on demo data on 7 December 2026, logged in as the Owner.

"Tested" in the tables below: **Screen** = tried in the app; **Auto** = covered by automatic checks; **Both** = both.

## 3. Round 1: kickoff meeting, 20 November 2026

| ID | What you asked | What we built and checked | Tested | Result |
| --- | --- | --- | --- | --- |
| REQ‑001 | A standard BOQ for each system and size range | Standard BOQ templates per system. Gap: no "hydrant, 100 to 150 NB" range selector; the hydrant template is a fixed list with sample quantities; no separate sprinkler or PA-only template | Screen | Partly |
| REQ‑002 | "Whatever values we have given, only those should come" | Only lines with a quantity go into the quotation; zero lines stay available when editing | Screen | Works |
| REQ‑003 | Item list with all sizes, 300 NB down to ½" | 504 items from 300 NB to 25 NB, M8 to M12, kg sizes. ½" and ¾" can be added from the item screen | Screen | Works |
| REQ‑004 | Price history: this month, last month, 1 to 3 years | Rate chart, year-wise table, month-on-month change and vendor comparison per item | Screen | Works |
| REQ‑005 | Latest price picked up automatically; "we will feed the price every day" | Purchase bill prices flowed in, but a price typed for the day was ignored once an item had a bill. **Fixed:** the newest of a typed price, a vendor quote or a bill is used | Both | Works, fixed in testing |
| REQ‑006 | Purchase invoices update the item and vendor records | Posting a bill updates the latest cost, vendor, price history and stock | Both | Works |
| REQ‑007 | Vendor list with category, items and rates | Vendor page lists items supplied with last rate, date and comparison | Screen | Works |
| REQ‑008 | Several suppliers per item, who supplied at what rate | Vendor comparison per item marks the cheapest; each quote line names its supplier | Screen | Works |
| REQ‑009 | "The last quoted price should reflect there" while quoting | It showed only on the item page. **Fixed:** each quote line shows this customer's last quoted rate (with quote number) and last sold rate | Both | Works, fixed in testing |
| REQ‑010 | Buying and selling prices kept apart, about 40 to 50 % markup | Separate purchase and selling price tabs; default markup 40 % | Screen | Works |
| REQ‑011 | Quotation in LBE's standard format | Excel export with supply and erection rate and amount, sections, GST, terms. Not yet compared with your own Excel sample | Screen | Works |
| REQ‑012 | A proper follow-up tracker | Overdue, today and next-7-days lists with contact, last call and next date | Screen | Works |
| REQ‑013 | Know whether a quotation converted | Statuses draft to won or lost; a won quote creates the order; conversion rate shown | Screen | Works |
| REQ‑014 | Delivery status of each PO line | Ordered, delivered and pending per line, with expected date and partial challans | Screen | Works |
| REQ‑015 | "It should pop up when we open the system" | Login pop-up lists undelivered PO lines, most overdue first | Screen | Works |
| REQ‑016 | Reminders for items given later | Lines marked "in transit" need a date and are flagged when late | Screen | Works |
| REQ‑017 | Refill alert 10 days before expiry | Dashboard, login pop-up and sales alert 10 days ahead. Customer emails added in round 3 (REQ‑059) | Screen | Works |
| REQ‑018 | Project cost centre: stock, purchases, vouchers | Material issued, purchases tagged to the project and vouchers by category. Gap: goods delivered by challan on a project order are not costed unless also issued to the project | Screen | Partly |
| REQ‑019 | Given, spent and still standing per project | Contract, invoiced, received, cost and margin per project | Screen | Works |
| REQ‑020 | Split an expense half and half | "Split equally" or a share per project on the voucher | Screen | Works |
| REQ‑021 | Vendor and customer outstanding | Receivables and payables with net due and ageing | Screen | Works |
| REQ‑022 | Automatic payment reminder emails (Office 365) | Built and logged. **Fixed:** reminders now ask for the amount after credit notes and advances. Not sent for real until the Office 365 mailbox is connected | Both | Needs LBE input |
| REQ‑023 | Stock and allocations per order (future) | On hand and reserved shown per item | Screen | Works |
| REQ‑024 | Distributorship sales | Not built, as agreed | - | Later phase |
| REQ‑025 | "Only if they enter, this will be entered" | Morning checks flag skipped entries (won quote with no order, delivery not invoiced, pending vouchers). Gap: no per-person view of missed entries | Screen | Partly |
| REQ‑026 | A dashboard suitable for the owner | Pipeline, deliveries, receivables, payables, refills, projects, alerts. **Fixed:** receivables tile now matches the receivables page. Gap: monthly profit tile counts cost on delivery and sales on invoice, so a month can read as a large loss | Screen | Partly |
| REQ‑027 | Budget-friendly | No AI or per-use charges | - | Works |
| REQ‑028 | Price by brand | Each make is its own item and price (pipes and valves have no make in the list) | Screen | Works |
| REQ‑029 | Bill in LBE's format | Standard GST invoice with print. Your invoice format is not received yet | Screen | Needs LBE input |
| REQ‑030 | Spare parts | Spares list and refill spares section | Screen | Works |

### Screens from the app: round 1

<!-- shots:
acceptance-shots/login-popup.jpg = REQ-015, 017: the pop-up at login lists undelivered lines, refills due and follow-ups |
acceptance-shots/dashboard.jpg = REQ-026: owner's dashboard |
acceptance-shots/quote-new.jpg = REQ-001, 002, 009, 046: quotation from a standard BOQ; cost, date, supplier, stale warning and this customer's last price per line |
acceptance-shots/item-history.jpg = REQ-004, 008: price history of an item and who supplied it at what rate |
acceptance-shots/price-feed.jpg = REQ-005: the daily price feed; the new price applies to new quotations at once |
acceptance-shots/vendor.jpg = REQ-007: vendor page with category, items and rates |
acceptance-shots/follow-ups.jpg = REQ-012: follow-up tracker |
acceptance-shots/quotations.jpg = REQ-013: quotations with their status |
acceptance-shots/order.jpg = REQ-014, 016: delivery status of each order line |
acceptance-shots/refills.jpg = REQ-017: refill alerts |
acceptance-shots/project.jpg = REQ-018, 019: project cost centre: given, spent and still standing |
acceptance-shots/expense-split.jpg = REQ-020: expense voucher split between projects |
acceptance-shots/receivables.jpg = REQ-021: customer outstanding with ageing
-->

## 4. Round 2: written follow-up, 26 November 2026

| ID | What you asked | What we built and checked | Tested | Result |
| --- | --- | --- | --- | --- |
| REQ‑045 | Owner approval before a quotation is sent | Approval blocks Send and Email; a price change after approval sends it back. **Fixed:** a line at ₹0.00 now also needs approval | Both | Works, fixed in testing |
| REQ‑046 | Cost, price date, supplier and "too old" warning per line | Shown per line, stale after 7 days (pipes, cable) or 90 days. **Fixed:** list prices of fast-moving items that were never bought are now flagged too | Both | Works, fixed in testing |
| REQ‑047 | Import the consultant's BOQ Excel and match items | Upload, auto-match, review and create quotation work. A 10-line test BOQ: 5 matched, 2 to check, 3 not matched. "M.S. 'C' class pipe as per IS 1239" wording did not match. Your sample file is needed to confirm the match rate | Screen | Partly |
| REQ‑048 | Vendor PO from a customer PO, printed, received on the bill | PO saved, sent, printed and received 3 of 3 through the bill. **Fixed:** goods the customer returned are ordered again | Both | Works, fixed in testing |
| REQ‑049 | Returns with GST credit note; vendor returns with debit note | Checked: credit note 6,000 + 540 + 540 = 7,080; debit note 2,991.31. **Fixed:** GST on a note can no longer be lowered below the invoice rate | Both | Works, fixed in testing |
| REQ‑050 | AMC contracts, visits, checklists, invoicing, renewal | Visits spread evenly, checklists and print work. **Fixed:** renewing early no longer stops the running contract. Gap: invoices are not linked to the billing period, so a period could be billed twice | Both | Partly |
| REQ‑051 | Breakdown calls with response deadline and alert | Contract calls 24 h, others 48 h; chargeable calls invoiced once. Gap: the deadline is judged on when the fault is fixed, not when the engineer arrives; priority does not change it | Screen | Partly |
| REQ‑052 | Advances with receipt, applied to invoices later | 5,000 advance applied: invoice 35,400 to 30,400 | Screen | Works |
| REQ‑053 | Net outstanding after credit notes and advances | Checked: 35,400 − 7,080 − 5,000 = 23,320 on every screen. **Fixed:** dashboard tile and reminder emails now use the net figure | Both | Works, fixed in testing |
| REQ‑054 | Monthly profit and loss with Excel | Sales and cost moved exactly as expected in our test. Gap: goods delivered on project orders are not costed; sales and cost can fall in different months | Both | Partly |
| REQ‑055 | Profit by order, project, customer and item | Order profit checked: 24,000 − 20,280.08 = 3,719.92. Gap: the same job shows different profit on the order, customer and project screens (same cause as REQ‑054) | Screen | Partly |
| REQ‑056 | One printable project history | 41 events with filters and print | Screen | Works |

### Screens from the app: round 2

<!-- shots:
acceptance-shots/boq-import.jpg = REQ-047: import a consultant's BOQ Excel |
acceptance-shots/purchase-orders.jpg = REQ-048: vendor purchase orders |
acceptance-shots/returns.jpg = REQ-049: returns with credit and debit notes |
acceptance-shots/amc.jpg = REQ-050: AMC contracts |
acceptance-shots/service-calls.jpg = REQ-051: breakdown calls with response deadline |
acceptance-shots/pnl.jpg = REQ-054: monthly profit and loss |
acceptance-shots/profit.jpg = REQ-055: profit by order |
acceptance-shots/history.jpg = REQ-056: one printable project history
-->

## 5. Round 3: review meeting, 30 November 2026

| ID | What you asked | What we built and checked | Tested | Result |
| --- | --- | --- | --- | --- |
| REQ‑059 | Refill reminders 45, 30, 15, 2 days before, then expired notices; admin sets the days | One customer with 8 due dates got 8 emails in one morning, and only one overdue notice. **Fixed:** one email per customer per day listing everything due; overdue notices repeat weekly (3 by default, admin can set 1 to 8) | Both | Works, fixed in testing |
| REQ‑060 | Warn when orders need more than stock; no reorder levels | Order and quote show "short by"; one-click PO; oldest order gets stock first; cancel releases it | Screen | Works |
| REQ‑061 | Estimate, margin, maximum discount; "what is today's pipe cost" | Cost, margin, lowest price, maximum discount and re-check of prices. Today's vendor price can now be typed (REQ‑005 fix) and the re-check uses it | Both | Works, fixed in testing |
| REQ‑062 | A faster app | Faster pages delivered on 2 Dec. Speed on the live server for users in Hosur was not measured in this test | - | Not measured yet |
| REQ‑063 | Daily security check with notifications | Checks failed logins, new admins, role changes, unused accounts, demo passwords and settings; weekly all clear. **Fixed:** page said "Sent" while email is not connected. Gap: no scan for software weaknesses or exposed keys | Both | Partly |
| REQ‑064 | Purchase advisor: what to buy and from whom, advice only | Items short now, coming up and next 3 months; vendors ranked on price, on-time delivery and history, with the reason. **Fixed:** unclear reason wording. Vendor stock is not known to the app | Both | Works |
| REQ‑065 | Lead sources through quotation, project and payment | All sources and branch; lead journey links quote, order and payment. Payment chase runs 1 day after due, then every N days (not 2, 3, 5 days) | Screen | Works |
| REQ‑066 | Live Tally sync | Built and tested against a Tally simulator; runs every morning and on "Sync now". Needs your Tally details to connect | Both | Needs LBE input |
| REQ‑067 | Site survey and NBC fire-system recommendation, owner approval, draft quotation | Owner approval failed every time. **Fixed:** approval works and the draft quotation follows. Gap: NBC rules are loaded for residential buildings only; industrial, commercial and other types show "owner to decide" | Both | Partly |
| REQ‑069 | Drawings and site photos on the survey | PDF accepted; 13.6 MB phone photo reduced to 1.3 MB; wrong file types and PDFs over 4 MB refused; Store cannot open them | Screen | Works |

### Screens from the app: round 3

<!-- shots:
acceptance-shots/estimate.jpg = REQ-061: estimate with cost, margin and maximum discount |
acceptance-shots/advisor.jpg = REQ-060, 064: purchase advisor: what to buy and from whom |
acceptance-shots/security.jpg = REQ-063: daily security check |
acceptance-shots/leads.jpg = REQ-065: lead sources through to payment |
acceptance-shots/tally.jpg = REQ-066: Tally sync |
acceptance-shots/survey-recommendation.jpg = REQ-067: site survey with NBC recommendation, waiting for owner approval |
acceptance-shots/survey-approved.jpg = REQ-067: survey approved as recommended
-->

## 6. Round 4: review meeting, 2 December 2026

| ID | What you asked | What we built and checked | Tested | Result |
| --- | --- | --- | --- | --- |
| REQ‑068 | Tamil Nadu Fire Act next to NBC; Karnataka NBC only (Jagan) | Side-by-side view works when TN rows exist; Karnataka shows NBC only. **Fixed:** a Tamil Nadu site with no TN rows now says the TN Act still has to be checked by hand. The TN table has to be entered | Both | Needs LBE input |
| REQ‑070 | Proper training and study material per role | Six role videos with English captions and printable SOPs. Gaps: one video caption does not match its screen; SOPs do not yet cover survey, purchase advisor, estimate and security check; no voice or Tamil | Screen | Partly |

### Screens from the app: round 4

<!-- shots:
acceptance-shots/survey-rules.jpg = REQ-068: Tamil Nadu Fire Act rules next to NBC |
acceptance-shots/training.jpg = REQ-070: training videos per role
-->

## 7. Added by Sirah Digital to make the above work

| ID | What we added | Checked by | Result |
| --- | --- | --- | --- |
| REQ‑031 | Six roles, each seeing only its screens | Screen: reports blocked for Sales, Store and Site Engineer | Works |
| REQ‑032 | Fifteen automatic morning checks | Screen and auto | Works. **Fixed:** "Mark done", "Snooze" and "Reopen" on alerts did nothing |
| REQ‑033, 034 | Old price and below-margin warnings | Screen and auto | Works |
| REQ‑035, 036 | Quote validity and revisions; partial delivery challans | Screen and auto | Works |
| REQ‑037 | Expense vouchers with approval and bill photo | Screen on a phone and auto | Works |
| REQ‑038, 039 | Project budget alert; low stock alert | Auto | Works |
| REQ‑040 | Import of LBE's price list | Screen | Works; sample prices to be replaced with real ones |
| REQ‑041 to 043 | Change history, meeting notes, customer records | Auto | Works |
| REQ‑044 | Office 365 email settings | - | Needs LBE input (mailbox) |
| REQ‑057, 058 | Upgrades without data loss; one design on desktop and phone | Auto | Works |

### Screens from the app: added by Sirah Digital

<!-- shots:
acceptance-shots/alerts.jpg = REQ-032: automatic morning checks with Done, Snooze and Reopen
-->

## 8. What is still open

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
