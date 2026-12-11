# Linga Bhairavi CRM: what we built, and the details we need from you

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 11 December 2026

This document has two parts:

- **Part A** lists the features that are new since the review meeting on 2 December.
- **Part B** lists the details we need from you to switch these features from sample values to your real values. For each one, it explains what the feature is, what we need, and why.

Everything in Part A is live at **lingam.sirahagents.com**.

## Part A. What is new since the 2 December meeting

These features did not exist before the meeting. They were built after it, from what you asked for in the meeting, the documents you shared, the Quotation Reference Pack and the Chakraa Fire offer templates.

**1. Tamil Nadu Fire & Rescue rules**

- All 61 rules from the document you sent are loaded into the rule table. They wait for your approval before they are used.
- Tamil Nadu site surveys show them next to the NBC result. Other states use NBC only.

**2. Fire licence Form 3 (Appendix III)**

- Built from the sample you sent.
- It is filled in from the site survey, then edited and printed for the client to sign.

**3. AI second opinion on a site survey**

- On request, the AI points out answers worth measuring again and site risks the rule table does not cover.
- It never decides what is required. Only the rule table and the owner do that.

**4. Welcome for new joiners**

- At first login, each new user sees their role's video, a tour of the screen and the printable guide.
- "Replay the welcome" is available in Help.

**5. Two new roles: Operations and Coordinator**

- **Operations** approves discounts and reviews lost quotations.
- **Coordinator** makes independent follow-up calls and checks lost quotations.

**6. Buying cost hidden from sales**

- Sales sees selling prices only.
- Buying cost, markup and margin are visible to the owner and accounts only.
- Vendor rates are visible to the owner, accounts and purchase only.

**7. Minimum price on every quotation**

- Every item has a minimum price, and every project has a minimum total.
- A quotation below either minimum cannot be sent by anyone until it is re-costed.

**8. Discount approval**

- Sales can give up to 2% on their own.
- Operations approves up to 4%, and the owner up to 6%. Anything above 6% is blocked.
- Each request records the reason, what the customer asked for and the payment terms.

**9. Sent quotations are locked**

- Once sent, a quotation cannot be edited in place. Changes go through "Revise", which creates a new revision.
- Sales cannot delete quotations.

**10. Credit limit and PO number when a quote is won**

- Marking a quote as won needs the customer's PO number.
- If the customer goes over their credit limit, only the owner can confirm the order.

**11. Independent follow-up calls**

- After a quotation is sent, the coordinator gets follow-up calls on day 1, 5 and 15.
- These are separate from the salesperson's own follow-ups.

**12. Lost quotation check**

- Every quotation or lead marked as lost is checked by the coordinator or operations before it is closed.
- Sales cannot close it themselves.

**13. Sales see only their own records**

Each salesperson sees only their own leads, quotations and follow-ups.

**14. Change history**

Every change to a quotation or lead records the old and new values, and who made the change.

**15. Owner dashboard**

- Shows the conversion rate, average discount, pending approvals, unverified losses, late follow-ups and conversion by salesperson.
- Margin is shown to the owner only.

**16. Chakraa Fire offers**

Fire alarm and fire extinguisher techno-commercial offers print in your template layout:

- covering letter
- Annexure A (supply list)
- commercial terms
- bank details
- signature block

**17. Annexure B: service contract options**

- 1, 2 and 3-year packages, each with its fee, number of visits and what it includes.
- The customer picks one package.

**18. Annexure C: refill rate schedule**

- Refill rates for the customer's existing extinguishers.
- Kept separate from the supply total.

**19. Central office contact on documents**

Customer documents show the office phone and email, not the salesperson's personal number.

**20. Technical BOQ with engineer approval**

- Lines that need a specification confirmed are flagged.
- The engineer approves them on a price-free technical list before the quotation can be sent.

**21. Quotation verification QR**

- Every printed quotation has a QR code.
- The customer scans it to confirm the quotation is genuine and current. Apart from the total, none of your prices are shown.

**22. Landed cost**

- Freight, handling and tax you cannot claim back are spread over the items on each purchase bill.
- Minimum prices are worked out on this true cost.

**23. Everything editable by the owner**

- The owner can change every value in Part B from the Settings screens: prices, discount limits, logo, signatory, rates, Form 3 divisions and credit limits.
- No change from us is needed later.

## Part B. The details we need from you

Each item below goes live as soon as we receive it. You can send them one at a time.

### 1. Tally details

- **What this feature is:**
  - The CRM sends your sales invoices, purchase bills, credit and debit notes, receipts and payments to Tally every morning.
  - Receipts you enter in Tally come back to the CRM.
  - A backup is taken before every run.
- **What we need:** the 9 details on the Tally integration requirements form:
  - Tally version
  - where Tally runs
  - company name and start date
  - ledger names
  - voucher types
  - whether vouchers carry accounts only or stock as well
  - your customer and supplier list
  - connection details
  - a test copy of the company, with a backup
- **Why it is needed:**
  - Tally sync currently works only with a practice company. With these details we connect it to your live company.
  - Your entries then reach Tally automatically and correctly, with the right ledgers and GST split, and no double entry.

### 2. NBC building groups

- **What this feature is:**
  - When sales or the site engineer fills in a site survey, the CRM checks the building against the National Building Code (NBC 2016) and the Tamil Nadu Fire & Rescue rules.
  - It lists which fire-protection systems the building needs, each marked Required or Not required: extinguishers, hose reel, wet riser, yard hydrant, sprinklers, fire alarm, water tank and so on.
  - The owner approves the result, and a draft quotation can be made from it.
- **What we need:** a copy of NBC 2016 Part 4, Table 7, for groups B to J. These cover industrial, business, mercantile, educational, storage and other buildings.
- **Why it is needed:**
  - Only group A (residential) is loaded today. For factories, warehouses, offices, hospitals and schools, the survey cannot give an automatic NBC answer, so it sends every decision to the owner.
  - NBC is an official, copyrighted code, so the table must come from the published text.
  - With it, those surveys get an automatic recommendation too. The Tamil Nadu rules are already loaded.

### 3. Pricing

- **What this feature is:**
  - Every item belongs to a price category with a normal markup and a minimum markup.
  - Every project has a minimum total, based on cost, overhead and your target margin.
  - Discounts above the sales limit need approval from operations or the owner.
- **What we need:**
  - markup % and minimum markup % for each price category
  - discount limits (now sales 2%, operations 4%, owner 6%)
  - target margin (now 12%)
  - fixed overhead per project (now ₹0)
- **Why it is needed:**
  - These numbers set the minimum price of every quotation, and who may approve each discount.
  - With your real values, no quotation can go out below your margin by mistake.

### 4. Chakraa Fire offers

- **What this feature is:** fire alarm and fire extinguisher offers print in your Chakraa Fire template layout. Each has a covering letter, Annexure A (supply list), commercial terms, bank details and a signature block.
- **What we need:**
  - logo and letterhead
  - authorised signatory name and designation
  - signature and company stamp, if you want them printed
  - GST number
  - bank details (a cancelled cheque is easiest)
  - your own commercial terms, if they differ from the FA and FE templates
- **Why it is needed:**
  - These details print on every offer and quotation.
  - With them, every document the customer receives looks official, matches your letterhead, and shows the correct GST number and bank account for payment.

### 5. Annexure B and C rates

- **What this feature is:**
  - **Annexure B** offers the customer 1, 2 and 3-year service contract packages, with fees, visits and what each includes.
  - **Annexure C** lists refill rates for the customer's existing extinguishers.
  - Both print with the offer.
- **What we need:**
  - your real service contract prices for 1, 2 and 3 years, for fire alarm and for extinguishers, with what each package includes
  - your current refill rate card, with the refill rate and the hydraulic pressure test (HPT) rate for each extinguisher type and size
- **Why it is needed:**
  - They currently use the rates from your templates.
  - Your real rates make sure every offer quotes the correct service and refill prices.

### 6. Central contact

- **What this feature is:**
  - Customer documents and the quotation verification page show one office phone and email, instead of the salesperson's personal number.
  - The customer scans the QR code on a quotation to check that it is genuine and current.
- **What we need:** one office phone number and one office email.
- **Why it is needed:**
  - All revisions, discounts and payments then come through the office, as your Quotation Reference Pack asks, which prevents side deals.
  - A placeholder is used for now.

### 7. Credit limits

- **What this feature is:** when a quotation is marked as won, the CRM adds the customer's amount already due to the new order and checks the total against their credit limit. If it goes over, only the owner can confirm the order.
- **What we need:** a credit limit for each customer, in Excel, with customer name, limit and credit days. Or one default limit plus a list of exceptions.
- **Why it is needed:**
  - This protects you from building up unpaid dues.
  - Today every customer has no limit, so the check is effectively off.

### 8. Form 3

- **What this feature is:** the fire licence application, Form 3 (Appendix III), is filled in from the site survey and printed for the client to sign.
- **What we need:** confirmation that the default division ("Krishnagiri Division, Krishnagiri") is right, and the other divisions you file in.
- **Why it is needed:** with the correct division, the form is ready to submit without hand corrections.

### 9. New users

- **What this feature is:** two new roles from the Quotation Reference Pack:
  - **Operations** approves discounts above the sales limit and reviews lost quotations.
  - **Coordinator** makes independent follow-up calls on day 1, 5 and 15 after a quotation is sent, and checks every quotation marked as lost.
- **What we need:** the name, mobile number and email of the Operations approver and of the Coordinator.
- **Why it is needed:** both roles must be held by real people before discount approval, follow-up calls and lost checks can work.
