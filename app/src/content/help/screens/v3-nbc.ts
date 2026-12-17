/**
 * Help for the site survey and NBC check screens. Targets are data-help ids on the /site-surveys pages.
 * Maintainer: Sirah Digital.
 */
import type { HelpScreen } from "../types";

const AWAITING_SURVEY = "{first:/site-surveys?status=recommended|/site-surveys/\\d+}";
const APPROVED_SURVEY = "{first:/site-surveys?status=approved|/site-surveys/\\d+}";

export const nbcHelpScreens: HelpScreen[] = [
  {
    route: "/site-surveys",
    title: "Site survey & NBC",
    intro: "Every site survey with its NBC check and where it stands: draft, awaiting the owner, approved or quoted.",
    topics: [
      {
        id: "site-surveys-find",
        title: "Find a survey and see where it stands",
        summary: "Use the status pills to see what waits for the owner and what is ready for a quotation.",
        roles: ["admin", "sales", "engineer"],
        captureAs: "sales",
        capturePath: "/site-surveys",
        steps: [
          { target: "survey-status-filters", text: "Click Awaiting owner to see surveys the owner has not confirmed yet.", action: { kind: "click" } },
          { target: "survey-list", text: "The NBC check column shows Clear or Owner review for each survey.", action: { kind: "look" } },
          { target: "survey-first-row", text: "Click a survey number to open it.", action: { kind: "click" } },
        ],
      },
    ],
  },
  {
    route: "/site-surveys/new",
    title: "New site survey",
    intro: "Answer the questions at the building, one short step at a time. It works on a phone.",
    topics: [
      {
        id: "site-surveys-fill",
        title: "Fill a site survey at the building",
        summary: "Answer the set questions and the NBC check lists the fire protection systems required.",
        roles: ["admin", "sales", "engineer"],
        captureAs: "sales",
        capturePath: "/site-surveys/new",
        steps: [
          { target: "survey-customer", text: "Pick the customer, or add a new one.", action: { kind: "click" } },
          { target: "survey-project", text: "Type the project name.", action: { kind: "type", text: "Skyline Residency, Tower C" } },
          { target: "survey-state", text: "Pick the state the building is in. Tamil Nadu adds the state fire rules next to NBC.", action: { kind: "look" } },
          { target: "survey-next", text: "Click Next and pick what the building is used for, then the kind of building.", action: { kind: "click" } },
          { target: "survey-steps", text: "In Building, enter the height from the ground to the terrace floor. Switch to feet or sq ft if the client gives those.", action: { kind: "look" } },
          { target: "survey-steps", text: "In Access and power, enter the setbacks on each side and LT or HT supply.", action: { kind: "look" } },
          { target: "survey-steps", text: "On the last step, check the preview, then click Save and see recommendation.", action: { kind: "look" } },
        ],
        tips: [
          "You can type areas the way the client says them, for example 1.5 lakh sq ft.",
          "If you are not sure of the kind of building, pick Not sure. The owner will decide.",
          "Start from a lead to link the survey to it.",
        ],
      },
    ],
  },
  {
    route: "/site-surveys/[id]",
    title: "Site survey",
    intro: "The NBC recommendation for this building, the owner's approval and the draft quotation.",
    topics: [
      {
        id: "site-surveys-read",
        title: "Read the recommendation",
        summary: "See which systems are required, the water and pump figures and what the owner must check.",
        roles: ["admin", "sales", "engineer"],
        captureAs: "sales",
        capturePath: AWAITING_SURVEY,
        steps: [
          { target: "survey-systems", text: "Each system shows Required, Not required or Check.", action: { kind: "look" } },
          { target: "survey-confidence", text: "Clear means one NBC row fits with no notes. Owner review means the owner must look.", action: { kind: "look" } },
          { target: "survey-source", text: "This line shows the row of NBC Table 7 that was used.", action: { kind: "look" } },
          { target: "survey-water", text: "Water tank and pump figures come from the same row.", action: { kind: "look" } },
          { target: "survey-checks", text: "Checks for the owner list what the table could not decide.", action: { kind: "look" } },
          { target: "survey-files", text: "Drawings and site photos for this building. Click one to open it.", action: { kind: "look" } },
        ],
        tips: [
          "The system only applies rows of the rule table. It never guesses a requirement.",
          "When state rules are loaded for the building's state, a second section shows them next to NBC. Where the two differ, the owner picks.",
          "Add drawings or photos picks files from the phone or computer. Phone photos are made smaller before upload. Up to 15 files of 4 MB each.",
        ],
      },
      {
        id: "site-surveys-send",
        title: "Send a survey to the owner",
        summary: "When the answers are complete, send the survey for the owner's yes or no.",
        roles: ["sales", "engineer"],
        captureAs: "sales",
        capturePath: "{first:/site-surveys?status=draft|/site-surveys/\\d+}",
        steps: [
          { target: "survey-edit", text: "Click Edit answers if anything is missing.", action: { kind: "look" } },
          { target: "survey-send-approval", text: "Click Send for owner approval.", action: { kind: "click" } },
        ],
      },
      {
        id: "site-surveys-approve",
        title: "Approve a recommendation as owner",
        summary: "Say yes to the list, or change any system and add a note.",
        roles: ["admin"],
        captureAs: "admin",
        capturePath: AWAITING_SURVEY,
        steps: [
          { target: "survey-checks", text: "Read the checks for the owner first.", action: { kind: "look" } },
          { target: "survey-owner-decision", text: "If the list is right, click Approve as recommended.", action: { kind: "look" } },
          { target: "survey-change", text: "To change a system, open Change systems and pick Required or Not required.", action: { kind: "click" } },
          { target: "survey-approve-note", text: "Write a short note on what you changed.", action: { kind: "type", text: "Sprinkler needed as per Note 4 for this building" } },
          { target: "survey-change-approve", text: "Click Change and approve.", action: { kind: "click" } },
        ],
      },
      {
        id: "site-surveys-quote",
        title: "Create the quotation from a survey",
        summary: "After approval, make a draft quotation with one section for each required system.",
        roles: ["admin", "sales"],
        captureAs: "sales",
        capturePath: APPROVED_SURVEY,
        steps: [
          { target: "survey-systems", text: "Check the approved list of systems.", action: { kind: "look" } },
          { target: "survey-create-quote", text: "Click Create draft quotation.", action: { kind: "click" } },
          { target: null, text: "The quotation opens as a draft. Enter quantities and check prices before sending." },
          { target: "survey-print", text: "Click Print for client to send the one-page recommendation.", action: { kind: "click" } },
        ],
        tips: ["A system without a standard BOQ gets one line to measure, so nothing is missed."],
      },
      {
        id: "site-surveys-layout-print",
        title: "Print the layout drawing on a drawing sheet",
        summary: "Print a marked-up building layout on an A3 or A4 drawing sheet with the legend and the customer's details.",
        roles: ["admin", "sales", "engineer"],
        captureAs: "engineer",
        capturePath: "{first:/site-surveys|/site-surveys/\\d+}",
        steps: [
          { target: "survey-file-add", text: "Add the marked-up layout as a photo, or as a PNG or JPEG export of the drawing.", action: { kind: "click" } },
          { target: "survey-files", text: "Each photo or image shows a Print layout button.", action: { kind: "look" } },
          { target: "survey-file-layout", text: "Click Print layout. The drawing sheet opens with the customer, project and survey filled in.", action: { kind: "click" } },
        ],
        tips: [
          "A PDF cannot go on the sheet. Take a photo of the drawing, or export the page as PNG, and add that.",
          "The legend and the standard notes are the same on every sheet. The owner changes them in Settings > Documents.",
        ],
      },
    ],
  },
  {
    route: "/site-surveys/[id]/files/[fileId]/layout",
    title: "Layout drawing sheet",
    intro: "The survey layout on an engineering drawing sheet, with the legend, notes and title block. Only the sheet is printed.",
    topics: [
      {
        id: "site-surveys-layout-sheet",
        title: "Set up and print the layout sheet",
        summary: "Pick the paper, turn the drawing if needed, check the title block and print.",
        roles: ["admin", "sales", "engineer"],
        captureAs: "engineer",
        capturePath: "{first:/site-surveys|/site-surveys/\\d+}",
        steps: [
          { target: "layout-paper", text: "Pick A3 (the standard drawing sheet) or A4.", action: { kind: "click" } },
          { target: "layout-rotate", text: "Turn the drawing left or right until it reads the right way up.", action: { kind: "click" } },
          { target: "layout-fields", text: "Open Title block for this print to change the drawing title, number, scale, revision, date and names.", action: { kind: "click" } },
          { target: "layout-notes", text: "Type any notes for this print only, one per line.", action: { kind: "type", text: "Hydrant line to be laid underground" } },
          { target: "layout-print", text: "Click Print or save PDF.", action: { kind: "click" } },
        ],
        tips: [
          "Your choices are kept in the page address, so a saved link prints the same sheet again.",
          "Drawn by is the engineer who made the survey. Approved by is the owner once the survey is approved.",
          "In the print window, keep the paper size the same as the sheet and the scale at 100%.",
        ],
      },
    ],
  },
  {
    route: "/site-surveys/rules",
    title: "NBC rule table",
    intro: "The rows of NBC 2016 Part 4 Table 7 the survey applies. Only the owner can change them.",
    topics: [
      {
        id: "site-surveys-rules",
        title: "Update the rule table",
        summary: "Edit a row, add a row from the printed table or turn a row off.",
        roles: ["admin"],
        captureAs: "admin",
        capturePath: "/site-surveys/rules",
        steps: [
          { target: "rule-table", text: "Rows are grouped by occupancy, with R or NR for each system.", action: { kind: "look" } },
          { target: "rule-edit", text: "Click Edit on a row to change a cell, a figure or a note number.", action: { kind: "click" } },
          { target: "rule-add", text: "Click Add rule to type a new row from the printed table.", action: { kind: "look" }, path: "/site-surveys/rules" },
          { target: "rule-template-map", text: "Pick the standard BOQ for each system, used for draft quotations.", action: { kind: "look" }, path: "/site-surveys/rules" },
          { target: "rule-template-save", text: "Click Save quotation settings.", action: { kind: "click" }, path: "/site-surveys/rules" },
        ],
        tips: [
          "Open surveys pick up a change when someone clicks Check again on the survey.",
          "To add a state rule, set Applies in to the state and Source name to the act, for example TN Fire Act.",
        ],
      },
    ],
  },
];
