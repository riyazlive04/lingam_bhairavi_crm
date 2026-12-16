# Linga Bhairavi CRM: what's built and how to use it

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 11 December 2026

This guide covers every screen in the CRM: what it is for, who uses it, how to use it step by step, and what happens behind the screen. It follows the order of the menu on the left. The screenshots show **demo data** (made-up customers and prices), not your real records.

**Open the CRM:** https://lingam.sirahagents.com on a laptop or phone.

## 1. What's built

| Area | What it does for you | Status |
| --- | --- | --- |
| Home dashboard | Today's work, sales, money and operations on one page; a "Start my day" summary at login | Live |
| New-joiner welcome | A role video, a page tour and the printable SOP at first login | Live |
| Leads | Every enquiry (walk-in, phone, Google, referral, branch, cold call) through to the order | Live |
| Website enquiries | Enquiries from your website form become leads on their own | Built, waiting for your input: access to your website |
| Site survey & NBC | Survey at the building, systems required from the NBC rule table, owner approval | Live. NBC rules are loaded for group A (residential) only; groups B to J are awaited from you |
| Tamil Nadu fire rules (TNFRS) | TN Fire Service rules shown next to NBC for Tamil Nadu buildings | Built, waiting for your input: owner approval of the 61 rows |
| AI second opinion | AI reads a survey and lists points to re-check (advisory only) | Built, waiting for your input: an AI account (API key) |
| Fire licence Form 3 | Form 3 (Appendix III) filled from the survey, ready to print and sign | Live |
| Quotations, BOQ templates, Import BOQ | Quotes from standard BOQs or a consultant's Excel; owner approval below margin | Live |
| Estimate tab | Cost, margin, how far you can negotiate, re-check today's prices | Live |
| Follow-ups, Customers | Call tracker and one page per customer | Live |
| Orders & delivery, Returns | Part deliveries, challans, late-line alerts, credit and debit notes | Live |
| Stock shortfall warning | Warns on quotes and orders when stock will run short | Live |
| What to buy | Items short now, coming up and for 3 months; best vendor | Live |
| Purchase orders | Vendor POs with vendor documents (quote, challan, certificates) | Live |
| Purchase invoices, Vendors, Item & price master, Stock | Supplier bills update prices and stock; price history | Live |
| Billing, Advances, Reports & profit | Invoices, receivables, payables, ageing, P&L | Live |
| Tally sync | Sends invoices, bills and payments to Tally; brings receipts back; preview and backup | Built, waiting for your input: the 9 Tally details. Runs on a practice Tally (demo mode) until then |
| Email outbox | Payment and refill reminder emails | Live. Emails are only logged until your Office 365 mailbox is connected |
| Projects, Expenses | Project cost centres, expense vouchers with bill photos | Live |
| AMC, Service calls, Refills | Contracts and visits, breakdown calls, refill reminders 45/30/15/2 days before | Live |
| Alerts and automation agents | Fifteen morning checks that turn into alerts | Live |
| Security checks | Daily check, daily summary email, weekly all-clear | Live |
| Meeting notes, Settings & users, Help | Notes with history, users and roles, audit log, videos and SOPs | Live |

## 2. What you asked for on 2 December, and where it stands

In the review meeting on 2 December 2026, Jagan, Rajagopal and Ma'am asked for the items below. The table shows each one, what we built, whether it is ready, and where to read how to use it in this guide. "Time" is the point in the meeting recording where it was discussed.

**Status key:** **Ready**: built and tested, you can use it now. **Ready, waiting for you**: built and tested, but it needs something from your side before it works on your real data. **Your action**: something only your team can do.

| # | Time | Asked by | What you asked for | What we built | Status | Read more |
|---|---|---|---|---|---|---|
| 1 | 00:01 | Jagan (earlier ask) | Refill reminders before the due date, and notices after it | Reminders 45, 30, 15 and 2 days before the due date, then overdue notices a week apart (3 by default, up to 8). HPT dates work the same way. | Ready | 11. Service, Refills |
| 2 | 00:22 | Jagan (earlier ask) | Warn when stock will run short, on quotes and orders. Example: 10 in stock and 15 asked, so the 4th customer is short | A shortfall warning on quotations and orders. Stock is given to the oldest order first, so each order shows exactly how many are covered. | Ready | 7. Deliver, Stock shortfall warning |
| 3 | 01:02 | Jagan (earlier ask) | Raise the vendor PO in one click | "Raise PO with (best vendor) for (short quantity)" opens a ready-filled purchase order; one more click saves it. | Ready | 7. Deliver, one-click PO |
| 4 | 01:12 | Jagan | An estimate under each quotation: what we quoted against actual cost, and how much discount we can give | An Estimate tab with the cost breakdown and margin, "How far you can negotiate", "Re-check today's prices", and estimated against actual once the job is won. | Ready | 6. Sell, Estimate tab |
| 5 | 02:44 | Jagan | The app was slow | Pages were optimised and show a loading outline while they open. | Ready | (no screen) |
| 6 | 02:45 | Ma'am | A security check every day emailed to her, a weekly all-clear, and a Security page to run it by hand | A daily check with a summary email every day (setting "Email a summary every day", on), a weekly all-clear, an instant email if a problem is found, and "Run check now" on the Security page. | Ready | 13. Admin, Security checks |
| 7 | 03:13, 14:20 | Jagan, Ma'am | A purchase advisor: which vendor to buy from, each vendor's price and on-time record, and what to stock for the next 3 months, without asking the owner each time. To be shown to Ma'am | "What to buy": items short now, items coming up, a 3-month buying plan from your own purchase history, and vendors ranked on price, on-time delivery and recent use. | Ready | 8. Buy, What to buy |
| 8 | 03:59, 04:38 | Jagan | Capture every enquiry (walk-in, phone, Google). Jagan: "we will enter them by hand for now; we host our own website" | Leads with all these sources, and a secure website link ready for your web team. | Ready (by hand). Website link waiting for you | 6. Sell, Leads |
| 9 | 05:51, 14:58, 25:56 | Jagan | Tally sync first. "Tally is the main one; it is a must" | Customers, vendors, invoices, bills, credit and debit notes, receipts and payments go to Tally every morning at 8 AM and on "Sync now". Receipts entered in Tally come back. | Ready, waiting for you (runs on a practice Tally until we get your 9 details) | 9. Money, Tally sync |
| 10 | 26:15 | Jagan | Tally data is sensitive: back up before every operation and keep it safe | "Preview sync" shows what would change and sends nothing. Every real sync takes a backup first, and stops if the backup fails. Each run's backup can be downloaded. | Ready | 9. Money, Tally sync |
| 11 | 26:48 | Jagan | "Everything entered here should show up in Tally" | Sales, purchases, returns, receipts and payments go to Tally. Expenses, stock movements and cancellations do not yet; your accounts team enters those in Tally for now. | Partly ready | 9. Money, Tally sync |
| 12 | 06:43 | Jagan | When a building plan comes in, tell us its category and what is needed | The site survey takes the plan's figures (use, height, floors, area, road) and gives the category and the systems needed from the rule table. The CRM does not read the drawing itself; the engineer types the figures in. | Ready | 6. Sell, Site survey & NBC |
| 13 | 07:47 | Jagan | Use the NBC rules, the TN Fire Act and the Form 3 he sent | **TN Fire Act:** all 61 rows from your document are loaded, waiting for your approval. **Form 3:** built from your sample (Appendix III), filled from the survey, ready to print. **NBC:** group A (residential) is loaded; groups B to J are waiting for the NBC pages. | Ready, waiting for you (TN approval, NBC pages) | 6. Sell, Form 3; 13. Admin, NBC rule table |
| 14 | 08:37 to 11:03 | Jagan | From the lead, the team fills a site survey and sends it; the owner approves it as it is, or changes it and approves | "Start site survey" from the lead, 5 steps, "Send for owner approval". The owner gets an alert and an email, then picks "Approve as recommended" or "Change and approve". | Ready | 6. Sell, Owner approval |
| 15 | 09:33 | Jagan | AI to cut the owner's checking work | The rule table decides what is required. On request, the AI gives a second opinion: answers worth re-measuring and site risks. It never changes what is required. | Ready, waiting for you (needs an AI account) | 6. Sell, AI second opinion |
| 16 | 11:11 | Jagan | Tamil Nadu buildings need the TN Fire Act as well as NBC; other states such as Karnataka need NBC only | Each survey has a state. Tamil Nadu surveys show the TN rules next to NBC, and where they differ the owner decides. Other states use NBC only. | Ready, waiting for you (approve the TN rows) | 6. Sell, Recommendation and Tamil Nadu rules |
| 17 | 12:20 | Jagan | Jagan will test 20 to 30 real cases | The survey, recommendation and Form 3 are ready for this test. | Your action | 6. Sell, Site survey & NBC |
| 18 | 15:33, 25:56 | Jagan | "Plan both and tell me how": the AI agents (price negotiation and full NBC recommendation) | A written plan: what each agent does, phases, running cost and the decisions you need to make. | Plan ready for your decision | Separate document: AI agents proposal |
| 19 | 17:28 to 24:49 | Jagan, Rajagopal | Send the Tally details list and the steps to turn on Tally's connection, so Rajagopal can arrange them with Vinayagam | The "Connecting your CRM to Tally" PDF (9 details and the setup steps) was sent. The same steps are in the CRM under Tally sync, How to connect. | Your action (send the 9 details) | 9. Money, Tally: How to connect |
| 20 | 27:48 | Jagan | Proper training that staff actually use, not a "2 days and done". Staff are not technical | Step-by-step guides for each role, this illustrated guide, a "?" help button on every screen and "Show me on this page" tours. Training sessions with your team are to be scheduled. | Ready (sessions to be booked) | 13. Admin, Help and training |
| 21 | 28:26 | Rajagopal | Study material | A printable guide (SOP) for each role in Help, updated for this version. | Ready | 13. Admin, Help and training |
| 22 | 28:31 | Jagan | Training videos, reusable without calling us each time | A short video for each role in Help, downloadable to share with staff. | Ready | 13. Admin, Help and training |
| 23 | 28:54 | Jagan | New joiners should get up to speed quickly | A welcome at first login with the role's video, a page tour and the printable guide. "Replay the welcome" is in Help. | Ready | 5. Getting started, The welcome for new joiners |
| 24 | 29:15 | Jagan | See it live quickly | The CRM is live at https://lingam.sirahagents.com. Moving to your real data and live Tally follows the items in section 14. | Ready, waiting for you | 14. What we need from you |
| 25 | 27:16 | Jagan | A similar CRM for a small team in Canada, later | Noted for after this project. | Later | (none) |

**In short:** 25 requests in all:
- **14 are ready** to use now.
- **6 are built** and need something from your side: the Tally details, website access, the NBC pages, approval of the TN rows, an AI account, and moving to your real data.
- **1 is partly done:** sending expenses, stock movements and cancellations to Tally.
- **2 are actions for your team:** the 20 to 30 test cases and the Tally details.
- **1 plan** is waiting for your decision: the AI agents.
- **1 is for later:** the Canada CRM.

## 3. Who can do what

Each person logs in with their own email. The menu shows only the screens their role can open. "See" means read only; "Change" means they can add and edit.

| Screen | Owner / Admin | Sales | Purchase | Accounts | Site Engineer | Store |
| --- | --- | --- | --- | --- | --- | --- |
| Home, Alerts, Item & price master, Expenses | Change | See (expenses: add) | See (items: change) | See (expenses: add) | See (expenses: add) | See (expenses: add) |
| Leads | Change | Change | – | See | – | – |
| Site survey & NBC, Form 3 | Change | Change | – | – | Change | – |
| NBC rule table, activate TNFRS | Change | – | – | – | – | – |
| Quotations, Import BOQ | Change | Change | See | See | – | – |
| BOQ templates | Change | Change | See | – | – | – |
| Follow-ups | Change | Change | – | – | – | – |
| Customers | Change | Change | – | Change | See | – |
| Orders & delivery | Change | Change | See | See | See | Change |
| Returns | Change | Change | Change | Change | – | Change |
| What to buy | Change | See | Change | – | – | See |
| Purchase orders | Change | See | Change | See | – | See |
| Purchase invoices | Change | – | Change | Change | – | See |
| Vendors | Change | – | Change | See | – | – |
| Stock | Change | See | See | – | See | Change |
| Billing, Advances, Email outbox | Change | – | – | Change | – | – |
| Reports & profit | Change | – | – | See | – | – |
| Tally sync | Change | – | – | Change | – | – |
| Projects | Change | See | See | See | Change | – |
| AMC, Service calls, Refills | Change | Change | – | See | Change | – |
| Meeting notes | Change | See | – | – | – | – |
| Security checks, Settings & users | Change | – | – | – | – | – |

- **Buying prices and margins** are shown to Owner, Sales, Purchase and Accounts. Site Engineers and Store never see them.
- **Approving expense vouchers:** Owner and Accounts.
- Every change is recorded in the **Audit log** with who, what and when.

## 4. Daily routine by role

| Role | Every morning |
| --- | --- |
| Owner | Read the **Start my day** summary. On **Home**, check **Awaiting your approval**. Open **Site survey & NBC**, tile **Awaiting owner**. Clear **Alerts**. |
| Sales | **Follow-ups** due today. New **Leads**. Send quotes; mark won quotes with **Mark won and create order**. |
| Purchase | **What to buy**, tab **Short now**. Raise POs. Enter supplier bills in **Purchase invoices** the day they arrive. |
| Accounts | **Billing & outstanding**: record payments, raise invoices for delivered orders. Approve **Expenses**. Check **Tally sync** ran. |
| Site Engineer | Add expense vouchers with a bill photo. Fill site surveys and Form 3 at the building. AMC visits and service calls. |
| Store | The pop-up lists undelivered PO lines. **Record delivery** on each order as material goes out. |

## 5. Getting started

### Logging in and "Start my day"

**What it is:** a summary that opens after you log in, listing what needs you today.

**Who uses it:** everyone; each role sees its own list.

**How to use it**
1. Open the CRM and log in with your email and password.
2. Read the summary: customer PO lines still to deliver (most overdue first), follow-ups due, refills due and similar.
3. Click **View all** on a list to open it, or click **Start my day** to go to Home.

**How it works:** the lists come from the morning automation checks. It opens once per login.

<!-- shots: user-guide-shots/home-start-my-day.jpg = The "Start my day" summary after login -->

### The welcome for new joiners

**What it is:** a short welcome the first time a person logs in, so a new joiner can learn their job without someone sitting with them.

**Who uses it:** every new user.

**How to use it**
1. After **Start my day**, the welcome opens.
2. **1. Watch your training video**: a 4 to 6 minute video for your role, with captions.
3. **2. Show me on this page**: a guided tour of the screen you are on.
4. **3. Open your guide**: the printable SOP for your role.
5. Click **Start** when done, or **Later** to see it next time.

**How it works:** it remembers per person and per browser. To see it again, open **Help** and click **Replay the welcome**.

<!-- shots: user-guide-shots/home-welcome.jpg = The welcome window for a new user -->

### Home dashboard

**What it is:** your whole business on one page.

**Who uses it:** everyone. The Owner sees all tiles; other roles see their own.

**How to use it**
1. **Today's focus**: **Awaiting your approval** (quotes waiting for the owner), **Follow-ups due**, **AMC visits this week**, **PO lines to deliver**. Click a tile to open the list behind it.
2. **Sales**: **Open pipeline**, **Quoted this month** with win rate, last month's invoiced sales.
3. **Money**: **Profit this month**, **Receivables** (net of credit notes and advances), **Payables due in 7 days**.
4. **Operations**: refills due, active projects, prices to confirm, low stock.
5. **Needs your attention** lists the most important open alerts.
6. Use **New** (top bar) for quick actions, and **Search or jump to…** (Ctrl K) to find any record.

**How it works:** figures are calculated live from what your team enters. The red bell at the top right counts open alerts.

<!-- shots: user-guide-shots/home-dashboard.jpg = Owner's Home page | user-guide-shots/home-dashboard-2.jpg = Further down: operations and "Needs your attention" -->

### Alerts bell and Alerts

**What it is:** one list of everything the system found that needs action.

**Who uses it:** everyone sees alerts for their work; the Owner sees all.

**How to use it**
1. Click the bell at the top right, or open **Alerts** under **Automation**.
2. Open an alert, act on it, then mark it done, snooze it or reopen it.

**How it works:** fifteen automation agents check the data every morning (see section 12). New in this version: when a site survey is sent for approval, the Owner gets an alert **Site survey … waiting for your approval** and an email; approving the survey closes the alert.

<!-- shots: user-guide-shots/alerts.jpg = Alerts list (open it from the bell or "View alerts") -->

## 6. Sell

### Leads

**What it is:** every enquiry, from first call to won project.

**Who uses it:** Sales and Owner; Accounts can see.

**How to use it**
1. Open **Leads** and click **New lead**.
2. Fill **Name**, **Phone** or **Email**, **Company or building**, **City**, **Source** (walk-in, phone, Google, referral, branch, cold call), **Requirement**, **Estimated value (₹)** and **Next follow-up**. Save.
3. Open a lead to use **Log a call**, **Call** or **WhatsApp**, change status, **Start site survey** or **Open quotation**.
4. If it does not work out, click **Mark lead lost** and say why.

**How it works:** the tiles show new leads this week, follow-ups due, conversion and the best source in the last 90 days. A lead's status moves on its own when its quotation is sent, won or lost. If two leads share a phone number, the lead page warns you.

**Website enquiries:** your website form can send enquiries straight in as new leads (source "website"). Sales then sets the owner and follow-up date. This needs your web team to add one connection; the instructions are ready for them.

<!-- shots: user-guide-shots/leads-list.jpg = Leads with source, owner and next follow-up | user-guide-shots/lead-detail.jpg = A lead with its activity and next steps -->

### Site survey & NBC

**What it is:** questions answered at the building, checked against the NBC rule table, and confirmed by the owner. It works out which fire protection systems the building needs.

**Who uses it:** Sales and Site Engineers fill it; the Owner approves.

**How to use it**
1. From a lead click **Start site survey**, or open **Site survey & NBC** and click **New site survey**.
2. Go through the five steps: **Client and site**, **Occupancy**, **Building**, **Access and power**, **Notes and check**. Height and areas can be typed in feet or metres.
3. Click **Save and see recommendation**.
4. Add drawings and photos with **Add drawings or photos** (PDF or photo, up to 4 MB each).
5. Click **Send for owner approval**.

**How it works**
- Each system (extinguishers, hose reel, wet riser, down comer, yard hydrant, sprinklers, alarm, detection, pumps and tanks) is marked **Required** or **Not required** from the matching row of the rule table.
- **Clear** means one row fits exactly. **Owner review** means no row fits or a note needs checking, and the owner decides.
- The rule table comes only from your documents. Nothing is guessed.
- NBC rules are loaded for **group A (residential)** only. Industrial (G), business and other groups fall to **Owner review** until you send the NBC pages for groups B to J.
- If the rule table changes after a survey is saved, the survey says so. Click **Check again**.

<!-- shots: user-guide-shots/survey-list.jpg = Surveys, with the "Awaiting owner" tile | user-guide-shots/survey-new.jpg = A new survey: step 1 of 5 -->

### The recommendation and Tamil Nadu rules

**What you see on a survey**
- **Fire protection systems required**: each system with Required or Not required, and any NBC note to check.
- For a **Tamil Nadu** building, a second card shows the **TNFRS** (Tamil Nadu Fire & Rescue Services) rows next to NBC. Where the two differ, the owner picks. For Karnataka and other states, only NBC is used.
- **Survey answers** on the right, and **Checks for the owner** listing anything to confirm.

**How it works:** the 61 TNFRS rows were taken from your document "Requirements of Fire Safety Installations" with the page number of each. They stay off until the Owner approves them (see section 13, NBC rule table).

<!-- shots: user-guide-shots/survey-1-top.jpg = A survey: systems required and survey answers | user-guide-shots/survey-1-checks.jpg = Checks for the owner -->

### Owner approval

**Who uses it:** Owner only.

**How to use it**
1. Open **Site survey & NBC** and click the tile **Awaiting owner**. You also get an alert and an email.
2. Open the survey and read the systems, the TNFRS card (Tamil Nadu), **Checks for the owner** and the drawings.
3. In **Owner decision**:
   - If you agree, click **Approve as recommended**.
   - To change a system, set it to **Required** or **Not required**, write a note and click **Change and approve**.
4. Sales can then click **Create draft quotation**. **Print for client** gives a printed copy.

To change an approved survey, open the **…** menu and click **Reopen**, then **Yes, reopen**.

<!-- shots: user-guide-shots/survey-1-decision.jpg = Owner decision: approve as is, or change and approve | user-guide-shots/survey-2-top.jpg = An approved survey -->

### AI second opinion (advisory only)

**What it is:** an AI reads the survey answers and the rule result, and lists answers worth measuring again and site risks the table does not cover.

**Who uses it:** Owner, Sales, Site Engineer.

**How to use it**
1. On a survey, in the card **AI second opinion**, click **Get AI opinion**. It takes up to a minute.
2. Read the summary and the points, and check them at the site.
3. If the answers change, the card says **Out of date**. Click **Ask again**.

**How it works:** the AI **never** decides Required or Not required; only the rule table and the owner do. It needs an AI account, billed per use. Until it is set up the card says it is not set up.

<!-- shots: user-guide-shots/survey-1-ai.jpg = The AI second opinion card -->

### Fire licence application (Form 3)

**What it is:** the Fire Licence application, Form 3 (Appendix III, "Form of application for applying fire license", Section 13), filled from the survey in the same layout as the sample you sent.

**Who uses it:** Site Engineer, Sales and Owner.

**How to use it**
1. On a survey, click **Fire licence (Form 3)**.
2. These rows are already filled from the CRM: premises and address, firm name, owner, nature of business (from the occupancy), number of floors and basements with height and area, road width, installed equipment (the systems approved or recommended), fire detection and water tanks.
3. Click **Edit details** and type what only the site or the client's papers can answer: fire resistance, walls, emergency doors, windows, verandahs, floors, ceiling, roof, staircases, buildings within 20 m, access for fire engines, nearest hydrant, the four boundaries (North, South, East, West), telephone, fire station, police and watchman.
4. Click **Save Form 3**.
5. Click **Print or save PDF**. The building owner signs it and files it with the Divisional Officer, Fire & Rescue Services.

**How it works:** it is addressed to **Krishnagiri Division, Krishnagiri** by default; change **Division** for other districts. A row you type over keeps your text even if the survey is edited later; clear it to go back to the survey's answer. Rows nobody typed follow the survey.

<!-- shots: user-guide-shots/form3-view.jpg = Form 3 ready to print | user-guide-shots/form3-edit.jpg = Edit details: type the rows the site can answer -->

<!-- shots: user-guide-shots/form3-view-2.jpg = Form 3, rows 5 to 9: observation, communication, equipment, detection and water -->

### Quotations and BOQ templates

**What it is:** quotations built from your standard BOQ templates, priced from the item master.

**Who uses it:** Sales and Owner; Purchase and Accounts can see.

**How to use it**
1. Open **Quotations** and click **New quotation**.
2. Pick the customer and a **BOQ template**, set markup and validity.
3. Type quantities. Only lines with a quantity are saved. Use **Add lines** for extra items.
4. Click **Save quotation**. Below your minimum margin, or with a ₹0.00 line, the quote goes to the Owner for approval before it can be sent.
5. Use **Email**, **Print** or **Download Excel** (LBE format; costs and margins are never printed). Click **Mark as sent** once the customer has it; this books the first follow-up.
6. When the customer orders, click **Mark won and create order** and enter the customer PO number and date. If lost, click **Mark lost**.

**How it works:** each line shows its cost, the date of that price, the supplier and a **Stale** badge when the price is old. A revision creates -R1, -R2 and so on. **BOQ templates** (menu) holds your standard lists.

<!-- shots: user-guide-shots/quotations-list.jpg = Quotations with status | user-guide-shots/quote-detail.jpg = A quotation -->

<!-- shots: user-guide-shots/quote-new.jpg = New quotation from a BOQ template: type quantities -->

### Estimate tab: cost, margin and discount

**What it is:** an internal page on each quotation showing what the job costs you and how far you can negotiate. Never printed or sent.

**Who uses it:** Owner, Sales, Purchase, Accounts.

**How to use it**
1. Open a quotation and click the **Estimate** tab.
2. **Project estimate**: the cost before GST and the margin.
3. **How far you can negotiate**: type the discount the client asks for; it shows the lowest price that still keeps your minimum margin.
4. When a customer comes back after some weeks, click **Re-check today's prices**. It compares the quote's costs with the latest purchase prices (pipe moves the most).
5. To use today's costs, click **Update quote costs to today's prices**, then **Yes, update costs**. Selling prices do not change; if the margin drops below the minimum, the quote needs approval again.

**How it works:** once the order is won, **Estimated vs actual** compares the estimate with real purchases and expenses.

<!-- shots: user-guide-shots/quote-estimate.jpg = Estimate tab | user-guide-shots/quote-negotiate.jpg = How far you can negotiate -->

### Import BOQ

**What it is:** turns a consultant's BOQ Excel into a quotation.

**Who uses it:** Sales and Owner.

**How to use it**
1. Open **Import BOQ** and upload the Excel file.
2. Check each row's matched item; fix any wrong match.
3. Create the quotation.

**How it works:** each row is matched to your item master by description and size; you confirm before anything is saved.

<!-- shots: user-guide-shots/boq-import.jpg = Import a consultant's BOQ | user-guide-shots/boq-templates.jpg = BOQ templates -->

### Follow-ups and Customers

**Follow-ups:** overdue, today and next-7-days lists with contact, value, last call and next date. Click **Log a call**, write the outcome and set the next date.

**Customers:** one page per customer with quotations, orders, invoices, dues (net of credit notes and advances) and their extinguishers.

**Who uses it:** Sales and Owner; Accounts for customers.

<!-- shots: user-guide-shots/follow-ups.jpg = Follow-up tracker | user-guide-shots/customer-detail.jpg = A customer page -->

## 7. Deliver

### Orders & delivery

**What it is:** each customer order line with ordered, delivered and pending quantities.

**Who uses it:** Store and Sales change it; others can see.

**How to use it**
1. Open **Orders & delivery** and the order.
2. Click **Record delivery**. Pending quantities are filled in; change them for a part delivery.
3. Enter **Challan date**, **Vehicle no.** and **Received by**. Save and print the challan.
4. If an item is coming later, set the line to **In transit** with an **Expected date**.

**How it works:** lines move from Pending to Partial to Delivered. A late line turns red and raises an alert. When everything is delivered, the order is ready to invoice for Accounts.

<!-- shots: user-guide-shots/orders-list.jpg = Orders | user-guide-shots/order-detail.jpg = An order: delivery status of each line -->

### Stock shortfall warning and one-click PO

**What it is:** a warning on quotations and orders when stock will not cover them.

**How it works**
- Stock goes to the **oldest order first**. Example: with 10 in stock and orders of 5, 3, 2 and 5, the first three are covered and the fourth shows short by 5.
- On a quotation: **If this quote is won, … items will be short**, counted after all open orders.
- On an order: **… items on this order will be short**.
- Click **See what to buy**, or the red link (**Raise PO for N** on a quotation, **Raise PO with (vendor) for N** on an order) to open a new vendor PO with the best vendor and the short quantity filled in. Check it and save.

<!-- shots: user-guide-shots/quote-shortfall.jpg = Warning on a quotation | user-guide-shots/order-shortfall.jpg = Warning on an order with "Raise PO with …" -->

### Returns

**What it is:** customer returns (GST credit note) and returns to a vendor (debit note).

**Who uses it:** Owner, Sales, Purchase, Accounts, Store.

**How to use it**
1. Open **Returns**, choose a customer return or a vendor return.
2. Pick the invoice or bill and the quantities. **Save and post**.
3. Use **Adjust against invoice** (or **Adjust against vendor bill**) to settle it.

**How it works:** the GST on a note always comes from the original invoice line. Returned goods can go back into stock (**Restock**).

<!-- shots: user-guide-shots/returns.jpg = Returns with credit and debit notes -->

## 8. Buy

### What to buy (purchase advisor)

**What it is:** which items will run short, how many to buy and from whom, based on your own purchase history.

**Who uses it:** Purchase and Owner; Sales and Store can see.

**How to use it**
1. Open **What to buy**.
2. **Short now**: open orders need more than you have in stock and on order. Buy these first.
3. **Coming up**: extra stock needed if open quotes are won.
4. **Next 3 months**: stock to consider, based on the last 6 months.
5. Each item shows a **Suggested vendor**. Click **Other vendors** to compare, then **Raise PO with …**.
6. Click an item for its vendor comparison and 12-month buying price chart.

**How it works:** vendors are ranked on price (40 %), on-time delivery (30 %), how much you have bought from them (20 %) and how recent (10 %). On-time means the first delivery came on or before the expected date. These are suggestions only; nothing is ordered on its own.

<!-- shots: user-guide-shots/advisor.jpg = What to buy | user-guide-shots/advisor-item.jpg = One item: vendors compared on price and on-time delivery -->

### Purchase orders and vendor documents

**What it is:** vendor POs, with the vendor's documents kept on each PO.

**Who uses it:** Purchase and Owner change; Sales, Accounts and Store can see.

**How to use it**
1. **Create vendor PO** on a customer order, **Raise PO with …** in What to buy, or **New** in Purchase orders.
2. Check lines and rates. **Save draft**, or **Save and mark sent**. **Print** it for the vendor.
3. In **Vendor documents**, click **Add vendor documents** and pick the vendor's quote, signed PO, challan or test certificates (PDF or photo, up to 15 per PO).
4. Click a file to open it. **Remove**, then **Yes, remove**, deletes one.

**How it works:** the supplier bill receives the PO. While a PO is draft, sent or part received, Purchase can remove files; after that only the Owner can. Each upload and removal is recorded in the audit log.

<!-- shots: user-guide-shots/po-detail.jpg = A purchase order | user-guide-shots/po-docs.jpg = Vendor documents on the PO -->

### Purchase invoices, Vendors, Item & price master, Stock

**Purchase invoices:** enter each supplier bill the day it arrives. Posting it updates the item's latest cost, the vendor's rate, the price history and stock. Each line shows the previous rate and the change.

**Vendors:** each vendor lists the items they supply with last rate, date and how they compare with other vendors.

**Item & price master:** every item with code, size, make, cost and source. Each item has a price history chart, year-wise table and vendor comparison, and separate **Purchase prices** and **Selling prices** tabs.

**Stock:** on hand, reserved (and for which order) and available per item, with a **Low stock** list.

<!-- shots: user-guide-shots/purchases.jpg = Purchase invoices | user-guide-shots/vendor.jpg = A vendor -->

<!-- shots: user-guide-shots/item-history.jpg = Price history of an item | user-guide-shots/stock.jpg = Stock with reservations -->

## 9. Money

### Billing & outstanding and Advances

**What it is:** invoices, receivables, payables, payments and advances.

**Who uses it:** Accounts and Owner.

**How to use it**
1. **Issue invoice** for delivered orders. Under **Bill type** pick **With GST** (tax invoice, number like LBE/INV/2026-27/0001) or **Without GST** (bill of supply for exempt or non-GST sales, its own LBE/BOS series, every line at 0%). **Print** gives the GST tax invoice or the "Bill of supply".
2. **Record payment** when a customer pays; **Record vendor payment** / **Pay bill** for vendors.
3. **Advances**: **Record advance** with a receipt, later **Apply advance** to an invoice.
4. Receivables and payables show net due and ageing (0–30, 31–60, 61–90, over 90 days), with Excel download.
5. **Invoices** and **Payments** have **With GST** and **Without GST** filters, and date filters (Today, This week, This month, any dates).
6. **GST reports** tab: sales register, receivables, payments received and a monthly summary, each split into with and without GST, for this financial year or any period. **Download Excel** gives all four sheets.

**How it works:** what a customer owes is always net of credit notes and unused advances, the same on every screen. Reminder emails go out for overdue invoices (see Email outbox).

<!-- shots: user-guide-shots/billing.jpg = Billing & outstanding | user-guide-shots/advances.jpg = Advances -->

### Reports & profit

**What it is:** monthly P&L and profit by order, project, customer and item.

**Who uses it:** Owner; Accounts can see.

**How to use it:** open **Reports & profit** and switch between the tabs. Download to Excel.

**How it works:** sales are counted on invoice and cost on delivery or purchase, so a month can show a loss when goods went out before the invoice. Quoted vs actual compares each won quote with its real cost.

<!-- shots: user-guide-shots/reports.jpg = Reports & profit -->

### Tally sync

**What it is:** links the CRM with your Tally. By default it works as **Tally to CRM sync**: data comes into the CRM from Tally, and **nothing is ever written to your Tally books**.

**Who uses it:** Accounts and Owner.

**How Tally is reached:** Tally runs on a PC in your office. A small program on that PC, the **LBE Tally Connector**, links it to the CRM.
- It only makes outgoing secure (HTTPS) calls to the CRM, and only talks to Tally on that same PC. Nothing is opened on your router, and Tally is never put on the internet.
- With Tally to CRM sync, the connector itself also refuses anything that would change your books.

**Settings (checkboxes, owner or accounts can change them any time)**
- **Turn on Tally sync**: switches all syncing on or off.
- **Sync direction** (radio buttons): **Tally to CRM sync** (default; nothing is ever written to Tally) or **2-way Tally sync** (the CRM's documents also go to Tally). Each record is linked to its twin in the other system, so nothing is entered twice: what the CRM sent is never brought back as new, and what came from Tally is never sent back.
- **What to bring in from Tally**: one tick box each for customers, vendors, stock items, sales invoices and bills, purchase bills, receipts, payments to vendors, credit notes, debit notes and opening balances. An unticked item stops at the next sync.
  - The first sync reads everything in Tally from the start of your books. A long history takes a few syncs; the page shows how far it has got.
  - After that, each sync looks at the last 45 days again for new or changed entries.
  - Nothing comes in twice. Every record is matched by its Tally ID, and a bill whose number is already in the CRM (same financial year) is matched, not copied.
  - Receipts settle the bills they name. A receipt with no bill reference settles that customer's oldest bills first, and any extra is kept as an advance.
  - **Read all of Tally again** (under the tick boxes) goes through the whole history once more, for example after old entries were changed in Tally.
  - Not brought in yet: journals, contra entries and stock quantities.
- **Automatic sync**: every 15 minutes, 30 minutes, 1 hour (default) or 2 hours, from 7 AM to 9 PM, or daily at 8:00 AM only.

**How to use it**
1. **Overview → LBE Tally Connector** shows **Online** or **Offline**, the PC's name and its last check-in.
2. **Test connection** lists the company open in Tally.
3. **Preview sync** shows what a sync would do, and changes nothing.
4. **Sync now** works from any computer logged in to the CRM, as long as the Tally PC is on with Tally open. While it runs, the page shows how many steps are done and updates by itself.
5. **Run history** lists every run and any errors. **Reconciliation** compares each customer's CRM balance with Tally: **Matches** or **Differs**.

**If the Tally PC is off:** the card shows **Offline**, and the sync runs when the PC is back on.

<!-- shots: user-guide-shots/tally-overview.jpg = Tally sync: connector card, Preview sync and Sync now -->

### Tally: How to connect

**What it is:** the one-time setup on the Tally PC (about 5 minutes).

1. In TallyPrime: **F1 Help → Settings → Connectivity**, set **TallyPrime acts as** to **Both** and the port to **9000**. Restart Tally and open the company.
2. In the CRM, open **Tally sync → Settings**:
   - choose **Mode: This office PC (LBE Tally Connector)**
   - enter the company name exactly as Tally shows it
   - tick **Turn on Tally sync** and save
3. On **Overview**, press **Set up connector**. Copy the downloaded file to the Tally PC, right-click it and choose **Run with PowerShell**. It installs itself and starts whenever that Windows user logs in.
4. Within a few seconds the connector shows **Online**. Press **Test connection**, then **Sync now**.
5. Delete the downloaded file afterwards: it holds that PC's private key. **Remove connector** on the Overview tab cuts it off at once.

### Email outbox

**What it is:** every email the CRM sends: payment reminders, refill reminders, security reports and approval notices.

**Who uses it:** Accounts and Owner.

**How it works:** reminders are written and logged automatically and ask for the net amount due. Until your Office 365 mailbox is connected, emails are only logged here, not delivered.

<!-- shots: user-guide-shots/emails.jpg = Email outbox -->

## 10. Projects & site

### Projects

**What it is:** a cost centre for each project.

**Who uses it:** Owner and Site Engineer change; Sales, Purchase and Accounts can see.

**How to use it:** open **Projects** and a project. See contract value, invoiced, received, cost so far and margin. The **History** tab gives a day-by-day printable record.

**How it works:** cost comes from material issued from stock, purchases booked to the project and approved expense vouchers. An alert goes out when a project reaches 80 % and 100 % of its budget.

<!-- shots: user-guide-shots/projects.jpg = Projects | user-guide-shots/project-detail.jpg = A project cost centre -->

### Expenses

**What it is:** expense vouchers with a photo of the bill.

**Who uses it:** everyone adds; Owner and Accounts approve.

**How to use it**
1. **New** → **New expense**. Fill **Date**, **Amount (₹)**, **Category**, **Paid to** and the **Project**, and **Add a photo of the bill**.
2. The Owner or Accounts approves or rejects it in **Expenses**.

**How it works:** one voucher can be split between projects. Approved vouchers count in the project's cost.

<!-- shots: user-guide-shots/expenses.jpg = Expense vouchers waiting for approval -->

## 11. Service

### AMC and Service calls

**AMC:** contracts with preventive visits spread over the year, a checklist per visit on the phone, a visit report, billing and renewal. Open **AMC** → a contract → **Save visit report** after each visit; **Renew contract** at the end.

**Service calls:** breakdown calls with a response deadline (24 hours under contract, 48 otherwise) and an alert when it passes. **New** → **New service call**, assign an engineer, **Take this call**, record **What was done?**, and **Create invoice** if chargeable.

**Who uses it:** Owner, Sales, Site Engineer; Accounts can see.

<!-- shots: user-guide-shots/amc-detail.jpg = An AMC contract with its visits | user-guide-shots/service-calls.jpg = Service call board -->

### Refills

**What it is:** every customer extinguisher with its next refill and HPT (pressure test) date.

**Who uses it:** Owner, Sales, Site Engineer; Accounts can see.

**How to use it:** open **Refills** to see what is due. After servicing, click **Record service** and **Save service record**; the next due date moves forward.

**How it works**
- Reminder emails go to the customer **45, 30, 15 and 2 days before** the due date, then up to 3 overdue notices a week apart (you can set up to 8). Only the latest due step is sent, at most one email a day per customer.
- Refills due in 10 days show on Home, in the login summary and as alerts. The Owner gets an alert when one is overdue.
- The days can be changed in **Automation agents** → Refill agent.

<!-- shots: user-guide-shots/refills.jpg = Refills due | user-guide-shots/refill-agent.jpg = Refill reminder days in the agent settings -->

## 12. Automation

### Alerts and automation agents

**What it is:** fifteen checks that run every morning and turn findings into alerts.

**Who uses it:** everyone sees alerts; the Owner changes agent settings.

**Examples:** a won quotation with no order, a delivery not invoiced, a late delivery line, an old price, a quote below margin, a project over budget, an invoice 60 days overdue, a vendor bill due in 7 days, refills due, missed entries by person.

**How to use it**
1. Open **Automation agents** to switch agents on or off and change their settings (for example, how old a price can be). **Save settings**.
2. Open **Alerts** and work through them.

**How it works:** the checks run at 8:00 AM. They are rule-based: they follow fixed rules you can see and change.

<!-- shots: user-guide-shots/agents.jpg = Automation agents -->

## 13. Admin

### Security checks

**What it is:** a daily check of the CRM's safety: failed logins, new admins, role changes, unused accounts, demo passwords and settings.

**Who uses it:** Owner only.

**How to use it**
1. Open **Security checks**. The top line says **All clear**, **A few things need a look** or **Something needs attention today**.
2. **Latest findings** lists each check, urgent first, each with what to do.
3. Click **Run check now** to check again after a fix.
4. In **Who gets the report**, type email addresses (separated by commas) and click **Save recipients**.

**How it works:** it runs every morning at 8:00 AM. With **Email a summary every day: On** (the default), the people in the list get an email every day, even when all is clear. Turn it off and they get an email only when something is wrong, plus a weekly all-clear.

<!-- shots: user-guide-shots/security.jpg = Security checks | user-guide-shots/security-2.jpg = Who gets the report, and the daily summary setting -->

### NBC rule table and activating the TNFRS rows

**What it is:** the table the survey recommendation comes from.

**Who uses it:** Owner only can change it.

**How to use it**
1. **Site survey & NBC** → **NBC rule table**.
2. Click a row to see or edit it: group, height and area bands, each system and its source page.
3. To turn on the Tamil Nadu rows: click **Show … turned-off rows** and check them against your copy. Then in **TNFRS rows waiting for your approval**, click **Activate approved TNFRS rows**, then **Yes, turn them on**.

**How it works:** 40 of the 61 TNFRS rows can be matched from what the survey asks today and are turned on. 21 rows need a fact the survey does not ask yet (floors, plot area, beds, persons or floor area) and stay off. Any row can be turned off again with **Turn off**.

<!-- shots: user-guide-shots/rules-top.jpg = NBC rule table, with the TNFRS (Tamil Nadu) rows -->

### Meeting notes, Settings & users, Audit log

**Meeting notes:** minutes with every older version kept. Owner changes; Sales can read.

**Settings & users** (Owner only)
1. **Users**: one login per person with the right role. Never share logins.
2. **Company and pricing**: name, address, GSTIN, bank details, logo, quotation terms, default markup, minimum margin, validity, GST and when approval is needed.
3. **System**: what is connected (email, Tally, website enquiries, AI). Secrets are never shown.
4. **Audit log**: who changed what and when, with filters.

<!-- shots: user-guide-shots/users.jpg = Users and roles | user-guide-shots/audit.jpg = Audit log -->

### Help and training

**What it is:** training built into the CRM.

**How to use it**
1. Click **?** at the top of any screen for help on that screen, with **Show me on this page** for a guided tour.
2. Open **Help**: your role's guide, quick help, **Training videos** (one per role, with captions, downloadable) and the printable **SOP** for each role.
3. **Replay the welcome** shows the new-joiner welcome again.

**How it works:** the guides and SOPs cover every screen in this document, including Tally sync, site survey, Form 3, What to buy, the Estimate tab and Security checks. Send a new joiner their role's video and SOP on day one.

<!-- shots: user-guide-shots/help.jpg = Help | user-guide-shots/help-videos.jpg = Training videos by role -->

<!-- shots: user-guide-shots/sop.jpg = A printable SOP (Owner) -->

### On a phone

**What it is:** the same CRM on a phone, laid out for the small screen.

**How to use it:** open the same address on the phone and log in. The bottom bar gives your main screens; **More** gives the rest. Site engineers can fill surveys, Form 3 details, expense vouchers with a bill photo and AMC visit reports at the site.

<!-- shots: user-guide-shots/mobile-home.jpg = Home on a phone (Site Engineer) | user-guide-shots/mobile-survey.jpg = A survey on a phone -->

<div class="page"></div>

## 14. What we need from you

| Item | Why |
| --- | --- |
| The 9 Tally details and a test company | To move Tally sync from demo mode to your books |
| NBC pages for groups B to J | So industrial, business and other buildings get a full recommendation |
| Approval of the 61 TNFRS rows | To use the Tamil Nadu rules on surveys |
| Website access for your web team | To bring website enquiries in as leads |
| An AI account (API key) | To turn on the AI second opinion (billed per use) |
| Office 365 mailbox details | So reminder emails are delivered, not only logged |
| Your real prices and invoice format | To replace demo prices and match your invoice exactly |

For help, contact Sirah Digital · sirahdigital.in
