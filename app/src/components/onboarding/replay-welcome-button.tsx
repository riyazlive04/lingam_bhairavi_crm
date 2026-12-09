"use client";
/** Help page: reopens the first-login welcome (WelcomeDialog listens for this event). */
import { Sparkles } from "lucide-react";
import { buttonClass } from "../ui";
import { WELCOME_REPLAY_EVENT } from "./logic";

export function ReplayWelcomeButton() {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(WELCOME_REPLAY_EVENT))} className={buttonClass("secondary", "sm")} data-help="welcome-replay">
      <Sparkles className="icon-sm text-brand-600" aria-hidden /> Replay the welcome
    </button>
  );
}
