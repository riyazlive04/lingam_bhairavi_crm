# Client review and scope discussion: Meeting Notes

| | |
|---|---|
| Date | 30 November 2026, 8:45 pm IST (about 58 minutes) |
| Attendees | Linga Bhairavi: Rajagopalan (operations, stock and sales), Sudha (joined at 15:00). Sirah Digital: Riyaz, Haja |
| Recording | `hyd-hidn-ert (2026-11-30 20_45 GMT+5_30).mp4` |
| Transcript | [2026-11-30-client-review-transcript.md](2026-11-30-client-review-transcript.md) |
| Previous meeting | [2026-11-20-kickoff-meeting.md](2026-11-20-kickoff-meeting.md) |
| Status | All 9 items built and deployed (v3, 1 Dec 2026). Tally tested against a simulator; NBC loaded for Group A |

## Executive summary

We demoed the live CRM: the daily summary, automation agents, quotations with BOQ import and templates, orders and delivery, returns and purchase orders. Rajagopalan was happy with the demo flow. He asked for configurable, repeated refill reminders that email the customer. His biggest pain is stock running short when several orders need the same item.

Sudha joined later. She has built a similar system before and could not get staff to use it, so she wanted to know how we will handle training, live support and data security. She then raised four larger needs:

- live Tally integration (CSV export and import "did not work" for them)
- lead capture from first enquiry to closed project
- a purchase advisor that suggests what to buy and from which vendor, using past purchases
- clear project estimates and margins before negotiating

Rajagopalan added a recommender that drafts the fire-system requirement from building details under NBC 2016 and the Tamil Nadu Fire Act. Today that work takes his time and 10 to 15 days of lead time per quotation.

We committed to:

- configurable refill reminders with customer emails
- a speed-up of the app
- a proof of concept (POC) of the purchase advisor for the next meeting
- a daily security check whose emails also go to the client

Tally and the NBC recommender were flagged as outside the agreed price, to be scoped internally and confirmed.

## What they said, by topic

| # | Topic | What they asked for | Time |
|---|---|---|---|
| 1 | Refill reminders | Remind several times before the due date (for example 45, 30, 15 and 2 days), then flag as expired. Auto-email the customer. The days and the number of reminders must be changeable by admin without calling us. | 00:00 to 01:40 |
| 2 | Speed | The app felt slow during the demo. We said we are optimising it. | 03:20 |
| 3 | Stock shortfall across orders | "I have 3 NRVs, 3 orders need 4." The system must warn when the 2nd or 3rd sales order makes an item short, so purchase is raised in time. They do **not** want reorder levels: the aim is to keep little stock. Cancelling an order must free the stock. | 10:00 to 15:00, 37:30 to 38:45 |
| 4 | Training and support | Their earlier system failed on staff training. The 2-day onsite training (in proposal) plus in-app help. | 15:50 to 19:10 |
| 5 | Security transparency | Tell them if anything is exposed. We offered a daily security check that emails our team and theirs. | 19:10 to 20:25 |
| 6 | "Agents" | Sudha noted that reminders are workflow rules, not agents. We agreed. Their idea of an agent is an advisor, with a human taking the final action. | 20:50 to 21:40 |
| 7 | Purchase advisor (POC agreed) | When an order needs stock, suggest the quantity to buy and the vendors to call, based on history: price trend, who is cost-effective, who is reliable, who has stock. This replaces asking Jagan every time. Suggestions only, no automatic action. Also suggest stock for the coming months from past orders. Show a small POC with sample data at the next meeting. | 21:40 to 27:30 |
| 8 | Tally | They use Tally for payables and receivables. Want live sync through Tally Cloud, not CSV, because manual import and export get missed and the data drifts. We said it is not in this price; Jagan to discuss. | 28:00 to 30:50, 55:50 |
| 9 | Lead to closure flow | Walk-in, phone or Google enquiry, existing client, Chennai branch, cold call. Product or service. Lead, then quotation sent, negotiated (₹10,000 to ₹9,500), approved, becomes a project, delivered, payment chased after 2, 3 and 5 days, closed. | 30:50 to 35:50 |
| 10 | NBC fire-system recommender | Sales team visits a site and answers set questions: occupancy group (A to F, e.g. commercial, institutional, industrial), area, floors, height bands (10, 12, 15, 18 m), basement, side setbacks, LT or HT supply. The system recommends what is required as per NBC 2016 and the TN Fire Act Form 3, so Rajagopalan only has to say yes or no. He will share the PDFs (sent to the group). We said drawings cannot be read reliably, but a question-based approach works. About 90% of cases have a clear answer. | 40:25 to 54:35 |
| 11 | Estimate and margin before negotiating | With every quotation, a project estimate: total cost and margin. When the customer decides a month later, recheck today's prices (pipe is the big one; ±2 to 4% decides the discount). They take crore-value projects and do not know the final margin. P&L "is not working out" for them. | 50:00 to 52:55 |

## Decisions

- Refill reminder timings and count will be admin settings.
- We will show a POC of the purchase advisor at the next meeting ("only this agent").
- Tally live integration is not in the current price. Jagan will discuss it with us.
- Scope will be confirmed in writing before more building, so it does not keep changing.

## Action items

### Carried forward from 2026-11-20-kickoff-meeting.md
- [x] A-14: Friday meeting with Sudha (held on 30 Nov as this meeting)

### New
- [ ] A-15 (Sirah): Write a revised scope note: what is included, what is extra, prices and timelines.
- [x] A-16 (Sirah): Configurable refill reminders with customer email.
- [x] A-17 (Sirah): Speed up the app.
- [x] A-18 (Sirah): Purchase advisor POC for the next meeting.
- [x] A-19 (Sirah): Daily security check emailing Sirah and the client.
- [ ] A-20 (LBE): Share NBC 2016, TN Fire Act and Form 3 PDFs and the sample industrial drawing (said to be shared in the group).
- [ ] A-21 (LBE): Tally details: version, hosting (Tally on cloud provider), what must sync. Jagan to discuss.
- [ ] A-22 (LBE): Vendor and client master lists, and past purchase history if available, for the advisor.
- [ ] A-23 (both): Schedule the next meeting (talk "tomorrow" was suggested).

## Open questions

1. Which Tally edition and cloud provider, and which records must sync each way?
2. Is there past purchase data (Tally or Excel) to base vendor suggestions on, or does the advisor learn from new entries?
3. For the NBC recommender: who signs off the rule table (Rajagopalan), and which occupancy groups first?
4. Hosting: in the meeting we said "self-hosted Postgres on a VPS". The demo is on Vercel with Neon. We need to settle the production hosting before go-live.

## Revision history

| Version | Date | Change | By |
|---|---|---|---|
| 1 | 2026-12-01 | Skeleton generated from recording | transcribe_meeting.py |
| 2 | 2026-12-01 | Notes written from the transcript; build plan proposed | Sirah Digital |
| 3 | 2026-12-01 | All 9 items built (REQ-059 to REQ-067); A-16 to A-19 done | Sirah Digital |
