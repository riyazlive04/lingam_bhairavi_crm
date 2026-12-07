# Linga Bhairavi CRM: project report and how-to guide

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 7 December 2026

## 1. Summary

The Linga Bhairavi CRM is one web app that runs the business from the first enquiry to the yearly maintenance contract. It works in any browser, on a desktop in the office or on a phone at site, with nothing to install.

- **Version 3 is live** since 1 December 2026. It covers everything asked for in the meetings on 20 and 30 November.
- **Version 4 is ready** and goes live after a final review. It adds what was asked on 2 December: Tamil Nadu fire rules beside NBC, drawings and photos on site surveys, training videos and printable SOPs, bill photos on expense vouchers, and the Tally connection checklist.
- **What is left needs information from LBE:** mainly the Tally details, the remaining fire-rule tables and the invoice format (section 6).

This report records what was asked in each meeting and what was delivered (sections 2 to 4). It then shows how to use the main features, step by step, with real screens from the app (section 5).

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

## 3. What was asked, and what was delivered

### Meeting 1: kickoff, 20 November 2026

| What LBE asked for | Delivered |
| --- | --- |
| Quotations from a standard BOQ for each system, showing only lines with a quantity | Yes: BOQ templates, and import of a customer's Excel BOQ |
| Latest purchase price picked up automatically, with price history; buying and selling prices kept apart | Yes: price history per vendor; stale-price alerts |
| Follow-up and conversion tracking for quotations | Yes: follow-up dates, reminders, won/lost tracking |
| Every line of a customer PO tracked until delivered, with a reminder for pending items | Yes: line-by-line delivery and a morning summary |
| Extinguisher refill reminders | Yes: made configurable after meeting 2 |
| Project cost centres: spend against contract value | Yes: project budgets, costs and profit |
| Customer and vendor outstanding with reminder emails (Office 365) | Yes: ageing and reminder emails. Waiting for the Office 365 mailbox details |
| Sales to dealers and distributors (future distributorship) | Planned for a later phase, as agreed |

### Meeting 2: review, 30 November 2026

| What LBE asked for | Delivered |
| --- | --- |
| Refill reminders several times before the due date (for example 45, 30, 15 and 2 days), emailed to the customer, days changeable by admin | Yes (section 5.6) |
| Warn when a second or third order makes an item short, without reorder levels | Yes: purchase advisor (section 5.5) |
| Purchase advisor: what to buy and which vendor, from past price and delivery | Yes (section 5.5) |
| Estimate and margin before negotiating; recheck today's prices later | Yes (section 5.3) |
| Lead capture from first enquiry to closed project | Yes (section 5.2) |
| Live Tally sync instead of CSV | Built and tested; going live once the Tally details arrive (section 6) |
| NBC 2016 fire-system recommendation from set site questions | Yes, for residential buildings; other building types as tables are entered (section 4) |
| Daily security check emailed to LBE and Sirah Digital | Yes (section 5.8) |
| A faster app | Done |

### Meeting 3: review, 2 December 2026

| What LBE asked for | Delivered |
| --- | --- |
| Tally sync is the top priority | Connection checklist sent. Waiting for the 9 Tally details and the connection setting from LBE's Tally partner |
| Tamil Nadu Fire Act rules next to NBC; NBC only for other states such as Karnataka | Yes: both shown, owner picks where they differ. TN rule rows to be entered |
| Team answers the survey, sends it, owner reviews, changes if needed and approves | Yes (section 5.1) |
| Training that staff really use: study material and video for staff and new joiners | Yes: one video and one printable SOP per role (section 5.9). Two-day on-site training to be scheduled |
| Website enquiry form linked to the CRM | Not needed: enquiries entered by hand, as agreed |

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

<!-- help: site-surveys-fill -->

<!-- help: site-surveys-read -->

<!-- help: site-surveys-send -->

<!-- help: site-surveys-approve -->

<!-- help: site-surveys-quote -->

<!-- help: site-surveys-rules -->

### 5.2 Daily start and leads

<!-- help: home-morning-summary -->

<!-- help: leads-capture-walk-in -->

### 5.3 Quotation, estimate and margin

<!-- help: boq-quote-from-template -->

<!-- help: quotations-estimate-negotiate -->

### 5.4 Customer orders

<!-- help: orders-new-from-quote -->

### 5.5 Purchase advisor: what will run short and who to buy from

<!-- help: advisor-short-now -->

<!-- help: advisor-raise-po -->

### 5.6 Refill reminders

<!-- help: refill-reminders-change-days -->

### 5.7 Payments and site expenses

<!-- help: billing-send-reminder -->

<!-- help: expenses-submit-voucher -->

<!-- help: expenses-review-one -->

<!-- help: expenses-approve -->

### 5.8 Security check and Tally

<!-- help: security-read-results -->

<!-- help: tally-sync-now -->

### 5.9 Training videos and SOPs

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
