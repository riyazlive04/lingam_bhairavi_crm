/**
 * Contextual help: types shared by the help panel, the animated step player,
 * the live spotlight tour and the screenshot capture script.
 * Maintainer: Sirah Digital.
 *
 * HOW IT FITS TOGETHER
 * 1. Writers add HelpScreen entries (one per route pattern) in src/content/help/screens/*.ts.
 * 2. Pages mark important elements with data-help="<id>" (kebab-case, unique on the page),
 *    e.g. <Button data-help="quote-new">. Steps point at those ids.
 * 3. scripts/capture-help.mjs logs in as each topic's `captureAs` role, opens `capture.path`,
 *    runs the steps, screenshots the page and records each target's box, writing
 *    public/help/<topicId>/<n>.webp and src/content/help/captures.generated.ts.
 * 4. The help panel ("?" in the top bar) shows the current screen's topics for the user's role;
 *    each topic plays as an animated walkthrough (StepPlayer) and can run as a live tour on the page.
 */
import type { Role } from "@/lib/constants";

export type HelpAction =
  | { kind: "click" }                    // cursor moves to the target and clicks
  | { kind: "type"; text: string }       // cursor moves to the target and types the text
  | { kind: "look" };                    // highlight only (read this)

export type HelpStep = {
  /** data-help id of the element on the page (without brackets), or null for a general step */
  target: string | null;
  /** short instruction, one sentence, plain English, no em/en dashes */
  text: string;
  action?: HelpAction;
  /**
   * When the step needs a different page (after a click navigates), the capture script opens this
   * path before screenshotting this step. Supports {first:<listPath>|<hrefRegex>} tokens, e.g.
   * "{first:/quotations?status=sent|/quotations/\\d+}" resolves to the first matching link.
   */
  path?: string;
};

export type HelpTopic = {
  /** globally unique, kebab-case, e.g. "quotations-create" */
  id: string;
  title: string;                         // task phrased as the user thinks: "Create a quotation"
  summary: string;                       // one sentence
  roles: Role[];                         // who needs this task (admin sees everything)
  /** role used when capturing screenshots for this topic */
  captureAs: Role;
  /** page to open for capture (same tokens as HelpStep.path) */
  capturePath: string;
  steps: HelpStep[];                     // 3 to 7 steps
  /** optional tips shown under the animation */
  tips?: string[];
};

export type HelpScreen = {
  /** route pattern matched against the pathname: "/quotations", "/quotations/[id]", "/quotations/new" */
  route: string;
  title: string;                         // screen name as shown in the sidebar
  intro: string;                         // what this screen is for, one or two sentences
  topics: HelpTopic[];
};

/** Produced by scripts/capture-help.mjs */
export type HelpCapture = {
  topicId: string;
  width: number;
  height: number;
  frames: {
    /** image under /public, e.g. "/help/quotations-create/0.webp" */
    src: string;
    /** target box in image pixels, or null when the target was not found / general step */
    box: { x: number; y: number; w: number; h: number } | null;
  }[];
};

/** One captured frame (alias for convenience). */
export type HelpFrame = HelpCapture["frames"][number];
