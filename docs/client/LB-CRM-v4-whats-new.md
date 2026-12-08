# Linga Bhairavi CRM Version 4: what's new

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 8 December 2026

## 1. Summary

Version 4 follows Version 3 (1 December 2026). It adds 6 new features and 16 fixes, found when we tested every requirement against your meetings and during your own review. It goes live after your review.

| | New in Version 4 | Requirement |
| --- | --- | --- |
| 1 | State fire rules next to NBC | REQ‑068 |
| 2 | Drawings and photos on a site survey | REQ‑069 |
| 3 | Training videos and printable SOPs | REQ‑070 |
| 4 | Bill photo on expense vouchers | REQ‑037 |
| 5 | This customer's last price while quoting | REQ‑009 |
| 6 | New name and icon in the browser tab | |

**Logins to try it** (password for all: **Demo@123**): Owner admin@lbe.demo · Sales sales@lbe.demo · Site Engineer engineer@lbe.demo · Store store@lbe.demo.

## 2. New features

### 1 · State fire rules next to NBC (REQ‑068)

**Before:** surveys used NBC only.

**Now**
- Each site survey has a **State** field.
- A Tamil Nadu survey shows the TN Fire Act next to NBC; where the two differ, the Owner picks.
- Until the TN rules are entered, a Tamil Nadu survey says: "No TN Fire Act rules loaded yet. NBC only: check the TN Fire Act by hand."
- Karnataka and other states use NBC only.

**Try it:** **Site survey & NBC** → **New site survey**, set **State** to **Tamil Nadu**, fill in and save.

**We need from you:** the TN Fire Act rule table.

<!-- shots: acceptance-shots/v4-state-field.jpg = New survey: the State field | acceptance-shots/v4-state-note.jpg = A Tamil Nadu survey: the TN Fire Act note -->

### 2 · Drawings and photos on a site survey (REQ‑069)

**Before:** a survey had no place for drawings or photos.

**Now**
- PDF drawings and photos are kept on each survey, from a phone or a computer.
- Phone photos are made smaller automatically (13.6 MB became 1.3 MB).
- Word, zip and other file types, and PDFs over 4 MB, are refused.
- Store staff cannot open survey files.

**Try it:** as Site Engineer, open a survey → **Drawings and photos** → **Add drawings or photos**.

<!-- shots: acceptance-shots/survey-files.jpg = Drawings and photos on a survey -->

### 3 · Training videos and printable SOPs (REQ‑070)

**Now**
- Six training videos in **Help**, one per role (Owner / Admin, Sales, Purchase, Accounts, Site Engineer, Store), with English captions.
- A printable step-by-step SOP for each role.

**Try it:** open **Help** and scroll to **Training videos**.

**Still to do:** the SOPs do not yet cover the site survey, purchase advisor, estimate and security check; no voice-over or Tamil version yet.

<!-- shots: acceptance-shots/training.jpg = Training videos in Help -->

### 4 · Bill photo on expense vouchers (REQ‑037)

**Before:** a voucher had no photo upload.

**Now:** the Site Engineer attaches a photo of the bill to the voucher from the phone, and the Owner sees it when approving.

**Try it:** as Site Engineer, **Expenses** → **New voucher**, attach a bill photo and submit; as Owner, open the voucher.

<!-- shots: acceptance-shots/v4-voucher-photo-phone.jpg = Site Engineer adds the bill photo on the phone | acceptance-shots/v4-voucher-photo-owner.jpg = Owner sees the bill photo before approving -->

### 5 · This customer's last price while quoting (REQ‑009)

**Before:** the quotation line showed only the general last sold rate, or nothing.

**Now:** under each line, "This customer: quoted ₹… on (date)" with the quotation number, and "sold …" when it was sold. When this customer was never quoted, it shows the last price to any customer.

**Try it:** **Quotations** → **New**, pick a customer you quoted before and a standard BOQ, then **Next: enter quantities**.

<!-- shots: acceptance-shots/quote-new.jpg = "This customer: quoted ₹3,858.00 on 10 Feb 2026" under the line -->

### 6 · New name and icon in the browser tab

**Before:** "LBE Fire Safety CRM".

**Now:** "Linga Bhairavi CRM", with a red flame icon.

<!-- shots: acceptance-shots/v4-tab-before.jpg = Before (Version 3) | acceptance-shots/v4-tab-now.jpg = Now (Version 4) -->

## 3. Fixes

These worked wrongly or not at all in Version 3.

| | Screen | Before | Now |
| --- | --- | --- | --- |
| 1 | Site survey (REQ‑067) | **Approve as recommended** did nothing | The survey is approved and **Create draft quotation** appears |
| 2 | Alerts (REQ‑032) | **Mark done**, **Snooze** and **Reopen** did nothing | Each alert moves to Done, Snoozed or back to Open |
| 3 | Purchase orders | **Save and mark sent** on a draft PO left it a draft | The PO is marked sent |
| 4 | Item & price master (REQ‑005) | A price typed for the day was ignored once an item had a purchase bill | The newest price is used for new quotations, including a vendor's quoted rate |
| 5 | Home (REQ‑053) | Receivables showed the gross amount | Net of credit notes and advances, the same as the receivables page; reminder emails ask for the net amount |
| 6 | Returns (REQ‑049) | GST % on a credit or debit note could be changed | GST always follows the original invoice line |
| 7 | Quotations (REQ‑045) | A line at ₹0.00 could be sent without approval | It needs the Owner's approval |
| 8 | Quotations (REQ‑046) | No warning on old list prices of pipes and cable never bought | A "Stale, not checked" badge |
| 9 | Orders & delivery (REQ‑048) | Goods the customer returned were not ordered again | The returned quantity comes in on the vendor PO |
| 10 | AMC (REQ‑050) | Renewing early stopped the running contract, and it could be renewed twice | The running contract stays active until its end date and cannot be renewed again |
| 11 | Refills (REQ‑059) | A customer with 8 units due got 8 emails in one morning, and only one overdue notice | One email a day per customer listing everything due; overdue notices repeat weekly (3 by default, you can set 1 to 8) |
| 12 | Security checks (REQ‑063) | The report showed "Sent" though email is not connected | "Logged only" until Office 365 is connected |
| 13 | Quotations | Qty and UOM boxes squeezed on a laptop screen | Readable |
| 14 | What to buy (REQ‑064) | Unclear reason for the suggested vendor | Plain reasons, for example "Cheapest by last price" |
| 15 | Reports & profit (REQ‑054) and Help | A month with only credit notes showed a huge margin %; Help step markers sat off their buttons | 0 % on such a month; markers on the right buttons |
| 16 | Site survey (REQ‑067) | On a laptop, the number boxes for building height, plot area and built-up area were squeezed to a sliver by the unit picker | Full-width number boxes, with a small m / ft picker beside them |


## 4. What we need from you

1. **Your review of Version 4**, so we can make it live.
2. **The TN Fire Act rule table**, to complete the state fire rules.
3. **Your feedback on the training videos and SOPs**, and whether you want Tamil versions or a voice-over.
