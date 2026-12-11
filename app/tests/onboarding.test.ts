import { describe, expect, it } from "vitest";
import { ROLES, type Role } from "@/lib/constants";
import { GUIDES } from "@/content/guides.generated";
import { TRAINING_VIDEOS } from "@/content/help/videos.generated";
import { ROLE_SOP, digestPending, shouldShowWelcome, welcomeFor, welcomeLaterKey, welcomeSeenKey } from "@/components/onboarding/logic";

const roles = Object.keys(ROLES) as Role[];
const base = { seen: false, later: false, digestOnScreen: false, digestCookie: false, waitedMs: 0 };

describe("first-login welcome", () => {
  it("points every role at a printable SOP that exists", () => {
    for (const r of roles) {
      const g = GUIDES.find((x) => x.role === r);
      expect(g, `guide for ${r}`).toBeTruthy();
      expect(ROLE_SOP[r].slug).toBe(g!.slug);
      expect(welcomeFor(r).sopHref).toBe(`/help/sop/${g!.slug}`);
    }
  });

  it("picks the role's own training video", () => {
    for (const v of TRAINING_VIDEOS) expect(welcomeFor(v.role).video?.src).toBe(v.src);
    expect(welcomeFor("sales", []).video).toBeNull();
  });

  it("keys 'seen' per user", () => {
    expect(welcomeSeenKey(7)).not.toBe(welcomeSeenKey(8));
    expect(welcomeLaterKey(7)).not.toBe(welcomeLaterKey(8)); // "Later" by one user must not hide the welcome for the next user on the same tab
  });

  it("reads the digest cookie exactly", () => {
    expect(digestPending("a=1; lbe_digest=1")).toBe(true);
    expect(digestPending("lbe_digest=1")).toBe(true);
    expect(digestPending("lbe_digest=")).toBe(false);
    expect(digestPending("x_lbe_digest=1")).toBe(false);
    expect(digestPending("")).toBe(false);
  });

  it("shows once, never after Later, never on top of the digest", () => {
    expect(shouldShowWelcome(base)).toBe(true);
    expect(shouldShowWelcome({ ...base, seen: true })).toBe(false);
    expect(shouldShowWelcome({ ...base, later: true })).toBe(false);
    expect(shouldShowWelcome({ ...base, digestOnScreen: true, waitedMs: 60000 })).toBe(false);
    // digest cookie set but dialog not streamed in yet: wait, then give up after the grace period
    expect(shouldShowWelcome({ ...base, digestCookie: true, waitedMs: 3000 })).toBe(false);
    expect(shouldShowWelcome({ ...base, digestCookie: true, waitedMs: 20000 })).toBe(true);
  });
});
