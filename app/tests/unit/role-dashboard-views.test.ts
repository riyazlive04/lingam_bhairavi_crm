import { describe, expect, it } from "vitest";
import { DASHBOARD_ROLES, conversionPct, dashboardAvailable, dashboardUserList, defaultViewFor, pickView, viewsByAccess, viewsFor } from "@/lib/role-dashboard-views";
import { canRead, moduleForPath } from "@/lib/rbac";

describe("dashboards are switched on by role (client, 2 Jan 2027)", () => {
  it("only the admin role has dashboards for now", () => {
    expect(DASHBOARD_ROLES).toEqual(["admin"]);
    expect(dashboardAvailable("admin")).toBe(true);
    for (const r of ["sales", "accounts", "engineer", "store", "purchase", "operations", "coordinator"] as const) {
      expect(dashboardAvailable(r)).toBe(false);
      expect(viewsFor(r)).toEqual([]);
      expect(pickView(r, undefined)).toBeNull();
      expect(pickView(r, "sales")).toBeNull();
    }
    expect(dashboardAvailable(undefined)).toBe(false);
  });
  it("DASHBOARD_USERS narrows it to the listed admins (production: two users)", () => {
    expect(dashboardUserList(undefined)).toBeNull();
    expect(dashboardUserList("  ")).toBeNull();
    expect(dashboardUserList(" 10, 12 ,x")).toEqual([10, 12]);
    const list = dashboardUserList("10,12");
    expect(dashboardAvailable("admin", 10, list)).toBe(true);
    expect(dashboardAvailable("admin", 12, list)).toBe(true);
    expect(dashboardAvailable("admin", 11, list)).toBe(false); // another admin
    expect(dashboardAvailable("admin", undefined, list)).toBe(false);
    expect(dashboardAvailable("sales", 10, list)).toBe(false); // the list never widens beyond DASHBOARD_ROLES
    expect(dashboardAvailable("admin", 11, null)).toBe(true); // no list: every admin
  });
  it("a role that is switched off gets nothing, even with extra access ticks", () => {
    expect(viewsFor({ role: "sales", access: { billing: { read: true } } })).toEqual([]);
  });
});

describe("role dashboards: who sees which view (by access, once a role is switched on)", () => {
  it("each role would open its own dashboard", () => {
    expect(viewsByAccess("accounts")[0]).toBe(defaultViewFor("accounts"));
    expect(viewsByAccess("sales")).toContain(defaultViewFor("sales"));
    expect(viewsByAccess("engineer")).toEqual([defaultViewFor("engineer")]);
    expect(pickView({ role: "admin" }, undefined)).toBe(defaultViewFor("admin"));
  });
  it("the admin can switch to every view", () => {
    expect(viewsFor("admin")).toEqual(["accounts", "sales", "engineer"]);
    expect(pickView("admin", "engineer")).toBe("engineer");
    expect(pickView("admin", "accounts")).toBe("accounts");
  });
  it("others could not open a view their access does not allow", () => {
    expect(viewsByAccess("sales")).not.toContain("accounts");
    expect(viewsByAccess("engineer")).toEqual(["engineer"]);
    expect(viewsByAccess("store")).toEqual([]);
  });
  it("follows per-user access ticks", () => {
    const salesWithBilling = { role: "sales" as const, access: { billing: { read: true } } };
    expect(viewsByAccess(salesWithBilling)).toEqual(["accounts", "sales"]);
    const accountsNoBilling = { role: "accounts" as const, access: { billing: { read: false } } };
    expect(viewsByAccess(accountsNoBilling)).not.toContain("accounts");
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
