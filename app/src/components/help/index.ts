/**
 * Contextual help system. See docs/DESIGN_SYSTEM.md section 9.
 * - HelpProvider + useHelp: state for the "?" button, panel and live tour (wraps the app shell)
 * - HelpButton: the "?" in the top bar
 * - StepPlayer: animated walkthrough of one topic (client, load with next/dynamic)
 * - LiveTour: spotlight tour on the real page
 * - HelpHub: the /help hub
 * - logic: pure helpers (tested)
 */
export { HelpProvider, useHelp, type HelpContextValue, type HelpData } from "./help-provider";
export { HelpButton } from "./help-button";
export { TopicThumb } from "./topic-thumb";
export { SUPPORT_URL } from "./constants";
export * from "./logic";
