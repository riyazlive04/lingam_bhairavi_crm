import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { summariseLeadTypes } = await import("@/lib/lead-type-report");
const { LeadInput } = await import("@/app/(app)/leads/_lib/capture");

describe("summariseLeadTypes", () => {
  it("counts introductions, enquiries and older leads per employee, most leads first", () => {
    const { byEmployee, totals } = summariseLeadTypes([
      { addedBy: "Ravi", leadType: "introduction", status: "new" },
      { addedBy: "Ravi", leadType: "enquiry", status: "won" },
      { addedBy: "Ravi", leadType: "enquiry", status: "lost" },
      { addedBy: "Priya", leadType: "introduction", status: "contacted" },
      { addedBy: "Priya", leadType: null, status: "new" },
      { addedBy: "Website / automatic", leadType: "enquiry", status: "new" },
    ]);
    expect(byEmployee.map((e) => e.name)).toEqual(["Ravi", "Priya", "Website / automatic"]);
    expect(byEmployee[0]).toMatchObject({ introductions: 1, enquiries: 2, notSet: 0, total: 3, won: 1, lost: 1, open: 1 });
    expect(byEmployee[1]).toMatchObject({ introductions: 1, enquiries: 0, notSet: 1, total: 2, open: 2 });
    expect(totals).toMatchObject({ introductions: 2, enquiries: 3, notSet: 1, total: 6, won: 1, lost: 1, open: 4 });
  });
});

describe("summariseLeadTypes by Lead of", () => {
  it("groups by whose lead it is when asked", () => {
    const rows = [
      { addedBy: "Priya", leadOf: "Jagan", leadType: "introduction", status: "new" },
      { addedBy: "Priya", leadOf: "Mahalakshmi", leadType: "enquiry", status: "won" },
      { addedBy: "Jagan", leadOf: "Jagan", leadType: "enquiry", status: "new" },
    ];
    const { byEmployee } = summariseLeadTypes(rows, (r) => r.leadOf);
    expect(byEmployee.map((e) => [e.name, e.total, e.introductions, e.enquiries])).toEqual([["Jagan", 2, 1, 1], ["Mahalakshmi", 1, 0, 1]]);
  });
});

describe("new lead form: Lead of", () => {
  const base = { name: "Mr. Ravi", phone: "98400 12345", source: "walk_in", interest: "product", estValue: "", leadType: "enquiry" };
  it("must be chosen", () => {
    expect(LeadInput.safeParse(base).success).toBe(false);
    expect(LeadInput.safeParse({ ...base, leadOfId: "" }).success).toBe(false);
    expect(LeadInput.parse({ ...base, leadOfId: "7" }).leadOfId).toBe(7);
  });
});

describe("new lead form: Introduction or Enquiry", () => {
  const base = { name: "Mr. Ravi", phone: "98400 12345", source: "walk_in", interest: "product", estValue: "", leadOfId: "3" };
  it("must be chosen", () => {
    expect(LeadInput.safeParse(base).success).toBe(false);
    expect(LeadInput.safeParse({ ...base, leadType: "" }).success).toBe(false);
  });
  it("accepts only one of the two", () => {
    expect(LeadInput.parse({ ...base, leadType: "introduction" }).leadType).toBe("introduction");
    expect(LeadInput.parse({ ...base, leadType: "enquiry" }).leadType).toBe("enquiry");
    expect(LeadInput.safeParse({ ...base, leadType: "both" }).success).toBe(false);
  });
});
