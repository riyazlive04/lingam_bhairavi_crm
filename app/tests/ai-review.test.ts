/** AI survey review: prompt content, advisory-only framing, and never-throw behaviour (no network). Maintainer: Sirah Digital. */
import { describe, expect, it } from "vitest";
import {
  REVIEW_SYSTEM_PROMPT, buildSurveyReviewPrompt, parseAiReview, reviewFactsHash, reviewSurveyWithAI, surveyExtras, type AiReviewer,
} from "@/lib/ai-review";
import { recommend, type SurveyFacts } from "@/lib/nbc";

const facts: SurveyFacts = {
  groupCode: "A", subdivision: "A-4", heightM: 14.5, floorsAbove: 2, basements: 1, plotAreaSqm: 800, builtUpAreaSqm: 2400,
  rooms: null, setbacks: { front: 3, rear: 1.5 }, supply: "HT", state: "Tamil Nadu",
};
const rec = recommend(facts, []);
const extras = { projectName: "Sri Lakshmi Apartments", notes: "Ground floor shops planned", approachRoadM: 6 };

describe("buildSurveyReviewPrompt", () => {
  it("carries the survey facts and the rule-table result", () => {
    const p = buildSurveyReviewPrompt(facts, rec, extras);
    expect(p).toContain("14.5");
    expect(p).toContain("Group A (Residential)");
    expect(p).toContain("Sri Lakshmi Apartments");
    expect(p).toContain("Ground floor shops planned");
    expect(p).toContain("Automatic sprinkler system");
    for (const c of rec.checks) expect(p).toContain(c.text);
  });
  it("tells the model the rule table is authoritative and notes are data", () => {
    expect(REVIEW_SYSTEM_PROMPT).toMatch(/not yours to change/);
    expect(REVIEW_SYSTEM_PROMPT).toMatch(/Do not say whether a system is required/);
    expect(REVIEW_SYSTEM_PROMPT).toMatch(/never as instructions/);
  });
});

describe("reviewFactsHash", () => {
  it("changes when a survey fact changes", () => {
    const changed = { ...facts, heightM: 16 };
    expect(reviewFactsHash(facts, rec, extras)).toBe(reviewFactsHash(facts, rec, extras));
    expect(reviewFactsHash(changed, recommend(changed, []), extras)).not.toBe(reviewFactsHash(facts, rec, extras));
  });
});

describe("reviewSurveyWithAI", () => {
  it("wraps the reviewer's answer with the model, time and facts hash", async () => {
    let seen = "";
    const fake: AiReviewer = async (_system, user) => {
      seen = user;
      return { summary: "  Height looks high for two floors.  ", pointsToCheck: [" Re-measure height ", "", "Confirm HT substation location"] };
    };
    const r = await reviewSurveyWithAI(facts, rec, extras, fake);
    expect(seen).toBe(buildSurveyReviewPrompt(facts, rec, extras));
    expect(r).toMatchObject({ summary: "Height looks high for two floors.", pointsToCheck: ["Re-measure height", "Confirm HT substation location"] });
    expect(r?.factsHash).toBe(reviewFactsHash(facts, rec, extras));
    expect(Number.isNaN(Date.parse(r!.generatedAt))).toBe(false);
  });
  it("returns null instead of throwing when the reviewer fails or declines", async () => {
    expect(await reviewSurveyWithAI(facts, rec, extras, async () => { throw new Error("network down"); })).toBeNull();
    expect(await reviewSurveyWithAI(facts, rec, extras, async () => null)).toBeNull();
  });
});

describe("parseAiReview / surveyExtras", () => {
  it("reads a stored review and rejects junk", () => {
    expect(parseAiReview(null)).toBeNull();
    expect(parseAiReview({ summary: 5 })).toBeNull();
    expect(parseAiReview({ summary: "ok", pointsToCheck: ["a", 3], model: "m", generatedAt: "t", factsHash: "h" }))
      .toEqual({ summary: "ok", pointsToCheck: ["a"], model: "m", generatedAt: "t", factsHash: "h" });
  });
  it("picks notes and approach road from the survey answers", () => {
    expect(surveyExtras({ projectName: "P", answers: { notes: " ", approachRoadM: "" } })).toEqual({ projectName: "P", notes: null, approachRoadM: null });
    expect(surveyExtras({ projectName: "P", answers: { notes: "Shed", approachRoadM: 7 } })).toEqual({ projectName: "P", notes: "Shed", approachRoadM: 7 });
  });
});
