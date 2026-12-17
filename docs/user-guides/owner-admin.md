# User Guide: Owner / Admin

This guide is for the proprietors and partners of Linga Bhairavi Enterprise (system role **admin**). You can see and do everything in the CRM. Your most important job here is not data entry. It is making sure your team enters their data, because the reports can only show what has been entered.

> The last quotation CRM failed because staff left entries out ("If it's not entered, how will it come?", kickoff meeting [26:40 to 27:05]). This system shows you, person by person, what is still pending. Please look at it every week.

## Your first day

1. Open https://lingam.sirahagents.com on your phone or laptop and log in with the email and password Sirah Digital gave you. The first time, the CRM asks you to set your own password before anything else.
2. Read the pop-up that appears. It lists customer PO lines not yet delivered, refills coming up and overdue payments.
3. Go to **Settings & users** and create one login for each staff member, with the right role. Give each person their temporary password privately; they set their own at first sign in.
4. Fill in your company details and check the pricing defaults (markup, minimum margin, validity, GST and approvals).
5. Open **Home** and spend five minutes getting to know the tiles. This is where you will start every day.

### Finding your way around
- The menu on the left is grouped by the job you are doing: **Sell**, **Deliver**, **Buy**, **Money**, **Projects & site**, **Service**, **Automation** and **Admin**. As the owner, you see every group.
- The **New** button in the top bar is a quick way to start common work: **New quotation**, **Import BOQ**, **Record payment**, **Record advance**, **New expense** and **New service call**.
- On a phone, the tab bar at the bottom gives you **Home**, **Quotations**, **Orders & delivery** and **Billing & outstanding**. Tap **More** for everything else.

## 1. Your daily routine (10 minutes)

1. **Log in** on your phone or laptop. A pop-up lists the **customer PO lines not yet delivered**. Note any that are overdue and ask the store or sales team about them.
2. **Home.** Read the tiles group by group:
   - *Today's focus*: **Awaiting your approval** (quotes that cannot go out until you decide), **Follow-ups due**, **AMC visits this week** and **PO lines to deliver**.
   - *Sales*: **Open pipeline**, **Quoted this month** (with the win rate) and last month's invoiced sales.
   - *Money*: **Profit this month**, **Receivables** (with the overdue amount) and **Payables due in 7 days**.
   - *Operations*: **Refills due in 10 days**, **Active projects** (with the average margin), **Prices to confirm again** and **Low stock items**.
   - Below the tiles, **Needs your attention** lists the most important open alerts, followed by recent quotations and pending deliveries.
3. **Checks:** quotes waiting for your approval, and expense vouchers waiting in **Expenses**.
4. **Alerts** (under **Automation**): open each one, act on it or pass it to the right person.

## 2. Weekly routine (30 minutes)

| Day | Task |
|---|---|
| Monday | Open **Alerts**, filter by the Data Hygiene agent and go through the missed entries with the team. Ask each person to clear theirs. |
| Monday | Check payables due this week and decide what to pay. |
| Wednesday | Quotation pipeline: Sent, Negotiation, Won and Lost this month, and the reasons for losses. |
| Friday | Project margins: open each active project and check spend against contract value. **Reports & profit** gives the month's profit at a glance. |
| Friday | Stale prices: if many are flagged, ask purchase to refresh the pipe rates. |

## 3. Setup tasks (once, then now and then)

1. **Users.** In **Settings & users**, open the **Users** tab and create one login per person with the right role (sales, purchase, accounts, engineer, store). Never share logins, because accountability depends on it. The role gives the starting access; click **Access** on a user to tick or untick Read and Write per area (see "Access per person" in section 8).
2. **Company details.** In **Settings & users**, on the **Company and pricing** tab, fill in the name, address, GSTIN, bank details, logo and quotation terms. These appear on printed quotations and invoices.
3. **Pricing settings.** On the same tab, set the default markup (proposed 40 %), minimum margin (proposed 15 %), quote validity (30 days), default GST (18 %) and **Approval before sending** (see section 7). *These defaults are assumptions until you confirm them.*
4. **Agents.** In **Automation agents**, switch agents on or off and change thresholds (for example, how many days before a pipe price counts as stale).
5. **Email.** Sirah Digital sets up the Office 365 mailbox. We just need the mailbox details from you (action A-04).
6. **Price list.** In **Item & price master**, check that the price list is complete, and fill in missing prices (fire alarm by make, and extinguishers).

## 4. What the automation agents will tell you

| Agent | What you'll see |
|---|---|
| Margin Guard | Quotes below the minimum margin, or with a line priced below cost. Check them with sales before they go out |
| Data Hygiene (Accountability) | Quotes waiting for your approval for more than a day, quotes with no next follow-up, won quotes without an order, delivered orders not invoiced, expenses not yet approved, purchase bills left in draft and idle projects |
| Project Budget Watch | Projects at 80 % or 100 % of budget, or with a negative margin |
| Pending Delivery | PO lines past their expected date (critical), lines with no delivery date, and deliveries due in the next 3 days |
| Receivables & Dunning | Invoices more than 60 days overdue, or customers who have had 3 reminders and still haven't paid. Please call them yourself |
| Payables | Vendor bills due within 7 days, or already overdue |
| AMC & Service | AMC visits due, contracts ending within 30 days, and service calls past their response deadline |
| All others | You see every alert, and your team acts on their own |

After a big round of data entry, use **Run now** on the **Automation agents** page to refresh the alerts straight away. The agents also run on their own every morning at 8:00, and again when someone logs in if the last run is more than 6 hours old.

## 5. What you need to enter so the system works

| What | When | Why |
|---|---|---|
| Approve or reject quotes waiting for you | The same day | Sales cannot send the quote until you decide |
| Contract value and budget for each project | When the order is won | Without it, the project margin can't be worked out |
| Pricing defaults and agent thresholds | Once | They drive every quotation |
| Weekly review of missed entries | Every week | This is the biggest single factor in whether the system succeeds |

## 6. New in version 2

### Quote approval
Choose how approvals work in **Settings & users**, under **Approval before sending**: **Off**, **Only below minimum margin** (the default) or **All quotations**. When a quote has waited for your approval for more than a day, you get the alert "Quote X awaiting your approval". Open the quote, then approve it or request changes with a short note.

Beside the **Approve** and **Request changes** buttons you see the **Project estimate**: the actual cost (materials at buying cost, erection labour and overheads), the quoted value after discount, the margin in rupees and percent, and any lines selling below cost or below their minimum price. **Full estimate** opens the Estimate tab.

You can approve any discount and any price. Nothing is blocked and nothing needs re-costing. When the margin is under your minimum, a line is below cost or below its minimum price, or the discount is above your usual limit (6%), a popup lists the warnings first. Click **Approve anyway** if you are sure; your decision and the warnings are saved in the approval history. Discounts above the operations limit, and discounts that take the price under a floor, come to you to decide.

**Request changes** asks for a note. The person who asked for approval and the person who prepared the quote get it at the top of their **Home** and as an alert. Your note stays at the top of the quote and its editor until they press **Send back for approval** with a reply. It then comes back to you with the history: your note, their reply and the total and discount before and after. You can still approve it directly while they are working on it.

Refill quotations started from the Refill tracker always come to you for approval, even when the prices are fine. If you make one yourself, click **Approve now**.

### Reports & profit
**Reports & profit** (under **Money**) shows the business profit month by month: sales after credit notes, cost of goods delivered or issued, expenses, gross profit and net profit. Each customer order also has a **Profit on this order** card.

### Project History tab
Every project now has a **History** tab: quotes, orders, deliveries, material issued, expenses, invoices and payments in one timeline. Use **Printable view** to print it.

### Import BOQ from Excel
Sales can upload a consultant's BOQ with **Import BOQ** (under **Sell**, or from the **New** menu). Rows are matched to your items with the latest price and its date, and a draft quotation is created after they check it.

### Purchase orders, returns, advances and AMC
- **Purchase orders** (under **Buy**): purchase can raise a vendor PO straight from a customer order's pending lines and track what has been received.
- **Returns** (under **Deliver**): goods coming back from customers (credit notes) and goods going back to vendors (debit notes).
- **Advances** (under **Money**): accounts can record an advance against a customer order and apply it to invoices later.
- **AMC** and **Service calls** (under **Service**): maintenance contracts with planned visits, and breakdown calls with a response deadline.

The automation agents now include the **AMC & Service** agent, which reminds the team about visits, renewals and late service calls.

### Printouts and screens
Every printout (quotation, invoice, challan, purchase order, credit and debit notes, receipts and AMC reports) now uses the same A4 layout. When you delete or cancel something, the button asks you to confirm right there on the page. If you prefer to see more rows on screen, switch the table density to compact.

## 7. New in version 4

### Approving a site survey
Sales or the site engineer answers the survey at the building. The rule table then lists the fire protection systems needed. You make the final decision.
1. Open **Site survey & NBC**. The tile **Awaiting owner** shows how many surveys are waiting for you. Click it.
2. Open a survey. Read **Fire protection systems required by NBC**. **Clear** means one row of the table fits exactly. **Owner review** means you must decide some systems yourself.
3. For a Tamil Nadu building, a second card shows the **TNFRS** rows next to NBC. Where they differ, you pick.
4. Read **Checks for the owner** and look at **Drawings and photos**.
5. In **Owner decision**:
   - If you agree, click **Approve as recommended**.
   - To change a system, set it to **Required** or **Not required**, write a **Note** (the sales team sees it) and click **Change and approve**.
6. Sales can then click **Create draft quotation** on the survey. **Print for client** gives a printable copy.

If the rule table was changed after the survey was saved, the survey says so. Click **Check again** to use the current rules. To change a survey you already approved, open the **More** menu (the **…** button) and click **Reopen**, then **Yes, reopen**.

### Fire licence application (Form 3)
Every survey has a **Fire licence (Form 3)** button. It opens Form 3 (Appendix III) filled from the survey: client, address, occupancy, floors, road width, the systems you approved and the water tank. Click **Edit details** to type the rest, **Save Form 3**, then **Print or save PDF** for the client to sign. It is addressed to the Krishnagiri Division by default; change **Division** for other districts.

### AI second opinion on a survey (advisory only)
On a survey, the card **AI second opinion** can read the answers and the rule result. It points out answers worth measuring again and site risks the table does not cover.
1. Click **Get AI opinion**. It takes up to a minute.
2. Read the summary and the points. Check them at the site before you rely on them.
3. If the answers change later, the card says **Out of date**. Click **Ask again**.

The AI **never** decides Required or Not required. Only the rule table and you do. If the card says **AI opinion is not set up**, ask Sirah Digital to turn it on (it needs an AI account and is billed per use).

### Turning on the Tamil Nadu (TNFRS) rules
The TNFRS rows from your document are loaded but turned off until you approve them.
1. Open **Site survey & NBC** and click **NBC rule table** at the top.
2. Click **Show … turned-off rows** to read each row with its page number. Check them against your copy.
3. In the card **TNFRS rows waiting for your approval**, click **Activate approved TNFRS rows**, then **Yes, turn them on**.
4. Only the rows the survey can match today are turned on. The others stay off until the survey asks the extra questions they need (floors, plot area, beds, persons or floor area).

You can turn any single row off again with **Turn off** on that row.

### Security checks
Open **Security checks** (under **Admin**). A check runs every morning at 8:00 AM.
1. Read the top message: **All clear**, **A few things need a look** or **Something needs attention today**.
2. **Latest findings** lists each check. Urgent ones come first, and each one says what to do.
3. Click **Run check now** to check again after a fix.
4. In **Who gets the report**, type the email addresses (separated by commas) and click **Save recipients**. Add Sirah Digital and your own team.

### What to buy
**What to buy** (under **Buy**) shows which items will run short and who to buy from. These are suggestions only; you decide.
- **Short now**: open orders need more than you have in stock and on order.
- **Coming up**: extra stock needed if open quotes are won.
- **Next 3 months**: stock to consider, based on the last 6 months.

The suggested vendor is ranked on price, on-time delivery and your past buying from them. Click **Other vendors** to compare. **Raise PO with …** opens a new PO with the vendor and quantity filled in. Check it and save it.

Quotations and orders also show a warning when items will be short, with **See what to buy**.

### Estimate tab on a quotation
Open a quotation and click the **Estimate** tab. It is internal only and is never printed or sent.
1. **Project estimate** shows what the job will cost you before GST, and the margin.
2. **How far you can negotiate** shows the lowest price you can agree and still keep your minimum margin.
3. When a customer comes back after some weeks, click **Re-check today's prices**. It compares the costs on the quote with the latest purchase prices. Pipe prices move the most.
4. If costs moved, you can click **Update quote costs to today's prices**, then **Yes, update costs**. Selling prices do not change. If the margin drops below the minimum, the quote needs approval again.

### Vendor documents on a purchase order
Each purchase order has a **Vendor documents** card for the vendor's quote, the signed PO, the delivery challan and test certificates (PDF or photo, up to 15 per PO).
1. Open the PO and click **Add vendor documents**.
2. Pick one or more files.
3. Click a file to open it. To delete one, click **Remove**, then **Yes, remove**.

While a PO is draft, sent or partly received, purchase can remove files. After it is received, closed or cancelled, only you (admin) can.

### Tally sync
**Tally sync** (under **Money**) works through the **LBE Tally Connector**, a small program on the Tally PC.
- **Tally to CRM sync** (the default) only reads from Tally: customers, vendors, stock items, sales and purchase bills, receipts, payments, credit and debit notes, and opening balances. Nothing is ever written to your Tally books.
- **2-way Tally sync** also sends the CRM's documents to Tally. Choose it only when you are ready.
- It runs every hour from 7 AM to 9 PM, at 8:00 AM, and when you press **Sync now**. The Tally PC must be on, with Tally open and the company loaded.
- The first sync brings in your whole history a few days at a time, so it takes several runs. Each run carries on where the last one stopped.

The accounts guide explains it step by step.

## 8. New in December 2026

### Home: surveys and BOQs waiting
- **Site surveys to approve**: surveys the engineer has sent you. Approve them, or change and approve.
- **Surveys ready for a BOQ** and **BOQs to approve**: the engineer's next work.
- **BOQs to price**: BOQs the engineer has saved, waiting for Sales to price and send.

### Who makes the BOQ
After you approve a survey, the site engineer creates the BOQ in **Technical BOQs**. Every line of the Master BOQ categories the survey needs is loaded at once; the engineer enters the measured quantities and can attach a sketch. Sales then prices it and sends it. For a small job, Sales can skip the survey and tick Master BOQ categories on **New quotation**.

### No approval for small quotations
**Settings & users → Company and pricing → No approval needed below (₹, grand total)**. A quote under this amount, with every line priced, goes to the customer without your approval. 0 means every quote follows the **Approval before sending** rule.

### Default terms and conditions
**Settings & users → Company and pricing → Quotation terms → Default quotation terms**. They are copied into each new quote, where Sales can still change them for one customer. Terms print in bold.

### Additional quote on a running project
On a project, **Additional quote** makes a quote for extra items without a new survey. When it is won, its order and value join the same project (a completing project becomes active again).

### Link Master BOQ lines to items
Master BOQ lines came from the client's sheet as free text, so a quotation made from them has no cost, stock or budget for those lines. Open a template under **BOQ templates** and click **Link lines to items**.
- Clear matches are already chosen. Check each one, pick another suggestion, or type an item code.
- Where two makes fit equally (for example Safex and Chakraa), nothing is chosen for you.
- **Make a new item from this line** adds the item with an ITM code. Add its price later on the item page.
- Lines you leave alone stay as free text. Nothing is deleted.

### Site visits
Sales, Operations or you assign site visits from a lead, customer or project (**Site visits → Assign a site visit**). Set up once: **Settings & users → Users**, under each site engineer, open **Systems handled** and tick what they do. The assign form then suggests the right engineer. Every assignment, move, cancellation and visit is in the audit log. **Sell → Site visits** lists them all.

### Fitting progress on a project
After the order is won, the engineer records the fitted quantity on each order line (project, **Fitting** tab). You see the progress per line and overall, the last update and remarks. Over-fitting is flagged.

### Engineer's home screen
Site engineers no longer see refill tiles or refill alerts. You and Sales still do.

### Location and CAD files on surveys
The engineer can tap **Use my location** on the survey, so the survey and Form 3 carry the GPS point and a map link. Survey drawings and quote sketches now also take AutoCAD DWG and DXF files (up to 4 MB). They download when opened.

### Lost business report
**Reports → Lost business** shows lost quotations and leads by reason (Price or cost, Delivery time, Competitor, Customer not interested, Project dropped, Other), by month and by salesperson, with the value lost. **Download Excel** gives the same figures. A lead that already had a quotation is counted once, through the quotation. Quotes lost before reason categories existed keep their note and count as Other.

### Lump sum and alternative options on quotes
Sales can print a section, or the whole quote, as one lump-sum amount. The lines keep their quantities but show no rates. Your approvals, margins, orders and invoices still use the line prices. An **Alternative option** prints with its own total and is never in the grand total. **Use this option** swaps it into the scope (on a draft, or on a revision once the quote was sent), and that rechecks the approval like any price change.

### Sketches on closed quotes
Once a quote is won or lost, its sketches and drawings are locked, like PO documents. Only you (admin) can remove a file.

### Similar item warning
When you type a new item's name, size and make, the form lists items already in the master that look the same (same name in another order, a spelling slip, same size). Use the existing item if it is the same thing. It is a warning only.

### Access per person
**Settings & users → Users → Access** on any user shows every area of the CRM with a **Read** and a **Write** tick. The role sets the starting ticks; change any of them and click **Save access**. Write includes Read. Changed areas are marked, and **Reset to role defaults** undoes them all. Saving signs that person out, so the new access applies at once. Every change is kept in the **Audit log**.
- **Masters are yours by default.** Items, vendors and BOQ templates can be edited only by the owner. To let Jagan, the Head of Operations or Purchase edit them, tick **Write** on **Items master**, **Vendors master** or **BOQ templates master** for that person. New items from a purchase bill, a BOQ import or the Tally import are still added as before.
- **BDO (marketing) preset.** Under **Presets**, **Apply BDO (marketing)** sets the Sales role with customers, leads, follow-ups, quotations and customer orders (to punch POs), stock quantity read only, and no masters or reports. They see selling prices only.
- You cannot take **Settings** or **Users** away from yourself, so you can never lock yourself out.

### First sign in and passwords
A new user, or someone whose password you reset, is sent to **Set your password** at their next sign in and cannot open anything else until they pick their own. The Users list shows "Sets own password at next sign in" until they do. Demo logins are never asked. Anyone can change their own password later in **My account** (click your name at the bottom of the menu).

## Quick help

**How do I change my password?**
Click your name at the bottom of the menu to open **My account**, enter your current password and the new one twice, then click **Change password**. Use at least 8 characters with letters and numbers. Any other device signed in to your account is signed out.

**I forgot my password. What do I do?**
Ask Sirah Digital to reset it. As admin, you can also reset staff passwords from **Settings & users → Users → Reset password**; they then set their own at next sign in.

**A staff member has left. How do I stop their access?**
Open **Settings & users** and deactivate their login. Their past entries stay in the system for the record.

**Why did I get a Margin Guard alert?**
A quotation is below the minimum margin, or a line is priced below cost. Open it from the alert, check the rates and talk to the salesperson before it goes to the customer.

**The numbers on Home look wrong. Why?**
Usually something hasn't been entered yet, such as a payment, a delivery or a purchase invoice. Check the Data Hygiene alerts in **Alerts** first.

**Can I change how early refill reminders come?**
Yes. Open **Automation agents**, choose the Refill & HPT Reminder agent and change the number of days.

---

Prepared by Sirah Digital · https://sirahdigital.in/
