# Proposal: two AI agents for Linga Bhairavi CRM

Prepared by Sirah Digital for Jagan, Linga Bhairavi Enterprise, Hosur · 9 December 2026

## 1. Why this document

In the 2 December meeting you asked us to plan both pieces of work and tell you how they would be done: "plan both… I'll pay" and "plan it and tell me how". You also said Tally sync comes first, and the AI work follows.

This document covers the two pieces:

1. **Purchase advisor and price negotiation.** It tells you which vendor to buy from, at what price, and how much discount you can give a customer.
2. **Full AI fire-system recommendation.** The site survey goes to you as a ready draft recommendation, so you only review and approve.

Both build on what the CRM already does today. Nothing here changes how Tally sync is planned.

## 2. Where we are today

| Area | Already in the CRM | Still rule-based or missing |
| --- | --- | --- |
| Buying | Purchase advisor ranks vendors on price, on-time delivery and stock for the next 3 months; price history per item | No written advice on what price to ask for, no negotiation brief |
| Selling | Quotation estimate shows quoted against actual cost, the margin and the discount room | No advice on which discount to offer for this customer |
| Site survey | 5-step survey, NBC rule table, Tamil Nadu state rules, drawings and photos, "AI second opinion" | The AI only comments. It does not draft the full recommendation |
| TN Fire Act | 61 rows drafted from the TNFRS document, waiting for your approval | Not yet live on surveys |

The purchase-advisor demo for Ma'am is planned for the next meeting. It uses the rule-based advisor that already exists. The AI part below is the next step after that demo.

## 3. Agent 1: Purchase advisor and price negotiation

### What it does

When your team is about to raise a purchase order, the agent gives a short, written brief:

- **Which vendor**, and why (price, delivery record, stock).
- **What price to ask for**: the lowest price this vendor gave in the past, the price other vendors gave, and whether prices for this item have been rising or falling.
- **What to say**: two or three negotiation points, such as "Vendor A gave ₹X for this item in August; Vendor B is quoting 6% lower".

On the selling side, when a customer asks for a discount on a quotation, the agent says how far you can go while keeping your minimum margin, and how big a discount you gave similar customers before.

### An example from your business

Store needs 40 lengths of 80 mm MS pipe for a factory job. The agent says:

> "Buy from Vendor A. Their last three bills were ₹X to ₹Y a length, and they delivered on time 9 times out of 10. Vendor B is cheaper by about 4%, but was late on 3 of the last 5 orders. Pipe prices have gone up about 3% in 3 months. Ask Vendor A for ₹X, their August price."

### Data it uses (all already in the CRM)

- Vendors, vendor items and their rates
- Purchase orders, purchase bills, goods received (on-time delivery)
- Price history per item
- Stock, open sales orders and quotations (what you need and when)
- Quotation estimates, margins and past discounts

No new data entry is needed. Once Tally sync is on, the advice gets better, because every bill entered in Tally also counts.

### What stays with your team

- The agent **never** sends anything to a vendor or a customer.
- It **never** changes a price on a purchase order or a quotation. It only advises; your team decides.
- Discounts below your minimum margin still need your approval, as today.

## 4. Agent 2: Full AI fire-system recommendation

### What it does

Today your site engineer answers the survey, the rule table gives the systems, and the AI only comments. In the full version:

1. The site engineer fills the survey and adds drawings and photos, as today.
2. The agent reads everything (answers, drawings, photos, the NBC and TN Fire Act rule rows, and your notes on past jobs) and prepares a **draft recommendation**: systems, rough quantities, points to check on site, and the rule page each line comes from.
3. You open it, change what is wrong and click **Approve**. In the meeting we said this could cut your time on each survey by up to 80%.

### An example

A G+3 factory in Hosur, 2,400 m², with a basement. The draft says:

> "From the TNFRS Group G rows: wet riser, yard hydrant, sprinklers and manual call points are required (TNFRS page 82). Rough quantities from the drawing: about 24 extinguishers, 6 hose reels. Check on site: the approach road is entered as 4 m, but the photo shows a wider gate; please re-measure."

### Data it uses

- Survey answers, drawings and photos (already in the CRM)
- The NBC and TN Fire Act rule table (NBC is loaded; the TN rows are drafted and waiting for your approval)
- Your past approved surveys and quotations, so it learns how you usually decide

### What stays with you

This is life-safety work, so the rules do not change:

- **Required or not required always comes from the rule table**, never from the AI's own opinion. If the AI disagrees with the table, it says so as a point to check, and you decide.
- **Nothing goes to a customer until you approve it.**
- Every approved recommendation keeps a record of what the AI drafted and what you changed.

## 5. Plan and effort

Tally sync stays first, as you asked. The weeks below are working weeks for our team. They start after Tally sync is live, unless you tell us otherwise.

| Phase | What | Effort | Needs from LBE |
| --- | --- | --- | --- |
| 0 | Purchase-advisor demo for Ma'am (rule-based, already built) | Next meeting | Ma'am's time |
| 1 | Purchase agent: written vendor brief and price-to-ask on the purchase advisor page | 2 weeks | 10 to 15 real recent purchases to check against |
| 2 | Discount advice on quotations (selling side) | 1 week | Your minimum margin per product group |
| 3 | Approve the TN Fire Act rows and load them | 1 week | Your review of the 61 rows |
| 4 | NBC agent: full draft recommendation from survey, drawings and rule table, with Approve and Change | 3 to 4 weeks | 3 or 4 past surveys with your final decision |
| 5 | Test on your 20 to 30 random cases, compare with your answers, tune | 2 to 3 weeks | About 2 to 3 hours of your time each week |

Total: about **9 to 11 weeks** of work. Phases 1–2 and 3–5 can run side by side if you want both sooner.

As we said in the meeting, it will not be right in one go. It gets better as it sees more of your decisions, so your input in phases 4 and 5 matters most.

## 6. Running cost

The AI runs on a paid API (Anthropic's Claude), billed per use. As discussed on 2 December, this is separate from a ChatGPT or Claude monthly plan. The model is the same; only the billing differs. What drives the cost:

| Driver | Purchase agent | NBC agent |
| --- | --- | --- |
| When it runs | Only when someone clicks "Get advice" | Only when a survey is sent for review |
| Size of each request | Small: one item's history and a few vendors | Larger: survey, rule rows, and drawings and photos (images cost more than text) |
| Cost per click (estimate) | Low: a few rupees | Higher: tens of rupees with drawings |
| How many per month | Depends on how many POs and quotations you raise | Depends on how many surveys you do |

These per-click figures are estimates. We will measure the real cost in phase 1 and phase 4 and send you a monthly figure before anything is switched on for everyday use. We will also set a **monthly spending cap** on the API account, so the bill cannot run away.

Hosting does not change; the CRM runs where it runs today.

## 7. What we need from LBE

1. **An API account** for the AI provider, in LBE's name and paid by LBE, or we set it up and bill you at cost. Your choice (see section 9).
2. **Your review of the 61 TN Fire Act rows**, and confirmation that the 2009 TNFRS document is still current.
3. **3 or 4 past surveys** with the final systems you chose, and the 20 to 30 test cases you mentioned.
4. **Minimum margin** per product group, for discount advice.
5. **Tally sync live** (the 9 details Rajagopal sir is arranging), so purchase data is complete.
6. **About 2 to 3 hours a week** from you during phases 4 and 5.

## 8. Risks

| Risk | What we do about it |
| --- | --- |
| The AI states something wrong with confidence | It only drafts. You approve. Required or not required always comes from the rule table. |
| Too little purchase history for some items | The brief says "not enough history" instead of guessing |
| Drawings are unclear or handwritten | It lists what it could not read as points to check on site |
| Cost goes higher than expected | Runs only on a click, with a monthly cap and a monthly report |
| Business data sent to an outside AI service | Only the data needed for that one request is sent. The API provider does not use API data to train its models by default. No customer phone numbers or bank details are sent. |
| Team does not use it | Short training video and SOP for each agent, as for the rest of the CRM |

## 9. Decisions we need from you

1. **Order:** purchase agent first, NBC agent first, or both side by side after Tally?
2. **API account:** in LBE's name, or set up by us and billed to you at cost?
3. **Monthly spending cap** on the AI account (a figure you are comfortable with for the pilot).
4. **Discount advice:** do you want the selling-side discount advice (phase 2), or only the buying side?
5. **TN Fire Act rows:** a date for your review of the 61 rows.
6. **Who approves** AI-drafted survey recommendations: only you, or also Rajagopal sir?

Once we have these answers, we will send a fixed quote and start dates.
