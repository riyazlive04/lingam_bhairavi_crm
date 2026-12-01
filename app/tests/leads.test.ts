/** Leads: pure rules (status from quotation, conversion, follow-up due, matching). Maintainer: Sirah Digital. */
import { describe, expect, it } from "vitest";
import {
  composeActivityNote, conversionRate, followUpState, isFollowUpDue, isQuotedIdle, isUncontacted, LEAD_SOURCE_LABEL, LEAD_SOURCES,
  leadStatusAfterActivity, leadStatusAfterQuoteCreated, leadStatusFromQuote, matchCustomers, phoneKey, pipelineSummary, statsBySource,
} from "@/lib/leads-rules";

describe("leadStatusFromQuote", () => {
  it("maps quotation status to lead status", () => {
    expect(leadStatusFromQuote("sent", "new")).toBe("quoted");
    expect(leadStatusFromQuote("sent", "contacted")).toBe("quoted");
    expect(leadStatusFromQuote("negotiation", "quoted")).toBe("negotiation");
    expect(leadStatusFromQuote("won", "negotiation")).toBe("won");
    expect(leadStatusFromQuote("lost", "quoted")).toBe("lost");
  });
  it("returns null when nothing changes", () => {
    expect(leadStatusFromQuote("sent", "quoted")).toBeNull();
    expect(leadStatusFromQuote("draft", "quoted")).toBeNull();
    expect(leadStatusFromQuote("expired", "quoted")).toBeNull();
    expect(leadStatusFromQuote("won", "won")).toBeNull();
  });
  it("never moves a closed lead back to quoted or negotiation", () => {
    expect(leadStatusFromQuote("sent", "lost")).toBeNull();
    expect(leadStatusFromQuote("negotiation", "won")).toBeNull();
  });
  it("lets the quotation outcome override a manual close", () => {
    expect(leadStatusFromQuote("won", "lost")).toBe("won");
    expect(leadStatusFromQuote("lost", "won")).toBe("lost");
  });
  it("moves a new or contacted lead to quoted when a quotation is created", () => {
    expect(leadStatusAfterQuoteCreated("new")).toBe("quoted");
    expect(leadStatusAfterQuoteCreated("contacted")).toBe("quoted");
    expect(leadStatusAfterQuoteCreated("negotiation")).toBe("negotiation");
  });
  it("marks a new lead contacted after a call, not after a note", () => {
    expect(leadStatusAfterActivity("new", "call")).toBe("contacted");
    expect(leadStatusAfterActivity("new", "note")).toBe("new");
    expect(leadStatusAfterActivity("quoted", "call")).toBe("quoted");
  });
});

describe("conversion", () => {
  it("is won divided by closed", () => {
    expect(conversionRate(3, 1)).toBe(75);
    expect(conversionRate(0, 4)).toBe(0);
    expect(conversionRate(0, 0)).toBeNull();
  });
  it("groups by source with open value and conversion", () => {
    const s = statsBySource([
      { source: "google", status: "won", estValue: 100 },
      { source: "google", status: "lost", estValue: 50 },
      { source: "google", status: "new", estValue: 70 },
      { source: "walk_in", status: "contacted", estValue: 30 },
      { source: "nonsense", status: "won", estValue: 10 },
    ]);
    expect(s[0]).toMatchObject({ source: "google", leads: 3, won: 1, lost: 1, open: 1, value: 70, conversion: 50 });
    expect(s.find((x) => x.source === "walk_in")?.conversion).toBeNull();
    expect(s.find((x) => x.source === "other")?.won).toBe(1);
  });
  it("sums the pipeline per stage in order", () => {
    const p = pipelineSummary([{ status: "new", estValue: 10 }, { status: "new", estValue: 5 }, { status: "won", estValue: 100 }]);
    expect(p.map((x) => x.status)).toEqual(["new", "contacted", "quoted", "negotiation", "won", "lost"]);
    expect(p[0]).toEqual({ status: "new", count: 2, value: 15 });
    expect(p[1].count).toBe(0);
  });
  it("has a friendly label for every source", () => {
    for (const s of LEAD_SOURCES) expect(LEAD_SOURCE_LABEL[s]).toMatch(/^[A-Z]/);
  });
});

describe("follow-up rules", () => {
  const today = "2026-12-01";
  it("classifies the next follow-up date", () => {
    expect(followUpState("new", "2026-11-29", today)).toBe("overdue");
    expect(followUpState("contacted", today, today)).toBe("today");
    expect(followUpState("quoted", "2026-12-05", today)).toBe("soon");
    expect(followUpState("quoted", "2026-12-20", today)).toBe("later");
    expect(followUpState("negotiation", null, today)).toBe("none");
    expect(followUpState("won", "2026-11-01", today)).toBe("closed");
  });
  it("counts today and overdue as due, never closed leads", () => {
    expect(isFollowUpDue("new", today, today)).toBe(true);
    expect(isFollowUpDue("new", "2026-11-30", today)).toBe(true);
    expect(isFollowUpDue("new", "2026-12-02", today)).toBe(false);
    expect(isFollowUpDue("lost", "2026-11-30", today)).toBe(false);
  });
  it("flags new leads not contacted within the hours", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    expect(isUncontacted({ status: "new", createdAt: new Date("2026-11-30T10:00:00Z") }, 0, now, 24)).toBe(true);
    expect(isUncontacted({ status: "new", createdAt: new Date("2026-12-01T01:00:00Z") }, 0, now, 24)).toBe(false);
    expect(isUncontacted({ status: "new", createdAt: "2026-11-25T10:00:00Z" }, 1, now, 24)).toBe(false);
    expect(isUncontacted({ status: "contacted", createdAt: "2026-11-25T10:00:00Z" }, 0, now, 24)).toBe(false);
  });
  it("flags quoted leads with no activity for more than the days", () => {
    expect(isQuotedIdle("quoted", "2026-11-20", "2026-11-01", today, 7)).toBe(true);
    expect(isQuotedIdle("negotiation", "2026-11-28", "2026-11-01", today, 7)).toBe(false);
    expect(isQuotedIdle("quoted", null, "2026-11-23", today, 7)).toBe(true);
    expect(isQuotedIdle("contacted", null, "2026-10-01", today, 7)).toBe(false);
  });
});

describe("matching and notes", () => {
  it("compares phone numbers on the last 10 digits", () => {
    expect(phoneKey("+91 98400 12345")).toBe("9840012345");
    expect(phoneKey("098400-12345")).toBe("9840012345");
    expect(phoneKey("12345")).toBeNull();
  });
  it("finds customers by phone or email", () => {
    const list = [
      { id: 1, phone: "+91 9443012345", email: "a@x.com" },
      { id: 2, phone: null, email: "B@Y.com" },
    ];
    expect(matchCustomers(list, "94430 12345", "").map((c) => c.id)).toEqual([1]);
    expect(matchCustomers(list, "", "b@y.com ").map((c) => c.id)).toEqual([2]);
    expect(matchCustomers(list, "", "")).toEqual([]);
  });
  it("puts the outcome before the notes", () => {
    expect(composeActivityNote("call_back", "After Monday")).toBe("Asked to call back. After Monday");
    expect(composeActivityNote(null, "  ")).toBeNull();
    expect(composeActivityNote("interested", null)).toBe("Interested");
  });
});
