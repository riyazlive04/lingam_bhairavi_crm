import { describe, expect, it, vi } from "vitest";
import type { HelpScreen, HelpTopic } from "@/content/help/types";

const topic = (id: string, roles: HelpTopic["roles"], extra: Partial<HelpTopic> = {}): HelpTopic => ({
  id, title: `Title ${id}`, summary: `Summary ${id}`, roles, captureAs: roles[0] ?? "admin", capturePath: "/x",
  steps: [{ target: "x-new", text: "Click New", action: { kind: "click" } }], ...extra,
});

// helpForPath reads the writers' screen files; replace them with fixed screens so the test is stable.
vi.mock("@/content/help/screens/sell-deliver", () => ({
  sellDeliverScreens: [
    { route: "/quotations", title: "Quotations", intro: "", topics: [topic("q-list", ["sales"])] },
    { route: "/quotations/new", title: "New quotation", intro: "", topics: [] },
    { route: "/quotations/[id]", title: "Quotation", intro: "", topics: [] },
    { route: "/", title: "Home", intro: "", topics: [topic("home", ["sales", "store"])] },
  ] satisfies HelpScreen[],
}));
vi.mock("@/content/help/screens/buy-money", () => ({
  buyMoneyScreens: [
    { route: "/billing/[tab]", title: "Billing tab", intro: "", topics: [] },
    { route: "/billing/advances", title: "Advances", intro: "", topics: [] },
  ] satisfies HelpScreen[],
}));
vi.mock("@/content/help/screens/projects-service-admin", () => ({ projectsServiceAdminScreens: [] }));
vi.mock("@/content/help/screens/v3-reminders-security", () => ({ remindersSecurityHelpScreens: [] }));
vi.mock("@/content/help/screens/v3-advisor", () => ({ advisorHelpScreens: [] }));
vi.mock("@/content/help/screens/v3-estimate", () => ({ estimateHelpScreens: [] }));
vi.mock("@/content/help/screens/v3-leads", () => ({ leadsHelpScreens: [] }));
vi.mock("@/content/help/screens/v3-tally", () => ({ tallyHelpScreens: [] }));
vi.mock("@/content/help/screens/v3-nbc", () => ({ nbcHelpScreens: [] }));

const { helpForPath, HELP_SCREENS } = await import("@/content/help");
const L = await import("@/components/help/logic");

describe("helpForPath", () => {
  it("matches static routes exactly", () => {
    expect(helpForPath("/quotations")?.title).toBe("Quotations");
    expect(helpForPath("/quotations/")?.title).toBe("Quotations");
    expect(helpForPath("/")?.title).toBe("Home");
  });
  it("matches [param] segments and ignores the query string", () => {
    expect(helpForPath("/quotations/12")?.title).toBe("Quotation");
    expect(helpForPath("/quotations/12?tab=lines")?.title).toBe("Quotation");
  });
  it("prefers the most specific route", () => {
    expect(helpForPath("/quotations/new")?.title).toBe("New quotation");
    expect(helpForPath("/billing/advances")?.title).toBe("Advances");
    expect(helpForPath("/billing/payments")?.title).toBe("Billing tab");
  });
  it("returns null when nothing matches", () => {
    expect(helpForPath("/nowhere")).toBeNull();
    expect(helpForPath("/quotations/1/edit")).toBeNull();
  });
});

describe("role filtering, search and Start here", () => {
  const ts = [topic("a", ["sales"]), topic("b", ["store"]), topic("c", ["sales", "store"])];
  it("admin and all see everything; others see their own", () => {
    expect(L.topicsForRole(ts, "admin").map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(L.topicsForRole(ts, "all")).toHaveLength(3);
    expect(L.topicsForRole(ts, "store").map((t) => t.id)).toEqual(["b", "c"]);
    expect(L.defaultRoleFilter("admin")).toBe("all");
    expect(L.defaultRoleFilter("sales")).toBe("sales");
  });
  it("search needs every word and ranks title hits first", () => {
    const screens: HelpScreen[] = [{ route: "/q", title: "Quotations", intro: "", topics: [
      topic("send", ["sales"], { title: "Send a quotation", summary: "Email it to the customer" }),
      topic("other", ["sales"], { title: "Record a payment", summary: "Use when a quotation is paid" }),
    ] }];
    expect(L.searchTopics(screens, "quotation").map((h) => h.topic.id)).toEqual(["send", "other"]);
    expect(L.searchTopics(screens, "send email").map((h) => h.topic.id)).toEqual(["send"]);
    expect(L.searchTopics(screens, "zzz")).toEqual([]);
    expect(L.searchTopics(screens, "payment", "store")).toEqual([]);
  });
  it("Start here takes the first topic of each tab screen, in tab order", () => {
    const f = L.featuredTopics(HELP_SCREENS, "sales", ["/", "/quotations", "/follow-ups"], helpForPath);
    expect(f.map((h) => h.topic.id)).toEqual(["home", "q-list"]);
    expect(L.featuredTopics(HELP_SCREENS, "purchase", ["/"], helpForPath)).toEqual([]);
  });
});

describe("path tokens", () => {
  it("parses plain paths", () => {
    expect(L.parseHelpPath("/quotations/new")).toEqual({ kind: "static", path: "/quotations/new" });
  });
  it("parses {first:list|regex} with text around it and quantifier braces", () => {
    expect(L.parseHelpPath("{first:/quotations?status=sent|/quotations/\\d+}")).toEqual({ kind: "first", parts: [{ list: "/quotations?status=sent", pattern: "/quotations/\\d+" }] });
    expect(L.parseHelpPath("{first:/orders|/orders/\\d{1,5}}?tab=lines")).toEqual({ kind: "first", parts: [{ list: "/orders", pattern: "/orders/\\d{1,5}" }, "?tab=lines"] });
    expect(L.parseHelpPath("{first:/purchase-orders|/purchase-orders/\\d+}/edit")).toEqual({ kind: "first", parts: [{ list: "/purchase-orders", pattern: "/purchase-orders/\\d+" }, "/edit"] });
  });
  it("parses several tokens and escaped braces; unterminated tokens stay literal", () => {
    const p = L.parseHelpPath("/x?a={first:/a|/a/\\d+}&b={first:/b|/b/\\{\\d+}");
    expect(L.helpPathTokens(p)).toEqual([{ list: "/a", pattern: "/a/\\d+" }, { list: "/b", pattern: "/b/\\{\\d+" }]);
    expect(L.resolveHelpPath(p, ["/a/1", "/b/2"])).toBe("/x?a=/a/1&b=/b/2");
    expect(L.parseHelpPath("/x{first:/a|/a/\\d+")).toEqual({ kind: "static", path: "/x{first:/a|/a/\\d+" });
  });
  it("picks the first href that matches the whole path", () => {
    const hrefs = ["/quotations/new", "https://x.y/quotations/9", "/quotations/7?x=1", "/quotations/8", "/quotations/9/print"];
    expect(L.pickFirstHref(hrefs, "/quotations/\\d+")).toBe("/quotations/7?x=1");
    expect(L.pickFirstHref(hrefs, "/quotations/\\d+/print")).toBe("/quotations/9/print");
    expect(L.pickFirstHref(hrefs, "/orders/\\d+")).toBeNull();
    expect(L.pickFirstHref(hrefs, "([")).toBeNull();
  });
  it("resolves with the picked hrefs", () => {
    const p = L.parseHelpPath("{first:/orders|/orders/\\d+}/edit");
    expect(L.resolveHelpPath(p, ["/orders/3"])).toBe("/orders/3/edit");
    expect(L.resolveHelpPath(p, [null])).toBeNull();
    expect(L.resolveHelpPath(L.parseHelpPath("/a"), [])).toBe("/a");
  });
});

describe("player timing and reduced motion", () => {
  it("orders the phases: move, then action, then reading time", () => {
    const t = L.stepTiming({ target: "x", text: "Click New quotation", action: { kind: "click" } });
    expect(t.move[0]).toBeLessThan(t.move[1]);
    expect(t.move[1]).toBe(t.action[0]);
    expect(t.action[1]).toBeLessThan(t.total);
    expect(t.total - t.action[1]).toBeGreaterThanOrEqual(1800);
  });
  it("typing lasts longer for longer text, within limits", () => {
    const short = L.stepTiming({ target: "x", text: "Type", action: { kind: "type", text: "ab" } });
    const long = L.stepTiming({ target: "x", text: "Type", action: { kind: "type", text: "Sri Venkateswara Industries" } });
    expect(short.action[1] - short.action[0]).toBe(700);
    expect(long.action[1] - long.action[0]).toBe(27 * L.TYPE_MS_PER_CHAR);
    const huge = L.stepTiming({ target: "x", text: "Type", action: { kind: "type", text: "x".repeat(500) } });
    expect(huge.action[1] - huge.action[0]).toBe(2600);
  });
  it("general steps have no cursor travel; long captions get more time, capped", () => {
    const g = L.stepTiming({ target: null, text: "Read this" });
    expect(g.move[1] - g.move[0]).toBe(0);
    expect(g.action[1] - g.action[0]).toBe(0);
    const wordy = L.stepTiming({ target: null, text: "word ".repeat(80) });
    expect(wordy.total - wordy.action[1]).toBe(4200);
  });
  it("1.5x speed shortens every mark", () => {
    const a = L.stepTiming({ target: "x", text: "Click it", action: { kind: "look" } }, 1);
    const b = L.stepTiming({ target: "x", text: "Click it", action: { kind: "look" } }, 1.5);
    expect(b.total).toBe(Math.round(a.total / 1.5));
    expect(b.camera).toBeLessThan(a.camera);
  });
  it("reduced motion: no auto-advance, no cursor movement, static camera, no loop", () => {
    expect(L.playerBehaviour(true)).toEqual({ autoAdvance: false, animateCursor: false, camera: "static", transitions: false, loop: false });
    expect(L.playerBehaviour(false).autoAdvance).toBe(true);
  });
  it("progress, next step and typed characters", () => {
    expect(L.stepProgress(500, 1000)).toBe(0.5);
    expect(L.stepProgress(5000, 1000)).toBe(1);
    expect(L.stepProgress(-5, 1000)).toBe(0);
    expect(L.nextStep(0, 3)).toBe(1);
    expect(L.nextStep(2, 3)).toBe("end");
    const t = L.stepTiming({ target: "x", text: "Type", action: { kind: "type", text: "abcdefghij" } });
    expect(L.typedChars("abcdefghij", 0, t)).toBe(0);
    expect(L.typedChars("abcdefghij", (t.action[0] + t.action[1]) / 2, t)).toBe(5);
    expect(L.typedChars("abcdefghij", t.total, t)).toBe(10);
    expect(L.easeInOut(0)).toBe(0);
    expect(L.easeInOut(1)).toBe(1);
    expect(L.easeInOut(0.5)).toBeCloseTo(0.5);
  });
});

describe("camera and illustration", () => {
  it("zooms toward small targets but keeps the image covering the frame", () => {
    const c = L.cameraFor({ x: 1200, y: 20, w: 40, h: 40 }, 1280, 800);
    expect(c.scale).toBe(1.6);
    expect(c.tx).toBeLessThanOrEqual(0);
    expect(c.tx).toBeGreaterThanOrEqual(1280 - 1.6 * 1280);
    expect(c.ty).toBe(0);
    const p = L.projectPoint(1220, 40, c, 1280, 800);
    expect(p.x).toBeGreaterThan(0);
    expect(p.x).toBeLessThanOrEqual(1);
    expect(L.cameraFor(null, 1280, 800)).toEqual({ scale: 1, tx: 0, ty: 0 });
    expect(L.cameraFor({ x: 0, y: 0, w: 1280, h: 800 }, 1280, 800).scale).toBe(1);
  });
  it("guesses layouts and slots from routes and data-help names", () => {
    expect(L.wireKind("/")).toBe("dashboard");
    expect(L.wireKind("/quotations/new")).toBe("form");
    expect(L.wireKind("/quotations/[id]")).toBe("detail");
    expect(L.wireKind("/quotations")).toBe("list");
    expect(L.wireSlot("quote-new", 0, "list")).toBe(L.WIRE_SLOTS.primary);
    expect(L.wireSlot("quotes-search", 1, "list")).toBe(L.WIRE_SLOTS.search);
    expect(L.wireSlot("quote-save", 4, "form")).toBe(L.WIRE_SLOTS.save);
    expect(L.wireSlot("topbar-help", 0, "list")).toBe(L.WIRE_SLOTS.topHelp);
    expect(L.wireSlot(null, 0, "list")).toBeNull();
    expect(L.wireSlot("customer-name", 2, "form")).toEqual(L.formField(2));
  });
  it("pulls a short label out of the step text", () => {
    expect(L.actionLabel("Click New quotation.")).toBe("New quotation");
    expect(L.actionLabel('Press "Record payment" to save')).toBe("Record payment");
    expect(L.actionLabel("Tap the Save button")).toBe("Save");
    expect(L.actionLabel("Check the total")).toBeNull();
  });
});

describe("? pulse and shortcut guard", () => {
  it("pulses for the first 3 visits until help is opened", () => {
    let s: import("@/components/help/logic").HelpSeenState = {};
    expect(L.shouldPulse(s, "/q", true)).toBe(true);
    for (let n = 0; n < 3; n++) s = L.recordVisit(s, "/q");
    expect(L.shouldPulse(s, "/q", true)).toBe(true);
    s = L.recordVisit(s, "/q");
    expect(L.shouldPulse(s, "/q", true)).toBe(false);
    const fresh = L.recordOpened(L.recordVisit({}, "/r"), "/r");
    expect(L.shouldPulse(fresh, "/r", true)).toBe(false);
    expect(L.recordVisit(fresh, "/r")).toBe(fresh);
    expect(L.shouldPulse({}, "/none", false)).toBe(false);
  });
  it("parses stored state defensively", () => {
    expect(L.parseSeen(null)).toEqual({});
    expect(L.parseSeen("not json")).toEqual({});
    expect(L.parseSeen("[1]")).toEqual({});
    expect(L.parseSeen('{"/q":{"v":2,"o":1},"/bad":{"v":"x"}}')).toEqual({ "/q": { v: 2, o: 1 } });
  });
  it("ignores the ? key while typing", () => {
    expect(L.isTypingTarget({ tagName: "INPUT" })).toBe(true);
    expect(L.isTypingTarget({ tagName: "textarea" })).toBe(true);
    expect(L.isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(L.isTypingTarget({ tagName: "DIV", getAttribute: () => "combobox" })).toBe(true);
    expect(L.isTypingTarget({ tagName: "BUTTON", getAttribute: () => null })).toBe(false);
    expect(L.isTypingTarget(null)).toBe(false);
  });
});
