/**
 * v3 help screens: refill reminder history and the daily security check.
 * Targets are data-help ids on /refills/reminders, /refills and /security. Maintainer: Sirah Digital.
 */
import type { HelpScreen } from "../types";

export const remindersSecurityHelpScreens: HelpScreen[] = [
  // ================================================================ refill reminder history
  {
    route: "/refills/reminders",
    title: "Refill reminder history",
    intro: "Every reminder email sent to customers before a refill or pressure test was due, and every overdue notice.",
    topics: [
      {
        id: "refill-reminders-history",
        title: "See which reminders went to customers",
        summary: "Check when each customer was reminded and whether the email went out.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: "/refills/reminders",
        steps: [
          { target: "reminders-list", text: "Each row is one reminder: when it went, how many days before the due date, and the email result.", action: { kind: "look" } },
          { target: "reminders-kind-filter", text: "Click Refill or Pressure test to see only that kind.", action: { kind: "click" } },
          { target: "reminders-customer-filter", text: "Pick a customer to see only their reminders.", action: { kind: "click" } },
          { target: null, text: "Not emailed means the customer has no email address or automatic reminders are off. Call them instead." },
        ],
        tips: [
          "Saved, not sent means email sending is not set up yet. The email is kept on the Emails screen.",
          "Recording a refill moves the due date forward, so the reminders start again for the next due date.",
        ],
      },
      {
        id: "refill-reminders-customer",
        title: "Check the reminders one customer got",
        summary: "Open the refill tracker for a customer to see their reminder emails under the list.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: "/refills",
        steps: [
          { target: "refills-customer", text: "Pick the customer in the refill tracker filters.", action: { kind: "click" } },
          { target: "refills-customer-reminders", text: "Reminders sent to this customer are listed under their extinguishers.", action: { kind: "look" }, path: "/refills?customerId=1" },
          { target: "refills-reminder-history", text: "Click Reminders sent to see the full history for everyone.", action: { kind: "click" }, path: "/refills?customerId=1" },
        ],
      },
      {
        id: "refill-reminders-change-days",
        title: "Change when reminders are sent",
        summary: "Set how many reminders go out and how many days before the due date, without calling Sirah Digital.",
        roles: ["admin"],
        captureAs: "admin",
        capturePath: "/refills/reminders",
        steps: [
          { target: "reminders-settings", text: "Click Reminder days to open the automation settings.", action: { kind: "click" } },
          { target: null, text: "Find the Refill and HPT Reminder Agent card.", path: "/agents" },
          { target: null, text: "Type the days before the due date for each reminder, for example 45, 30, 15 and 2. Set 0 to turn one off.", path: "/agents" },
          { target: null, text: "Choose whether to email the customer and whether to tell the owner when a refill expires.", path: "/agents" },
          { target: null, text: "Click Save settings. The next morning run uses the new days.", path: "/agents" },
        ],
        tips: ["A customer added late gets only the most recent reminder, never several at once."],
      },
    ],
  },

  // ================================================================ security checks
  {
    route: "/security",
    title: "Security checks",
    intro: "A check runs every morning. If anything looks wrong, an email goes to Sirah Digital and your team, so everyone sees the same thing.",
    topics: [
      {
        id: "security-read-results",
        title: "Read today's security check",
        summary: "See the last result, what needs attention and what to do about it.",
        roles: ["admin"],
        captureAs: "admin",
        capturePath: "/security",
        steps: [
          { target: "security-status", text: "The tiles show the last result and how many things need attention.", action: { kind: "look" } },
          { target: "security-findings", text: "Urgent and check items come first. Each one says what to do.", action: { kind: "look" } },
          { target: "security-history", text: "Past checks show how things changed day by day.", action: { kind: "look" } },
        ],
        tips: ["Each problem also appears in Alerts for the admin and clears itself once the next check finds it fixed."],
      },
      {
        id: "security-set-recipients",
        title: "Choose who gets the security email",
        summary: "Add the email addresses that should receive the daily report.",
        roles: ["admin"],
        captureAs: "admin",
        capturePath: "/security",
        steps: [
          { target: "security-recipients", text: "Who gets the report is set here.", action: { kind: "look" } },
          { target: "security-recipients-input", text: "Type the email addresses, separated by commas.", action: { kind: "type", text: "owner@example.com, team@example.com" } },
          { target: "security-recipients-save", text: "Click Save recipients.", action: { kind: "click" } },
        ],
        tips: ["If nobody is added, the report goes to the company email from Settings."],
      },
      {
        id: "security-run-now",
        title: "Run the security check now",
        summary: "Run the check straight away, for example after fixing something.",
        roles: ["admin"],
        captureAs: "admin",
        capturePath: "/security",
        steps: [
          { target: "security-run", text: "Click Run check now.", action: { kind: "click" } },
          { target: "security-findings", text: "The findings update when the check finishes.", action: { kind: "look" } },
        ],
        tips: ["The same result is emailed only once a day, so running it again does not send repeat emails."],
      },
    ],
  },
];
