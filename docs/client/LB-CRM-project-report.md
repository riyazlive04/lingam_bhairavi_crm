# Linga Bhairavi CRM: project report and how-to guide

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 7 December 2026

## 1. Summary

The Linga Bhairavi CRM is one web app that runs the business from the first enquiry to the yearly maintenance contract. It works in any browser, on a desktop in the office or on a phone at site, with nothing to install.

- **Version 3 is live** since 1 December 2026. It covers everything LBE asked for from 20 to 30 November.
- **Version 4 is ready** and goes live after a final review. It adds what was asked on 2 December: Tamil Nadu fire rules beside NBC, drawings and photos on site surveys, training videos and printable SOPs, bill photos on expense vouchers, and the Tally connection checklist.
- **What is left needs information from LBE:** mainly the Tally details, the remaining fire-rule tables and the invoice format (section 6).

This report lists every requirement LBE asked us to build and where each one stands (section 3). It then shows how to use the main features, step by step, with real screens from the app (section 5).

## 2. What the CRM covers

| Area | What it does | Main users |
| --- | --- | --- |
| Sell | Leads and follow-ups. Site survey with the NBC and Tamil Nadu fire-system recommendation. Quotations from standard BOQ templates or a customer's Excel BOQ, priced on the latest buying price, with estimate and margin. | Sales, Owner |
| Deliver | Customer orders tracked line by line until delivered. Overdue and undated lines are flagged. | Sales, Store |
| Buy | Item list with price history per vendor. Purchase orders and vendor bills. Purchase advisor: what will run short, and who to buy from. | Purchase, Store |
| Money | Invoices and advances, overdue ageing, reminder emails, payables, profit and loss, profit per project, Tally sync. | Accounts, Owner |
| Projects and site | Budgets, material issued and returned, expense vouchers with bill photos and approval, full history per project. | Site Engineer, Accounts |
| Service | AMC contracts and visits, breakdown calls with response deadlines, refill and pressure-test (HPT) reminders. | Site Engineer, Sales |

Fifteen automatic checks run every morning and raise alerts for the right person: for example quotes about to expire, prices too old to quote, items that will run short, projects heading over budget, overdue invoices, and skipped entries such as a won quote with no order.

There are six roles: Owner/Admin, Sales, Purchase, Accounts, Site Engineer and Store. Each person sees only the screens their work needs.

## 3. Requirements LBE asked us to build

LBE asked for 54 requirements across four rounds: the kickoff meeting, a written follow-up and two review meetings. Sirah Digital added 16 more to make them work (listed at the end of this section). All 70 are recorded in the project's requirements register with the meeting time where each was asked.

**Where things stand:** 69 of 70 are built. One, sales to dealers and distributors, is planned for a later phase as agreed. A few items are built but wait for something from LBE before they can be used in full (section 6).

Status words used below:

- **Live:** in the app now.
- **Ready (v4):** built and tested; goes live with version 4 after the final review.
- **Waiting on LBE:** built; needs information from LBE to be used in full.

### Round 1: kickoff meeting, 20 November 2026

The problems raised: quotations were slow because every supplier price was checked by hand, follow-ups were not tracked, undelivered PO lines were forgotten, project spend was not visible, and an earlier system failed because staff did not enter data.

| ID | What LBE asked for | Status |
| --- | --- | --- |
| REQ‑001 | A standard BOQ template for each system (hydrant, sprinkler, fire alarm, PA / voice evacuation, extinguishers) | Live (5.3) |
| REQ‑002 | Enter a quantity per line; lines with no quantity are left out, and no line is skipped by mistake | Live |
| REQ‑003 | Item list with sizes (NB 300 to 25, ½" to 1", M8 to M12, channel sizes, kg), brand, unit, category and system | Live |
| REQ‑004 | Purchase price history for each item and vendor, over months and years | Live |
| REQ‑005 | The latest purchase rate is picked up automatically when an item is added to a quotation | Live |
| REQ‑006 | Purchase bills update the item and vendor records and the price history | Live |
| REQ‑007 | Vendor list: supplier, category, items supplied, last rates | Live |
| REQ‑008 | Several suppliers per item, with who supplied at what rate | Live |
| REQ‑009 | Last quoted and last sold rate per item, overall and per customer, shown while quoting | Live |
| REQ‑010 | Buying and selling prices kept separate, with a default markup of about 40 to 50% | Live |
| REQ‑011 | Quotation in LBE's format: supply and erection rate and amount per line; Excel export and PDF | Live |
| REQ‑012 | Follow-up date, contact, notes and next follow-up on every quotation | Live |
| REQ‑013 | Quotation status: draft, sent, follow-up, won, lost (with reason), expired | Live |
| REQ‑014 | Customer PO with delivery status per line (pending, in transit, partial, delivered) and expected date | Live (5.4) |
| REQ‑015 | A pop-up at login listing undelivered PO lines | Live (5.2) |
| REQ‑016 | Reminders for lines in transit or to be delivered later | Live |
| REQ‑017 | Extinguisher refill tracking (1-year or 3-year), with reminders before the due date | Live; extended in round 3 (REQ‑059) |
| REQ‑018 | Project cost centre collecting material, purchases and expense vouchers (petrol, lodging) | Live |
| REQ‑019 | Contract value against spend for each project, showing margin and what is still to come | Live |
| REQ‑020 | Split a shared expense across projects, for example 50/50 | Live |
| REQ‑021 | Customer and vendor outstanding, with ageing | Live |
| REQ‑022 | Automatic payment reminder emails to customers from Office 365 | Live; emails go out once the Office 365 mailbox is connected |
| REQ‑023 | Stock held against each order, ready for the distributorship | Live |
| REQ‑024 | Sales to dealers and distributors | Planned for a later phase, as agreed |
| REQ‑025 | Every required entry has an owner, and missing entries show up | Live |
| REQ‑026 | Owner dashboard: pipeline, pending deliveries, receivables, payables, refills due, project margins | Live |
| REQ‑027 | Budget-friendly to build and to run | Live: no AI or per-use charges |
| REQ‑028 | Prices specific to each make or brand | Live |
| REQ‑029 | Sales invoice in LBE's billing format, with payments recorded | Live; waiting on LBE for the invoice format |
| REQ‑030 | Spare parts and refill spares can be quoted and sold | Live |

### Round 2: written follow-up, 26 November 2026

After seeing the first version, LBE asked for more control over pricing and for the rest of the business: purchase orders, returns, AMC, service and profit.

| ID | What LBE asked for | Status |
| --- | --- | --- |
| REQ‑045 | Owner approval of quotations before they are sent: off, only when below minimum margin, or all quotations | Live |
| REQ‑046 | Every quotation line shows its cost, the price date and supplier, and a warning when the price is too old | Live |
| REQ‑047 | Import a consultant's BOQ Excel file and match each line to the item list automatically | Live |
| REQ‑048 | Vendor purchase orders from a customer PO or by hand, printed, and received against the bill | Live |
| REQ‑049 | Customer returns with a GST credit note; returns to vendor with a debit note | Live |
| REQ‑050 | AMC contracts: systems, period, value, billing, scheduled visits, visit reports with checklists, renewal | Live |
| REQ‑051 | Breakdown calls with priority, engineer and response deadline; alert when missed; chargeable calls invoiced | Live |
| REQ‑052 | Advance payments, with a receipt, applied later to invoices | Live |
| REQ‑053 | Net outstanding after credit notes and advances | Live |
| REQ‑054 | Monthly profit and loss, with Excel export | Live |
| REQ‑055 | Profit by order, project, customer and item, buying cost against selling price | Live |
| REQ‑056 | One printable history of everything that happened on a project | Live |

### Round 3: review meeting, 30 November 2026 (Rajagopalan, Sudha)

The problems raised: stock running short when several orders need the same item, not knowing the margin before negotiating, about 10 to 15 days spent working out fire-code requirements per quotation, double entry between the CRM and Tally, and staff not using an earlier system.

| ID | What LBE asked for | Asked by | Status |
| --- | --- | --- | --- |
| REQ‑059 | Refill and HPT reminders emailed to the customer several times before the due date (for example 45, 30, 15 and 2 days), then an expired notice; days set by admin without calling us | Rajagopalan | Live (5.6) |
| REQ‑060 | Warn when open orders need more of an item than stock plus incoming POs, say which order goes short, raise the PO in one click; no reorder levels | Rajagopalan | Live (5.5) |
| REQ‑061 | Estimate on every quotation: cost, margin, lowest acceptable price, maximum discount; recheck today's prices before agreeing a discount | Rajagopalan | Live (5.3) |
| REQ‑062 | A faster app | Rajagopalan | Live |
| REQ‑063 | Daily security check emailed to LBE and Sirah Digital, plus a weekly all clear | Sudha | Live (5.8) |
| REQ‑064 | Purchase advisor: what to buy and which vendor, from price, on-time delivery and history, with the reason; advice only, a person decides | Sudha | Live (5.5) |
| REQ‑065 | Leads from walk-in, phone, Google, referral, existing client, branch and cold call, through quotation and project to payment | Sudha | Live (5.2) |
| REQ‑066 | Live Tally sync instead of CSV export and import | Sudha | Built and tested; waiting on LBE's Tally details |
| REQ‑067 | Site survey questions and NBC 2016 recommendation of the fire systems required, approved by the owner, then a draft quotation | Rajagopalan | Live for residential buildings (5.1); other types as tables are entered |
| REQ‑069 | Building drawings and site photos attached to the survey for the owner to review | Rajagopalan | Ready (v4) |

### Round 4: review meeting, 2 December 2026 (Jagan, Rajagopalan)

| ID | What LBE asked for | Asked by | Status |
| --- | --- | --- | --- |
| REQ‑068 | Tamil Nadu Fire Act rules next to NBC for Tamil Nadu sites; NBC only for other states such as Karnataka | Rajagopalan | Ready (v4); TN rows to be entered |
| REQ‑070 | Training that staff really use: a video and printable study material per role, for current staff and new joiners | Jagan, Rajagopalan | Ready (v4) (5.9) |

Decisions in the same meeting:

- Tally sync is the first priority.
- The fire-code tool can grow over time.
- The website enquiry form will not be linked; enquiries are entered by hand.
- Owner review and approval of each survey was confirmed as the way it should work (5.1).

### Added by Sirah Digital to make the above work

| ID | What was added | Status |
| --- | --- | --- |
| REQ‑031 | Six roles, each seeing only its own screens | Live |
| REQ‑032 | Fifteen automatic checks run every morning and on demand, with no AI cost | Live |
| REQ‑033, 034 | Warnings for prices too old to quote and for lines below minimum margin or below cost | Live |
| REQ‑035 | Quotation validity date, expiry alert and revisions (R1, R2) | Live |
| REQ‑036 | Delivery challans against order lines, partial quantities allowed | Live |
| REQ‑037 | Expense vouchers with approval, and a photo of the bill | Live; bill photo Ready (v4) (5.7) |
| REQ‑038, 039 | Project budget alert; low stock alert where reorder levels are used | Live |
| REQ‑040 | One-time import of LBE's price list | Live; 462 sample prices to replace with real ones |
| REQ‑041 | Record of who created or changed every entry, and when | Live |
| REQ‑042 | Meeting notes with action items | Live |
| REQ‑043 | Customer records: GSTIN, addresses, contacts, credit days, email for reminders | Live |
| REQ‑044 | Office 365 email settings | Waiting on LBE for the mailbox |
| REQ‑057, 058 | Upgrades without losing data; one consistent design on desktop and phone | Live |

## 4. How the fire-system recommendation works

The site team answers set questions about the building: use, height, floors, area, basement, setbacks and power supply. The app then checks these answers against rule tables entered from NBC 2016 and, for Tamil Nadu sites, the Tamil Nadu Fire Act.

- The recommendation is rule-based rather than AI-generated, on purpose. Every line shows the table row it came from, so it can be checked and defended to the fire department.
- Where the tables cannot decide, the app says so and lists the point for the owner to check.
- The owner approves the list as it is, or changes any system with a note. Only then can it become a quotation.
- **Coverage today:** residential buildings (NBC Group A). Industrial and the other building types are added as rows on the rules screen (section 5.1), with no change to the app. We will enter them from the NBC and Tamil Nadu tables; please confirm that the full tables for every building type have been shared.

<div class="page"></div>

## 5. How to use it

Each task below shows the real screens. A red number on a screen matches the step with the same number.

### 5.1 Site survey and fire-system recommendation

> **What you asked for**
> - **REQ‑067 · Rajagopalan, 30 Nov:** the sales team visits a site and answers set questions: occupancy group, area, floors, height, basement, setbacks, LT or HT supply. The system recommends what NBC 2016 and the Tamil Nadu Fire Act require, so the owner only has to say yes or no. Today this takes the owner's time and 10 to 15 days per quotation.
> - **REQ‑068 · Rajagopalan, 2 Dec:** show the Tamil Nadu Fire Act rules together with NBC. Karnataka and other states use NBC only.
> - **REQ‑069 · Rajagopalan, 30 Nov:** keep the building drawing and site photos with the survey.
> - **2 Dec:** the team answers and sends the survey; the owner reviews it, changes anything needed, and approves.
>
> **What it does now:** a five-step survey on phone or desktop, a recommendation that names the NBC (and TN) row behind each system, owner approval with changes and a note, and a draft quotation in one click.

<!-- help: site-surveys-fill -->

<!-- help: site-surveys-read -->

<!-- help: site-surveys-send -->

<!-- help: site-surveys-approve -->

<!-- help: site-surveys-quote -->

<!-- help: site-surveys-rules -->

### 5.2 Daily start and leads

> **What you asked for**
> - **REQ‑015 · Kickoff, 20 Nov:** a pop-up at login listing what is pending, so undelivered PO lines are not forgotten.
> - **REQ‑065 · Sudha, 30 Nov:** capture every enquiry (walk-in, phone, Google, existing client, Chennai branch, cold call) and follow it through quotation, negotiation, approval, project, delivery and payment to closure.
> - **2 Dec:** the website form need not be linked; enquiries are entered by hand.
>
> **What it does now:** a morning summary for each person, and a lead saved in under a minute with its follow-up set for the next day.

<!-- help: home-morning-summary -->

<!-- help: leads-capture-walk-in -->

### 5.3 Quotation, estimate and margin

> **What you asked for**
> - **REQ‑001, 002, 005 · Kickoff, 20 Nov:** quotations from a standard BOQ for each system, only lines with a quantity, and the latest purchase price picked up automatically. Staff were checking every supplier price by hand.
> - **REQ‑061 · Rajagopalan, 30 Nov:** with every quotation, a project estimate showing total cost and margin before negotiating. When the customer decides a month later, recheck today's prices; a 2 to 4% change in pipe price decides the discount.
>
> **What it does now:** a quotation starts from a template, priced on the latest buying rate. Its Estimate tab shows cost, margin, the lowest price you can accept and the effect of any discount.

<!-- help: boq-quote-from-template -->

<!-- help: quotations-estimate-negotiate -->

### 5.4 Customer orders

> **What you asked for**
> - **REQ‑014, 015, 016 · Kickoff, 20 Nov:** track every line of a customer PO until it is delivered, with reminders for pending and in-transit lines. Undelivered lines were being forgotten.
>
> **What it does now:** a won quotation becomes an order in one step, and each line carries its own delivery status and expected date.

<!-- help: orders-new-from-quote -->

### 5.5 Purchase advisor: what will run short and who to buy from

> **What you asked for**
> - **REQ‑060 · Rajagopalan, 30 Nov:** "I have 3 NRVs, 3 orders need 4." Warn when the second or third order makes an item short, so purchase is raised in time. No reorder levels: the aim is to keep little stock.
> - **REQ‑064 · Sudha, 30 Nov:** suggest how much to buy and which vendor to call, from past price, cost and on-time delivery, instead of asking each time. Suggestions only; a person decides.
>
> **What it does now:** a "What to buy" screen lists items that open orders will run short of, oldest order first, names the best vendor with the reason, and opens a PO already filled in.

<!-- help: advisor-short-now -->

<!-- help: advisor-raise-po -->

### 5.6 Refill reminders

> **What you asked for**
> - **REQ‑017 · Kickoff, 20 Nov:** track extinguisher refill dates and remind before they are due.
> - **REQ‑059 · Rajagopalan, 30 Nov:** remind several times before the due date (for example 45, 30, 15 and 2 days), then flag it as expired. Email the customer automatically. The admin changes the days without calling us.
>
> **What it does now:** the reminder days are a setting on the Automation screen, and customers are emailed on each of those days.

<!-- help: refill-reminders-change-days -->

### 5.7 Payments and site expenses

> **What you asked for**
> - **REQ‑021, 022 · Kickoff, 20 Nov:** customer and vendor outstanding, and automatic reminder emails to customers from Office 365.
> - **REQ‑018 · Kickoff, 20 Nov:** site expenses such as petrol and lodging collected into the project's cost.
> - **REQ‑037 · added by Sirah Digital:** a photo of the bill on each voucher, so accounts can check it before approving.
>
> **What it does now:** a reminder is one click, with every past reminder listed. Site staff enter a voucher on the phone with a photo of the bill, and accounts approve it into the project cost.

<!-- help: billing-send-reminder -->

<!-- help: expenses-submit-voucher -->

<!-- help: expenses-review-one -->

<!-- help: expenses-approve -->

### 5.8 Security check and Tally

> **What you asked for**
> - **REQ‑063 · Sudha, 30 Nov:** tell us if anything is exposed. A daily security check emailed to LBE and Sirah Digital.
> - **REQ‑066 · Sudha, 30 Nov:** live Tally sync instead of CSV export and import, which was being missed so the data drifted. **2 Dec, Jagan:** Tally is the first priority.
>
> **What it does now:** a Security screen with each morning's result and what to do, and a Tally screen that sends new records and brings back receipts. Tally runs against a test copy until LBE's Tally details arrive.

<!-- help: security-read-results -->

<!-- help: tally-sync-now -->

### 5.9 Training videos and SOPs

> **What you asked for**
> - **REQ‑070 · Jagan, 2 Dec:** real training that staff use, not two days on paper. Most staff have no technical background, and accounts know only Tally.
> - **Rajagopalan, 2 Dec:** study material that new joiners can learn from without help.
>
> **What it does now:** step-by-step help on every screen, one video per role, and a printable SOP per role.

Every screen has a Help button that walks through its tasks step by step, about 280 tasks in all. The Help page also has one short video per role, and each role's guide prints or saves as a PDF to use as an SOP for new joiners.

<!-- videos -->

## 6. What we need from LBE

| Item | Why it is needed | From |
| --- | --- | --- |
| The 9 Tally details and the connection setting (checklist already shared) | To switch Tally sync from test to live | Accounts, with the Tally partner |
| Confirmation of the full NBC and Tamil Nadu Fire Act tables for every building type | To add industrial and the other building types to the recommendation | Rajagopalan |
| Approved invoice format | To print invoices in LBE's layout | Accounts |
| Office 365 mailbox details for sending | Until then, reminder emails are recorded but not sent | LBE |
| Current price list | To replace the 462 sample prices used for the demo | Purchase |
| Hosting choice: Vercel Pro or a private server, and whether data must stay in India | Needed for commercial use | Owner |
| Dates for the two-day on-site training | To train each role on its own work | Owner |
