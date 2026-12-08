# Linga Bhairavi CRM: what changed on 7 December, and how to check it

Sirah Digital · internal test checklist · 8 December 2026

## How to use this checklist

- **Production** (Vercel) runs **Version 3**, released 1 December. **Local** (http://localhost:3000) runs Version 4: Version 3 plus everything built on 7 December. Nothing else differs.
- Each item says where to go, what to do, what **Production** does and what **Local** should do. Tick it when Local behaves as described.
- Login on Local: **admin@lbe.demo / Demo@123** unless the step names another role (sales@, purchase@, accounts@, engineer@, store@lbe.demo, same password).
- **Careful on Production:** if it holds LBE's real data, only look; do not create, approve or delete anything there. Steps that change data are marked **(changes data)**. Do them on Local only.
- Production and Local have different data, so compare **behaviour**, not numbers.

## A. New features

### A1 · State fire rules next to NBC (REQ‑068)

- **Where:** Site survey & NBC → **New site survey**.
- **Do:** look at the first step; pick **Tamil Nadu** as the state, fill the survey and save **(changes data)**.
- **Production:** no State field; NBC only.
- **Local:** a State field. A Tamil Nadu survey shows the TN Fire Act next to NBC once TN rules are entered. Until then it says "No TN Fire Act rules loaded yet. NBC only: check the TN Fire Act by hand." Karnataka shows NBC only.
- [ ] Checked

<!-- shots: acceptance-shots/survey-rules.jpg = Local: the rule table -->

### A2 · Drawings and photos on a site survey (REQ‑069)

- **Where:** Site survey & NBC → open any survey → **Drawings and photos**.
- **Do:** tap **Add drawings or photos** and add a phone photo and a PDF; then try a Word or zip file **(changes data)**. Log in as store@lbe.demo and open the survey.
- **Production:** no Drawings and photos section.
- **Local:** photo and PDF listed (large photos made smaller), other file types refused, Store cannot open them.
- [ ] Checked

<!-- shots: acceptance-shots/survey-files.jpg = Local: Drawings and photos on a survey -->

### A3 · Training videos and printable SOPs (REQ‑070)

- **Where:** **Help** → scroll to **Training videos**.
- **Do:** play a role video; open its printable SOP.
- **Production:** no Training videos section.
- **Local:** six role videos with English captions, and an SOP per role.
- [ ] Checked

<!-- shots: acceptance-shots/training.jpg = Local: Training videos in Help -->

### A4 · Bill photo on expense vouchers (REQ‑037)

- **Where:** **Expenses** → **New voucher** (best as engineer@lbe.demo on a phone).
- **Do:** fill a voucher and attach a photo of the bill; submit **(changes data)**. Log in as Owner and open that voucher.
- **Production:** no photo upload on vouchers.
- **Local:** photo upload on the voucher; the Owner sees the photo when approving.
- [ ] Checked

### A5 · New name and icon in the browser tab

- **Where:** any page; look at the browser tab.
- **Production:** title "LBE Fire Safety CRM", old icon.
- **Local:** title "Linga Bhairavi CRM", red tile with a flame icon. (Press Ctrl+F5 if the old icon is cached.)
- [ ] Checked

### A6 · This customer's last price while quoting (REQ‑009)

- **Where:** **Quotations** → **New**.
- **Do:** pick a customer you quoted before (on Local: Sri Murugan Auto Components) and a standard BOQ; click **Next: enter quantities**.
- **Production:** only the general "last sold" rate, or nothing, under each line.
- **Local:** "This customer: quoted ₹… on (date) (quotation number)", and "sold …" when it was sold. The general fallback reads "Last sold to any customer at …".
- [ ] Checked

<!-- shots: acceptance-shots/quote-new.jpg = Local: "This customer: quoted ₹3,858.00 on 10 Feb 2026" under the line -->

## B. Fixes: things that did not work on Production

### B1 · Survey "Approve as recommended" (REQ‑067)

- **Where:** Site survey & NBC → open a survey marked **Waiting for the owner**.
- **Do:** click **Approve as recommended** **(changes data)**.
- **Production:** nothing is approved; the survey stays waiting.
- **Local:** "Approved as recommended", and **Create draft quotation** appears.
- [ ] Checked

<!-- shots: acceptance-shots/survey-approved.jpg = Local: after Approve as recommended -->

### B2 · Alerts: Mark done, Snooze, Reopen (REQ‑032)

- **Where:** **Alerts**.
- **Do:** **Mark done** on one alert, **Snooze** 3 days on another, then **Reopen** the first **(changes data)**.
- **Production:** the buttons do nothing.
- **Local:** each alert moves to Done, Snoozed, and back to Open.
- [ ] Checked

<!-- shots: acceptance-shots/alerts.jpg = Local: Alerts -->

### B3 · "Save and mark sent" on an existing draft PO

- **Where:** **Purchase orders** → open a **draft** PO → **Edit**.
- **Do:** click **Save and mark sent** **(changes data)**.
- **Production:** the PO stays a draft.
- **Local:** the PO is marked sent, and linked customer order lines show "ordered".
- [ ] Checked

### B4 · Daily price feed (REQ‑005)

- **Where:** **Item & price master** → **Pipe GI 150NB** (or any item that already has a purchase bill).
- **Do:** under **List price**, type a new price with today's date and click **Update list price** **(changes data)**. Then start a **New** quotation with that item.
- **Production:** the quotation still uses the old purchase-bill cost.
- **Local:** "Price updated. New quotations use this price from (today)", and the quotation line shows the new cost and today's date. A rate saved on a vendor's **Items supplied** works the same way.
- [ ] Checked

<!-- shots: acceptance-shots/price-feed.jpg = Local: price updated -->

### B5 · Receivables on Home match the Receivables page (REQ‑053)

- **Where:** **Home** (receivables figure) and **Billing & outstanding** → **Receivables** (net due).
- **Do:** compare the two figures.
- **Production:** Home shows the gross amount, higher than Receivables when there are credit notes or advances.
- **Local:** both show the same net due. Payment reminder emails also ask for the net amount and are skipped when credits cover it (see **Email outbox**).
- [ ] Checked

### B6 · GST on credit and debit notes is fixed to the invoice (REQ‑049)

- **Where:** **Returns** → **Customer return** → pick an order → **Next: choose items**.
- **Do:** look at the GST column on the lines **(changes data if saved)**.
- **Production:** GST % can be edited (for example set to 0 on an 18 % line).
- **Local:** GST is shown read-only, the same as the original invoice line. Same for returns to vendors.
- [ ] Checked

### B7 · A line at ₹0.00 needs Owner approval (REQ‑045)

- **Where:** **Quotations** → **New** (as sales@lbe.demo).
- **Do:** give a line a quantity but set its supply and erection rate to 0; save **(changes data)**.
- **Production:** no approval needed; it can be sent.
- **Local:** the Approval box says "1 line has no price (0.00)"; Send stays blocked until the Owner approves.
- [ ] Checked

### B8 · "Stale" on list prices of fast-moving items (REQ‑046)

- **Where:** a quotation or **Import BOQ** review, on a pipe or cable item whose cost comes from a **List price** and that was never bought.
- **Production:** no stale warning on that line.
- **Local:** a yellow "Stale, not checked" badge, counted in the quotation's stale warning.
- [ ] Checked

### B9 · Vendor PO re-orders goods the customer returned (REQ‑048)

- **Where:** **Orders & delivery** → an order where the customer returned goods (record one under **Returns** first, **changes data**).
- **Do:** click **Create vendor PO**.
- **Production:** "nothing left to buy" for the returned quantity.
- **Local:** the returned quantity comes in to buy again.
- [ ] Checked

### B10 · Early AMC renewal keeps the running contract (REQ‑050)

- **Where:** **AMC** → an active contract → **Renew and assign** → **Renew contract** **(changes data)**.
- **Production:** the running contract is marked renewed at once (stops) and can be renewed a second time.
- **Local:** the running contract stays active until its end date, links to the renewal, and cannot be renewed again.
- [ ] Checked

### B11 · Refill reminders: one email per customer, repeated overdue notices (REQ‑059)

- **Where:** **Refills** → **Reminders sent** → **Reminder days**.
- **Do:** find **Overdue notices to the customer** in the Refill and HPT Reminder Agent card. Then **Automation agents** → **Run all agents now**, and open **Email outbox** **(changes data)**.
- **Production:** no "Overdue notices" setting; a customer with 8 units due gets 8 emails in one morning and only one overdue notice.
- **Local:** one email per customer per day listing everything due; overdue notices repeat weekly, as many times as the setting (3 by default, 1 to 8).
- [ ] Checked

<!-- shots: acceptance-shots/refill-reminders.jpg = Local: reminders sent -->

### B12 · Security check says "Logged only" when email is off (REQ‑063)

- **Where:** **Security checks**.
- **Production:** the report shows as "Sent" though email is not connected.
- **Local:** "Logged only" until Office 365 is connected.
- [ ] Checked

<!-- shots: acceptance-shots/security.jpg = Local: Security checks -->

### B13 · Smaller fixes

- [ ] **Qty and UOM boxes** in the quotation editor: squeezed on a laptop screen on Production; readable on Local (same screen as A6).
- [ ] **Site survey number boxes**: Site survey & NBC → New site survey → **Building**. Building height, Plot area and Built-up area boxes were a thin sliver on a laptop screen on Production (the unit picker took the row); readable on Local.
- [ ] **What to buy** reasons: Local says "Only vendor with a price on record" or "Cheapest by last price" where Production gave an unclear reason.
- [ ] **Reports & profit → Monthly P&L**: a month with only credit notes showed a huge margin % (for example +11,346 %) on Production; Local shows 0 %. Hard to reproduce by hand; covered by an automatic check.
- [ ] **Help screenshots**: the red step markers now sit on the right buttons on scrolled screenshots (open any Help topic).

## C. Documents (not in the app)

- **Acceptance test report**, one page per requirement with test steps: `docs/client/LB-CRM-acceptance-test-report.pdf`.
- **Project report** with step-by-step screenshots: `docs/client/LB-CRM-project-report.pdf`.
- **Tally requirements** for connecting LBE's Tally: `docs/client/LB-Tally-integration-requirements.pdf`.
