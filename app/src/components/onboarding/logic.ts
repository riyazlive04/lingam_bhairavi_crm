/**
 * Pure helpers for the first-login welcome (no React, no DOM). Unit tested in tests/onboarding.test.ts.
 * The SOP slugs mirror content/guides.generated.ts (role -> slug); that file carries every guide's full
 * Markdown, so the client bundle uses this small map instead and the test keeps the two in step.
 */
import type { Role } from "@/lib/constants";
import { TRAINING_VIDEOS, type TrainingVideo } from "@/content/help/videos.generated";

/** Printable SOP (/help/sop/[slug]) per role. */
export const ROLE_SOP: Record<Role, { slug: string; title: string }> = {
  admin: { slug: "owner-admin", title: "Owner" },
  sales: { slug: "sales", title: "Sales" },
  purchase: { slug: "purchase", title: "Purchase" },
  accounts: { slug: "accounts", title: "Accounts" },
  engineer: { slug: "site-engineer", title: "Site engineer" },
  store: { slug: "store", title: "Store" },
  operations: { slug: "operations", title: "Operations" },
  coordinator: { slug: "coordinator", title: "Coordinator" },
};

export type Welcome = { video: TrainingVideo | null; sopHref: string; sopTitle: string };

/** What the welcome offers a role: its training video (if one exists) and its printable SOP. */
export function welcomeFor(role: Role, videos: TrainingVideo[] = TRAINING_VIDEOS): Welcome {
  const sop = ROLE_SOP[role] ?? ROLE_SOP.admin;
  return { video: videos.find((v) => v.role === role) ?? null, sopHref: `/help/sop/${sop.slug}`, sopTitle: sop.title };
}

/** localStorage key: "seen" is per user, so a shared office PC still greets each new joiner once. */
export const welcomeSeenKey = (userId: number | string) => `lbe-welcome-seen:${userId}`;
/** sessionStorage key: "Later" only hides it for this user until the next sign-in or new tab (per user, so another person signing in on the same tab is still greeted). */
export const welcomeLaterKey = (userId: number | string) => `lbe-welcome-later:${userId}`;
/** Window event the Help page's "Replay the welcome" button fires. */
export const WELCOME_REPLAY_EVENT = "lbe:welcome-replay";

/** True while the login digest ("Start my day") may still show: its cookie is set at login and cleared on dismiss. */
export const digestPending = (cookie: string) => /(?:^|;\s*)lbe_digest=1(?:;|$)/.test(cookie);

/**
 * Should the welcome open now?
 * - never once seen (unless replayed), never after "Later" in this session;
 * - never on top of the digest: wait while its dialog is on screen, and while its cookie is set
 *   (it streams in late), but give up waiting after `graceMs` if the digest never appears (it returns
 *   nothing on error and the cookie then stays until logout).
 */
export function shouldShowWelcome(s: { seen: boolean; later: boolean; digestOnScreen: boolean; digestCookie: boolean; waitedMs: number; graceMs?: number }): boolean {
  if (s.seen || s.later || s.digestOnScreen) return false;
  if (s.digestCookie && s.waitedMs < (s.graceMs ?? 15000)) return false;
  return true;
}
