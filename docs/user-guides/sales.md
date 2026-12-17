# User Guide: Sales / Estimation

This guide is for staff who prepare BOQs and quotations and follow up with customers (system role **sales**).

What changes for you: you **no longer need to call suppliers for every price**. When you pick an item, the system fills in the latest purchase rate (from the last supplier invoice), adds the markup, and shows the date and supplier of that price.

## Your first day

1. Open https://lingam.sirahagents.com and log in with the email and password your admin gave you. The first time, the CRM asks you to set your own password before anything else.
2. Read the pop-up. It shows undelivered PO lines and other items that need attention today.
3. Open **Customers** and check that your regular customers are there, with phone, email and GSTIN.
4. Open **BOQ templates** and look through the templates (the owner keeps them up to date) for Hydrant, Sprinkler, Fire Alarm, PA and Extinguishers.
5. Make a practice quotation from a template, then open **Follow-ups** to see where your calls will appear each day.

### Finding your way around
- Your work is mostly in the **Sell** group of the menu: **Quotations**, **Import BOQ**, **Follow-ups**, **Customers** and **BOQ templates**. You will also use **Orders & delivery** and **Returns** (under **Deliver**), **AMC**, **Service calls** and **Refills** (under **Service**), and **Projects** and **Expenses** (under **Projects & site**).
- The **New** button in the top bar starts a **New quotation**, an **Import BOQ**, a **New expense** or a **New service call** in one click.
- On a phone, the tab bar at the bottom gives you **Home**, **Quotations**, **Follow-ups** and **Orders & delivery**. Tap **More** for everything else.
- You see only your own leads, quotations and follow-ups. When you mark a lead or quotation lost, the coordinator calls the customer to verify it.

## 1. Daily workflow

### Morning (10 minutes)
1. Log in and check the pop-up of **undelivered PO lines** for your customers.
2. **Follow-ups** (or the **Follow-ups due** tile on **Home**): call, visit or email each customer and log it (see "Logging a follow-up" below).
3. **Refills**: extinguisher customers due in the next 10 days. Call them and create a refill quotation.

### Making a quotation from a BOQ template
1. Go to **Quotations** and click **New quotation** (or use the **New** menu).
2. Choose the customer. If they are new, create them with company name, contact, phone, email, GSTIN and billing and site address.
3. Choose the BOQ template for the system: **Hydrant**, **Sprinkler**, **Fire Alarm (FAS)**, **PA / Voice Evacuation** or **Extinguishers**. Then click **Next: enter quantities**. Every line of the template appears.
4. Enter quantities only on the lines you need. For example:
   - Pipe MS 80 NB: 120 (metre)
   - Single Hydrant Valve: 6 (nos)
   - Hose reel drum: 6, RRL Hose with SS: 6, Branch pipe (nozzle): 6
   - Pendant Sprinkler: 140

   Leave everything else at **0**. The editor tells you how many lines have a quantity, and only those are saved.
5. Check each line. The supply rate is filled in for you, and the erection rate comes from the item master. Buying costs, suppliers and margins are shown only to the owner and accounts, so you will not see them.
   - If a price looks wrong or old, ask purchase to confirm it. Purchase is alerted about old prices automatically.
   - A discount above your limit, or a price below the floor, sends the quote for approval (see section 4).
6. Add remarks, validity (30 days by default) and terms, then click **Save quotation**.
7. Click **Export Excel** (your usual format: BOQ Ref | Description | Qty | UOM | Supply Rate/Amount | Erection Rate/Amount | Remarks) or **Print**, and send it to the customer.
8. Mark the quotation as sent and set the **next follow-up date**.

If the customer or consultant sends their own BOQ as an Excel file, use **Import BOQ** instead (see section 4).

### Logging a follow-up (1 minute each)
Open the quotation and add a follow-up: the date (today), mode (call, visit, email, WhatsApp or meeting), the person you spoke to, what they said and the **next follow-up date**.

### When the customer gives you the order
1. Open the quotation, click **Mark won** and enter the customer's **PO number and date**. A customer order is created with the same lines, under **Orders & delivery**.
2. Check the expected delivery date on each line.
3. If quantities changed in the PO, edit the order lines.

### When you lose
Click **Mark lost**, pick the **Reason category** (Price or cost, Delivery time, Went with a competitor, Customer not interested, Project dropped, Other) and add a short note, for example "competitor quoted 8% lower". The note is optional, except for Other. Leads work the same way. The owner sees all losses by reason, month and salesperson in **Reports → Lost business**.

### Revising a quote
**Revise** creates a new version such as `LBE/Q/2026-27/0012-R1`. The original stays for reference.

## 2. What the automation agents will remind you about

| Agent | Reminder |
|---|---|
| Follow-up | A follow-up is due or overdue, or a quotation was sent 3 days ago and no follow-up has been logged |
| Quote Validity | A quotation's validity ends within 3 days, or it has expired |
| Refill & HPT Reminder | Customer extinguishers due for refill or pressure test within 10 days. The customer also gets automatic reminder emails (by default 45, 30, 15 and 2 days before, then an expired notice). The owner sets the days on the Automation agents page |
| Lead follow-up | Leads with a follow-up due, new leads not contacted within 24 hours, and quoted leads with no activity for 7 days |
| AMC & Service | AMC contracts ending within 30 days (send a renewal quotation), and service calls past their response deadline that have no engineer assigned |
| Pending Delivery | Lines on customer orders you entered that are overdue, have no delivery date, or are due in the next 3 days |
| Data Hygiene | Won quotations with no customer order after 3 days, and quotes with no next follow-up date and no contact for 7 days |

Old prices and low margins are not sent to you as alerts. The Stale Price agent alerts purchase and the Margin Guard agent alerts the owner.

## 3. What you need to enter so the system works

| Entry | When | If you skip it |
|---|---|---|
| Customer with email and GSTIN | Before the first quotation | Invoices and payment reminders can't go out |
| Quotation marked as sent, with the next follow-up date | The day you send it | The Follow-up agent can't remind you, and the owner sees it as pending |
| Every follow-up | The same day as the call or visit | The quote looks abandoned on the owner's screen |
| **Won**, with PO number and date (this creates the order) | The day the PO arrives | Store can't see what to dispatch, and delivery tracking fails |
| **Lost**, with a reason | As soon as you know | The pipeline looks bigger than it really is |
| Refill record (type, kg, make, qty, last refill date, 1 year or 3 years) | When you sell or refill extinguishers | There will be no refill reminder next year |

A simple rule: **if it happened today, enter it today.**

## 4. New screens for you

### Import a consultant's BOQ from Excel
Got the BOQ as an Excel file? Open **Import BOQ** (in the **Sell** menu or the **New** menu), or click **Import consultant BOQ** on the Quotations list.
1. Choose the customer and upload the Excel file.
2. Check the matches. Each row is matched to an item in the master with its latest price and the date of that price. Fix any row that is wrong, or untick rows you don't want.
3. Click **Create quotation**. A draft quotation opens with the consultant's quantities filled in. Lines with zero quantity are left out.

### Price date on every line
The owner and accounts see where each line's cost came from, for example "₹1,250 · 12 Nov 2026 · Vendor name". You do not see costs. If a price looks old, ask purchase to reconfirm it before you send.

### Quote approval
Some quotes need the owner's approval before they go out (for example when a line is below the minimum margin or below cost). On such a quote, **Mark sent** and **Email** stay locked. Click **Request approval**. The owner approves it, or requests changes with a note, and you can send it once it is approved. If you edit an approved quote and it still needs approval, it goes back for approval. Refill quotations started from the Refill tracker always need the owner's approval.

When the owner requests changes, the quote shows **Changes requested** and their note at the top, and it is first on your **Home**. Click **Edit quotation**, make the changes (the note stays at the top of the editor) and save. Then, in the **Approval** box, write what you changed and click **Send back for approval**. The owner sees your reply and the total and discount before and after. Sending stays locked until the owner approves.

### Customer returns
If a customer sends material back, open the order and click **Record return**. Pick the lines, quantities and reason. Once posted, it becomes a credit note and the customer's **Net due** goes down. All returns are listed under **Returns**.

### AMC contracts and service calls
Under **Service**, **AMC** lists annual maintenance contracts with their visit schedule. You get a reminder 30 days before a contract ends so you can send a renewal quote. Breakdown complaints go in **Service calls** (or **New service call** in the **New** menu).

### Net due on customers
The Customers list now shows **Invoices due** and **Net due**. Net due is what the customer really owes after credit notes and advances.

## 5. New in version 4

### Site survey: from enquiry to the owner's decision
Use this when a building needs fire protection worked out from the National Building Code (NBC).
1. Open the lead and click **Start site survey**. You can also use **New site survey** in the **New** menu.
2. Go through the five steps: **Client and site**, **Occupancy**, **Building**, **Access and power**, **Notes and check**. Measure height and areas at the site. You can type feet or metres.
3. Click **Save and see recommendation**. The survey lists each system as required or not, from the rule table.
4. Add **Drawings and photos** with **Add drawings or photos** (PDF or photo, up to 4 MB each).
5. Click **Send for owner approval**. The owner checks it and approves it, or changes it with a note.
6. Once it is approved, the site engineer builds the BOQ (or you click **Create draft quotation**). Use **Print for client** to give the customer a copy.

Until the owner approves, you can still change the answers with **Edit answers**.

### AI second opinion (advisory only)
On a survey, the card **AI second opinion** has a **Get AI opinion** button. It reads your answers and points out anything worth measuring again, and site risks the table does not cover. It never decides which systems are required. Check what it says at the site. If you change the answers, click **Ask again**.

### Estimate tab on a quotation
If your login can see costs, a quotation has an **Estimate** tab. It is internal only and is never printed or sent.
1. **Project estimate**: what the job will cost us, and the margin.
2. **How far you can negotiate**: the lowest price that still keeps the minimum margin. Use it before you agree a discount.
3. **Re-check today's prices**: when a customer comes back after some weeks, click it before you agree a price. It shows which costs moved, for example pipe.
4. **Update quote costs to today's prices**, then **Yes, update costs**, puts today's costs on the quote. Selling prices do not change. If the margin falls below the minimum, the quote needs the owner's approval again.

### Stock warning on quotes and orders
If a quote, once won, would need more stock than you have, the quote shows **If this quote is won, … items will be short**. An order shows **… items on this order will be short**. Click **See what to buy** and tell purchase early.

## 6. New in December 2026

### When the engineer's BOQ is ready
When the site engineer saves a BOQ, you get an alert and the **BOQs to price** tile on **Home** goes up by one. Quotes without an owner (made by the engineer) are visible to every salesperson.
1. Click the tile, or open the alert. It takes you to the quotation.
2. Check the rates, terms and validity, then click **Save quotation**.
3. Send it as usual. The alert closes on its own when the quote is marked as sent.

### Skipping the site survey
For a small or repeat job you can build the BOQ yourself, without a survey or an engineer.
1. **Quotations → New quotation**, choose the customer.
2. Under **Master BOQ categories (no site survey needed)**, tick each system the customer needs (for example Hydrant and Fire Alarm).
3. Click **Next: enter quantities**. Every line of the ticked categories appears. Enter the quantities, then **Save quotation**.

### Small quotations go straight out
The owner can set a limit in Settings: **No approval needed below (₹, grand total)**. A quote under that amount, with every line priced, does not wait for the owner's approval. Larger quotes, and quotes below the minimum margin, still need approval.

### Terms and conditions on each quote
The quote's **Terms and conditions** box shows exactly what prints. Change it for this customer if needed; one term per line. The owner sets the default terms in Settings. Terms print in bold.

### Sketches and drawings on the quote
The engineer's sketch or drawing goes with the quote. Open the quotation, then the **Documents** tab, card **Sketches and drawings** → **Attach sketch or drawing** (PDF, photo, or AutoCAD DWG or DXF, up to 4 MB). CAD files download when opened. Once the quote is won or lost its sketches are locked: nothing can be added, and only the owner can remove a file. The site survey's drawings and photos are shown there too.

### Assign a site visit to an engineer
1. Open the lead (or the customer, or the project) and find the **Site visits** card. Click **Assign a site visit**.
2. Tick the systems to look at (hydrant, fire alarm, PA, extinguishers, pump house). The engineer list re-orders: the one who handles all of them comes first, marked **(handles all)**, and you see how many visits each already has that day.
3. Pick the date, the time (morning, afternoon, evening or any time) and the engineer. Add a map link and notes if you have them. Address and phone come from the record.
4. Click **Assign visit**. The engineer gets an alert and sees it in their **Start my day** pop-up.

The card shows each visit's status: scheduled, today, overdue, visited (with what the engineer found) or cancelled. **Sell → Site visits** lists every engineer's visits; you can also assign a visit there for a site with no lead yet.

### Project name when you mark a quote won
The **Project name** on the won form now suggests "Customer (System)", for example "Srikam Hitech (Hydrant & Sprinkler)". The quote title is shown underneath. Change it if you want.

### Lead with a known phone number
When you type a phone number on a new lead and it belongs to an existing customer, the form shows the customer. Click **Link to this customer** so the survey, quote and order all go to the same customer.

### Additional quote on a running project
When a customer asks for extra items near the end of a project, no new survey or engineer is needed.
1. Open the project (**Projects & site → Projects**) and click **Additional quote**. The customer, site and project are filled in.
2. Add the items and save. It follows the usual approval rule, so a small one may go straight out.
3. When you mark it won, its order and value join the same project. A project that was completing becomes active again. No new project is made.

### Lump sum
- **As a unit:** type **LS** (or "Lump sum") as the unit on an item, a quote line or a BOQ template line. It prints as "Lump sum" and the quantity is always 1.
- **As a price:** in the quote editor, tick **Show as lump sum** on a section heading, or **Show whole quote as lump sum** above the grid. The print, PDF, Excel and email then show one amount for that section (or the whole quote). The lines still show their quantities, but no rates or amounts. Totals, GST, margin, approvals, the order and the invoice still use the line prices, so nothing else changes.

### Long descriptions
Descriptions print in full on the quote, the PDF, the Excel file and the email. Nothing is cut off. You can press Enter inside a description to start a new line. When you add an item, its long description from the item master is added under the name.

### Alternative options (for example a budget option)
1. In the quote editor, put the option lines in their own section, for example "Option B: 80 mm main (budget)". Type the name in **Add to section**, then add the lines.
2. Tick **Alternative option** on that section heading. Under **In place of**, choose the section it would replace, or leave it as an addition.
3. The option prints after the scope with its own total and the words "not included in the grand total". It is never added to the grand total, the approval, the order or the invoice.
4. If the customer picks it, click **Use this option** on the quotation page. The option moves into the scope. The section it replaces is kept as an option named "Original: ...", so you can swap back the same way. A quote that has already gone to the customer must be revised first. Use the option on the new revision.

### Discount approved after the quote was sent
A quote that has gone to the customer is locked. So when a discount is approved after sending, the quote still shows the old price, and **Mark won** stops with a message. Click **Revise**: the revision carries the approved discount. Then mark the revision won, so the order is made at the agreed price.

## Quick help

**How do I change my password?**
Click your name at the bottom of the menu to open **My account**, enter your current password and the new one twice, then click **Change password**. Use at least 8 characters with letters and numbers. Any other device signed in to your account is signed out.

**The rate on a line looks wrong. What should I do?**
Look at the date and supplier shown beside the line to see where the rate came from. If it is old or wrong, ask purchase to confirm the price. You can change the rate on the line before saving.

**Can I make a refill quotation quickly?**
Yes. Open **Refills**, select the units that are due and click **Create refill quotation**.

**The customer changed quantities after I sent the quote. Do I start again?**
No. Click **Revise** on the quotation. It keeps the original and creates the next revision.

**I marked a quote as won by mistake. What now?**
Tell your admin straight away, so the order can be corrected before store starts dispatching.

**Why can't I find an item in the template?**
Use the item search on the quotation to add it. If it isn't in the **Item & price master** at all, ask the owner (or whoever the owner has allowed to edit the item master) to add it with the correct size and make.

---

Prepared by Sirah Digital · https://sirahdigital.in/
