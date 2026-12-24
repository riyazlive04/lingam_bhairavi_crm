/**
 * Help content for the Leads screens (enquiry to closure). Targets are data-help ids on
 * src/app/(app)/leads/**. Maintainer: Sirah Digital.
 */
import type { HelpScreen } from "../types";

const OPEN_LEAD = "{first:/leads?status=contacted|/leads/\\d+}";
const WON_LEAD = "{first:/leads?status=won|/leads/\\d+}";

export const leadsHelpScreens: HelpScreen[] = [
  // ================================================================ list and pipeline
  {
    route: "/leads",
    title: "Leads",
    intro: "Every enquiry from the first call to a closed project: walk-ins, phone calls, Google, referrals, the Chennai branch and cold calls.",
    topics: [
      {
        id: "leads-find",
        title: "Find a lead and see the pipeline",
        summary: "Filter by status, search by name or phone, and switch to the pipeline to see value at each stage.",
        roles: ["admin", "sales", "accounts"],
        captureAs: "sales",
        capturePath: "/leads",
        steps: [
          { target: "leads-metrics", text: "See new leads this week, calls due today and your conversion rate.", action: { kind: "look" } },
          { target: "leads-status-filters", text: "Click a status, for example New, to see only those leads.", action: { kind: "click" } },
          { target: "list-search", text: "Search by name, company, phone or city.", action: { kind: "type", text: "Hosur" } },
          { target: "tab-pipeline", text: "Click Pipeline to see every stage with its count and value.", action: { kind: "click" } },
          { target: "leads-pipeline", text: "Each column is a stage. Red cards have a late follow-up.", action: { kind: "look" }, path: "/leads?tab=pipeline" },
          { target: "leads-by-source", text: "See which source brings the most won business.", action: { kind: "look" }, path: "/leads?tab=pipeline" },
        ],
      },
      {
        id: "leads-calls-today",
        title: "See which leads to call today",
        summary: "One filter shows every lead whose follow-up is due today or already late.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: "/leads",
        steps: [
          { target: "leads-metric-due", text: "Click Follow-ups due today.", action: { kind: "click" } },
          { target: "leads-list", text: "Late follow-ups show in red with the number of days.", action: { kind: "look" }, path: "/leads?due=due" },
          { target: "leads-first-row", text: "Open a lead to call and log what happened.", action: { kind: "click" }, path: "/leads?due=due" },
        ],
        tips: ["The Lead Follow-up Agent also sends you an alert for each lead that is due."],
      },
    ],
  },

  // ================================================================ capture
  {
    route: "/leads/new",
    title: "New lead",
    intro: "A quick form for the counter or the phone. Pick Introduction or Enquiry and whose lead it is (Lead of), then a name and a phone number are enough to start.",
    topics: [
      {
        id: "leads-capture-walk-in",
        title: "Capture a walk-in enquiry",
        summary: "Save the customer's name, phone and what they need in under a minute.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: "/leads",
        steps: [
          { target: "leads-new", text: "Click New lead.", action: { kind: "click" } },
          { target: "lead-form-type", text: "Click Enquiry: the customer walked in, so they came to us first. Pick Introduction when we approached them first.", action: { kind: "click" }, path: "/leads/new" },
          { target: "lead-form-lead-of", text: "In Lead of, pick whose lead this is, for example yourself.", action: { kind: "click" }, path: "/leads/new" },
          { target: "lead-form-name", text: "Type the customer's name.", action: { kind: "type", text: "Karthikeyan R" }, path: "/leads/new" },
          { target: "lead-form-phone", text: "Type the phone number. You are warned if it matches a customer or an open lead.", action: { kind: "type", text: "98420 11457" }, path: "/leads/new" },
          { target: "lead-form-source", text: "Walk-in is already picked. Change it if they called or found you on Google.", action: { kind: "click" }, path: "/leads/new" },
          { target: "lead-form-interest", text: "Pick product, service or project.", action: { kind: "click" }, path: "/leads/new" },
          { target: "lead-form-requirement", text: "Write what they need.", action: { kind: "type", text: "5 ABC 6 kg extinguishers" }, path: "/leads/new" },
          { target: "lead-form-save", text: "Click Save lead. The follow-up is set for tomorrow.", action: { kind: "click" }, path: "/leads/new" },
        ],
        tips: ["If the phone matches an existing customer, click Link so the lead joins their history."],
      },
      {
        id: "leads-capture-branch",
        title: "Record a call back request from the Chennai branch",
        summary: "When the branch says a client called, log it as a branch enquiry with a follow-up date.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: "/leads/new?source=branch",
        steps: [
          { target: "lead-form-type", text: "Click Enquiry: the client asked the branch to call back.", action: { kind: "click" } },
          { target: "lead-form-lead-of", text: "In Lead of, pick whose lead this is.", action: { kind: "click" } },
          { target: "lead-form-source", text: "Branch enquiry is picked and Chennai is filled in.", action: { kind: "look" } },
          { target: "lead-form-name", text: "Type the client's name.", action: { kind: "type", text: "Revathi S" } },
          { target: "lead-form-phone", text: "Type the number to call back.", action: { kind: "type", text: "98844 12763" } },
          { target: "lead-form-next-date", text: "Set when to call them back.", action: { kind: "click" } },
          { target: "lead-form-save", text: "Click Save lead.", action: { kind: "click" } },
        ],
      },
    ],
  },

  // ================================================================ detail
  {
    route: "/leads/[id]",
    title: "Lead",
    intro: "One enquiry: its journey from customer to quotation, project and payment, every call logged, and the next follow-up.",
    topics: [
      {
        id: "leads-log-call",
        title: "Log a call and set the next follow-up",
        summary: "Write what the customer said and pick the next date. A new lead becomes Contacted.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: OPEN_LEAD,
        steps: [
          { target: "lead-log-activity", text: "Click Log a call.", action: { kind: "click" } },
          { target: "lead-activity-mode", text: "Pick how you contacted them: call, WhatsApp, visit or email.", action: { kind: "click" } },
          { target: "lead-activity-outcome", text: "Pick the outcome, for example Asked to call back.", action: { kind: "click" } },
          { target: "lead-activity-notes", text: "Write what they said.", action: { kind: "type", text: "Wants price with installation" } },
          { target: "lead-activity-next", text: "Pick the next follow-up date.", action: { kind: "click" } },
          { target: "lead-activity-save", text: "Click Save activity. It shows in the activity list.", action: { kind: "click" } },
        ],
      },
      {
        id: "leads-create-quotation",
        title: "Turn a lead into a quotation",
        summary: "One click creates the customer if needed and opens a new quotation for this lead.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: OPEN_LEAD,
        steps: [
          { target: "lead-journey", text: "The journey shows what is done and the next step.", action: { kind: "look" } },
          { target: "lead-create-quote", text: "Click Create quotation.", action: { kind: "click" } },
          { target: "quote-customer-select", text: "The customer is already picked.", action: { kind: "look" }, path: "/quotations/new?customerId=1" },
          { target: "quote-start-choice", text: "Pick the standard BOQ, then enter quantities.", action: { kind: "click" }, path: "/quotations/new?customerId=1" },
          { target: null, text: "Save the quotation. The lead moves to Quoted and follows the quotation from then on." },
        ],
        tips: ["When the quotation is marked sent, in negotiation, won or lost, the lead follows by itself."],
      },
      {
        id: "leads-mark-lost",
        title: "Mark a lead lost",
        summary: "Close a lead that will not buy, with the reason, so the conversion figures stay honest.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: OPEN_LEAD,
        steps: [
          { target: "lead-mark-lost", text: "Open Mark lost at the bottom of the page.", action: { kind: "click" } },
          { target: "lead-lost-reason", text: "Write why, for example chose a cheaper vendor.", action: { kind: "type", text: "Chose a cheaper local vendor" } },
          { target: "lead-lost-save", text: "Click Mark lead lost. You can reopen it later from More.", action: { kind: "click" } },
        ],
      },
      {
        id: "leads-follow-journey",
        title: "Follow a lead to project and payment",
        summary: "See the quotation, the project and what is still owed, all from the lead.",
        roles: ["admin", "sales", "accounts"],
        captureAs: "sales",
        capturePath: WON_LEAD,
        steps: [
          { target: "lead-journey", text: "Each step links to its record: customer, quotation, project and payment.", action: { kind: "look" } },
          { target: "lead-history", text: "Every call, visit and status change is listed here.", action: { kind: "look" } },
          { target: "lead-details", text: "Contact details and the original requirement.", action: { kind: "look" } },
        ],
      },
    ],
  },
];
