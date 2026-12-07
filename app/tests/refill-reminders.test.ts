/** Refill reminder ladder: which stage is due, labels and the customer email. Maintainer: Sirah Digital. */
import { describe, expect, it } from "vitest";
import {
  EXPIRED_STAGE, describeDaysLeft, ladderFromParams, refillDigestEmail, refillReminderEmail, stageLabel, stageToSend,
} from "@/lib/agents/refill-ladder";

const ladder = ladderFromParams({ reminder1Days: 45, reminder2Days: 30, reminder3Days: 15, reminder4Days: 2, reminder5Days: 0 });

describe("ladderFromParams", () => {
  it("keeps positive days, largest first, drops 0 and duplicates", () => {
    expect(ladder).toEqual([45, 30, 15, 2]);
    expect(ladderFromParams({ reminder1Days: 2, reminder2Days: 70, reminder3Days: 2, reminder4Days: 0, reminder5Days: 30 })).toEqual([70, 30, 2]);
    expect(ladderFromParams({})).toEqual([]);
  });
});

describe("stageToSend", () => {
  it("nothing before the first reminder day", () => {
    expect(stageToSend(ladder, 46, [])).toBeNull();
    expect(stageToSend(ladder, 100, [])).toBeNull();
  });
  it("sends the stage on its day", () => {
    expect(stageToSend(ladder, 45, [])).toBe(45);
    expect(stageToSend(ladder, 30, [45])).toBe(30);
    expect(stageToSend(ladder, 2, [45, 30, 15])).toBe(2);
  });
  it("does not resend a stage that went out", () => {
    expect(stageToSend(ladder, 44, [45])).toBeNull();
    expect(stageToSend(ladder, 31, [45])).toBeNull();
  });
  it("a customer picked up late gets only the latest applicable stage", () => {
    expect(stageToSend(ladder, 20, [])).toBe(30);
    expect(stageToSend(ladder, 10, [])).toBe(15);
    expect(stageToSend(ladder, 1, [])).toBe(2);
    expect(stageToSend(ladder, 0, [])).toBe(2);
  });
  it("catches up a missed run with the latest stage only", () => {
    // 45 sent, the run on day 30 was missed, now 14 days left: send 15, not 30
    expect(stageToSend(ladder, 14, [45])).toBe(15);
  });
  it("skips earlier stages when a later one already went out (ladder changed)", () => {
    expect(stageToSend([60, 45, 30, 15, 2], 50, [30])).toBeNull();
  });
  it("sends the expired notice once after the due date", () => {
    expect(stageToSend(ladder, -1, [45, 30, 15, 2])).toBe(EXPIRED_STAGE);
    expect(stageToSend(ladder, -10, [])).toBe(EXPIRED_STAGE);
    expect(stageToSend(ladder, -11, [EXPIRED_STAGE])).toBeNull();
  });
  it("empty ladder only sends the expired notice", () => {
    expect(stageToSend([], 5, [])).toBeNull();
    expect(stageToSend([], -1, [])).toBe(EXPIRED_STAGE);
  });
  it("a new due date (after a refill is recorded) starts fresh", () => {
    // the sent set is per customer + kind + due date, so a new due date has no history
    expect(stageToSend(ladder, 45, [])).toBe(45);
  });
});

describe("labels and email", () => {
  it("labels stages in plain English", () => {
    expect(stageLabel(45)).toBe("45 days before");
    expect(stageLabel(1)).toBe("1 day before");
    expect(stageLabel(EXPIRED_STAGE)).toBe("Expired notice");
    expect(describeDaysLeft(15)).toBe("in 15 days");
    expect(describeDaysLeft(0)).toBe("today");
    expect(describeDaysLeft(-3)).toBe("3 days ago");
  });

  const units = [
    { extType: "ABC 6 kg", qty: 4, location: "Ground floor <lobby>" },
    { extType: "CO2 4.5 kg", qty: 1, location: null },
  ];
  const company = { name: "Linga Bhairavi Enterprise", phone: "+91 90000 00000", email: "info@example.com", address: "Hosur" };

  it("builds a friendly reminder with the units, due date and contact", () => {
    const e = refillReminderEmail({ customerName: "Acme Ltd", contactPerson: "Mr Ravi", kind: "refill", dueDate: "2027-01-15", daysLeft: 15, stage: 15, units, company });
    expect(e.subject).toContain("Reminder: 5 fire extinguishers refill due on");
    expect(e.subject).toContain("Linga Bhairavi Enterprise");
    expect(e.html).toContain("ABC 6 kg");
    expect(e.html).toContain("Ground floor &lt;lobby&gt;");
    expect(e.html).toContain("in 15 days");
    expect(e.html).toContain("+91 90000 00000");
    expect(e.html).toContain("Dear Mr Ravi,");
    expect(e.text).toContain("4 x ABC 6 kg, Ground floor <lobby>");
  });
  it("uses overdue wording for the expired notice", () => {
    const e = refillReminderEmail({ customerName: "Acme Ltd", kind: "hpt", dueDate: "2026-11-01", daysLeft: -5, stage: EXPIRED_STAGE, units, company });
    expect(e.subject.startsWith("Overdue:")).toBe(true);
    expect(e.subject).toContain("pressure test (HPT)");
    expect(e.html).toContain("5 days ago");
    expect(e.html).toContain("Dear Sir/Madam,");
  });
  it("never uses em or en dashes", () => {
    for (const stage of [45, 2, EXPIRED_STAGE]) {
      const e = refillReminderEmail({ customerName: "A", kind: "refill", dueDate: "2027-01-15", daysLeft: stage === EXPIRED_STAGE ? -2 : stage, stage, units, company });
      expect(e.subject + e.html + e.text).not.toMatch(/[–—]/);
    }
  });
});

describe("overdue notices repeat a week apart (REQ-059, promised 2 Dec)", () => {
  const ladder = [45, 30, 15, 2];
  it("notice n goes in week n after the due date, up to the count set", () => {
    expect(stageToSend(ladder, -1, [], 3)).toBe(-1);
    expect(stageToSend(ladder, -7, [-1], 3)).toBeNull();
    expect(stageToSend(ladder, -8, [-1], 3)).toBe(-2);
    expect(stageToSend(ladder, -15, [-1, -2], 3)).toBe(-3);
    expect(stageToSend(ladder, -40, [-1, -2, -3], 3)).toBeNull();
  });
  it("a customer picked up late gets only the latest notice; count 1 is the old single notice", () => {
    expect(stageToSend(ladder, -20, [], 3)).toBe(-3);
    expect(stageToSend(ladder, -20, [-3], 3)).toBeNull();
    expect(stageToSend(ladder, -20, [], 1)).toBe(EXPIRED_STAGE);
    expect(stageToSend(ladder, -20, [EXPIRED_STAGE], 1)).toBeNull();
  });
  it("labels later notices", () => {
    expect(stageLabel(-2)).toBe("Overdue notice 2");
  });
});

describe("refillDigestEmail: one email per customer (REQ-059)", () => {
  const company = { name: "LBE", phone: "1" };
  const g = (dueDate: string, daysLeft: number, kind: "refill" | "hpt" = "refill") => ({ kind, dueDate, daysLeft, stage: daysLeft < 0 ? -1 : 2, units: [{ extType: "ABC 6 kg", qty: 2, location: "Gate" }] });
  it("a single group is the usual reminder", () => {
    const one = g("2026-12-09", 2);
    expect(refillDigestEmail({ customerName: "Acme", company, groups: [one] })).toEqual(refillReminderEmail({ customerName: "Acme", company, ...one }));
  });
  it("several due dates go in one table, sorted by date, overdue in the subject", () => {
    const e = refillDigestEmail({ customerName: "Acme", company, groups: [g("2026-12-15", 8), g("2026-12-01", -6), g("2026-12-09", 2, "hpt")] });
    expect(e.subject).toBe("Overdue: 6 fire extinguishers due for refill or pressure test | LBE");
    expect(e.html.indexOf("01 Dec 2026")).toBeLessThan(e.html.indexOf("09 Dec 2026"));
    expect(e.html.indexOf("09 Dec 2026")).toBeLessThan(e.html.indexOf("15 Dec 2026"));
    expect(e.text.split(String.fromCharCode(10)).filter((l) => l.startsWith("- "))).toHaveLength(3);
  });
});
