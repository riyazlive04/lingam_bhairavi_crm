import { describe, expect, it } from "vitest";
import { conversionPct, defaultViewFor, pickView, viewsFor } from "@/lib/role-dashboard-views";
import { canRead, moduleForPath } from "@/lib/rbac";

describe("role dashboards: who sees which view", () => {
  it("each role opens its own dashboard", () => {
    expect(pickView({ role: "accounts" }, undefined)).toBe("accounts");
    expect(pickView({ role: "sales" }, undefined)).toBe("sales");
    expect(pickView({ role: "engineer" }, undefined)).toBe("engineer");
    expect(pickView({ role: "admin" }, undefined)).toBe(defaultViewFor("admin"));
  });
  it("the admin can switch to every view", () => {
    expect(viewsFor("admin")).toEqual(["accounts", "sales", "engineer"]);
    expect(pickView("admin", "engineer")).toBe("engineer");
    expect(pickView("admin", "accounts")).toBe("accounts");
  });
  it("others cannot open a view their access does not allow", () => {
    expect(pickView("sales", "accounts")).toBe("sales");
    expect(pickView("engineer", "sales")).toBe("engineer");
    expect(viewsFor("engineer")).toEqual(["engineer"]);
    expect(viewsFor("store")).toEqual([]);
    expect(pickView("store", undefined)).toBeNull();
  });
  it("follows per-user access ticks", () => {
    const salesWithBilling = { role: "sales" as const, access: { billing: { read: true } } };
    expect(viewsFor(salesWithBilling)).toEqual(["accounts", "sales"]);
    const accountsNoBilling = { role: "accounts" as const, access: { billing: { read: false } } };
    expect(viewsFor(accountsNoBilling)).not.toContain("accounts");
  });
  it("the dashboard route is open to every role (not under Reports)", () => {
    expect(moduleForPath("/dashboard/role")).toBe("dashboard");
    for (const r of ["admin", "sales", "accounts", "engineer", "store", "purchase", "operations", "coordinator"] as const) {
      expect(canRead(r, "dashboard")).toBe(true);
    }
  });
  it("conversion is won out of decided", () => {
    expect(conversionPct(1, 3)).toBe(25);
    expect(conversionPct(0, 0)).toBeNull();
  });
});
