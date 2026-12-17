import { describe, expect, it } from "vitest";
import { HELP_SCREENS } from "@/content/help";
import { HELP_TA } from "@/content/help/ta";
import { localizeScreen, localizeScreens, localizeTopic } from "@/content/help/i18n";
import { GUIDES } from "@/content/guides.generated";
import { GUIDES_TA } from "@/content/guides.ta.generated";
import { guidesFor } from "@/content/guides";
import { searchTopics } from "@/components/help/logic";

const topics = new Map(HELP_SCREENS.flatMap((s) => s.topics).map((t) => [t.id, t]));
const routes = new Set(HELP_SCREENS.map((s) => s.route));
const DASH = /[\u2013\u2014]/;

describe("Tamil help text", () => {
  it("every Tamil topic id and route exists in English", () => {
    expect(Object.keys(HELP_TA.topics).filter((id) => !topics.has(id))).toEqual([]);
    expect(Object.keys(HELP_TA.screens).filter((r) => !routes.has(r))).toEqual([]);
  });

  it("keeps the English shape: same number of steps and tips, no dashes", () => {
    for (const [id, t] of Object.entries(HELP_TA.topics)) {
      const en = topics.get(id)!;
      expect(t.steps?.length, id).toBe(en.steps.length);
      expect(t.tips?.length ?? 0, id).toBe(en.tips?.length ?? 0);
      for (const s of [t.title, t.summary, ...(t.steps ?? []), ...(t.tips ?? [])]) expect(DASH.test(s ?? ""), id).toBe(false);
    }
  });

  it("translates every topic shown in the help panel", () => {
    expect([...topics.keys()].filter((id) => !HELP_TA.topics[id])).toEqual([]);
  });

  it("only replaces text, so ids, targets, actions and paths stay the same for tours", () => {
    const screens = localizeScreens(HELP_SCREENS, HELP_TA);
    screens.forEach((s, i) => {
      const en = HELP_SCREENS[i];
      expect(s.route).toBe(en.route);
      s.topics.forEach((t, j) => {
        expect(t.id).toBe(en.topics[j].id);
        expect(t.steps.map((x) => [x.target, x.action, x.path])).toEqual(en.topics[j].steps.map((x) => [x.target, x.action, x.path]));
      });
    });
  });

  it("falls back to English for missing text", () => {
    const en = HELP_SCREENS.find((s) => s.topics.length)!;
    const t = en.topics[0];
    const partial = { screens: {}, topics: { [t.id]: { title: "தலைப்பு", steps: [] } } };
    const out = localizeTopic(t, partial);
    expect(out.title).toBe("தலைப்பு");
    expect(out.summary).toBe(t.summary);
    expect(out.steps.map((s) => s.text)).toEqual(t.steps.map((s) => s.text));
    expect(localizeScreen(en, null)).toBe(en);
    expect(localizeScreen(en, partial).intro).toBe(en.intro);
  });

  it("search matches whole Tamil words", () => {
    const screens = localizeScreens(HELP_SCREENS, HELP_TA);
    const word = HELP_TA.topics["quotations-create"]?.title?.split(" ").find((w) => /[\u0B80-\u0BFF]/.test(w));
    expect(word).toBeTruthy();
    expect(searchTopics(screens, word!).map((h) => h.topic.id)).toContain("quotations-create");
  });
});

describe("Tamil role guides", () => {
  it("has a Tamil guide for every English guide, with the same slug and title", () => {
    expect(GUIDES_TA.map((g) => g.slug).sort()).toEqual(GUIDES.map((g) => g.slug).sort());
    for (const g of GUIDES_TA) {
      expect(g.title).toBe(GUIDES.find((e) => e.slug === g.slug)!.title);
      expect(DASH.test(g.markdown), g.slug).toBe(false);
    }
  });

  it("guidesFor picks Tamil when asked and keeps English order", () => {
    expect(guidesFor("en")).toBe(GUIDES);
    expect(guidesFor("ta").map((g) => g.slug)).toEqual(GUIDES.map((g) => g.slug));
    expect(guidesFor("ta").every((g) => /[\u0B80-\u0BFF]/.test(g.markdown))).toBe(true);
  });
});
