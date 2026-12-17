import { describe, expect, it } from "vitest";
import {
  ACCESS, canApproveExpenses, canRead, canSeeBuyingCost, canSeeSellingValues, canSeeVendorRates, canVerifyLost, canWrite,
  discountTierFor, hrefIfReadable, moduleForPath, type Module,
} from "@/lib/rbac";
import { ROLES as ROLE_LABELS, type Role } from "@/lib/constants";

const ROLES = Object.keys(ROLE_LABELS) as Role[];
const MODULES = Object.keys(ACCESS) as Module[];

describe("RBAC matrix", () => {
  it("admin can read and write every module", () => {
    for (const m of MODULES) {
      expect(canRead("admin", m)).toBe(true);
      expect(canWrite("admin", m)).toBe(true);
    }
  });
  it("write implies read for every role/module", () => {
    for (const m of MODULES) for (const r of ROLES) if (canWrite(r, m)) expect(canRead(r, m), `${r}/${m}`).toBe(true);
  });
  it("engineer cannot read billing, quotations or purchases", () => {
    expect(canRead("engineer", "billing")).toBe(false);
    expect(canRead("engineer", "quotations")).toBe(false);
    expect(canRead("engineer", "purchases")).toBe(false);
    expect(canRead("engineer", "projects")).toBe(true);
    expect(canWrite("engineer", "expenses")).toBe(true);
  });
  it("store cannot see cost, quotations, billing or vendors", () => {
    expect(canSeeBuyingCost("store")).toBe(false);
    expect(canSeeVendorRates("store")).toBe(false);
    expect(canSeeSellingValues("store")).toBe(false);
    expect(canSeeBuyingCost("engineer")).toBe(false);
    expect(canSeeSellingValues("engineer")).toBe(false);
    expect(canRead("store", "quotations")).toBe(false);
    expect(canRead("store", "billing")).toBe(false);
    expect(canRead("store", "vendors")).toBe(false);
    expect(canWrite("store", "orders")).toBe(true);
  });
  it("accounts can write billing and approve expenses; sales/engineer cannot approve", () => {
    expect(canWrite("accounts", "billing")).toBe(true);
    expect(canApproveExpenses("accounts")).toBe(true);
    expect(canApproveExpenses("admin")).toBe(true);
    expect(canApproveExpenses("sales")).toBe(false);
    expect(canApproveExpenses("engineer")).toBe(false);
    expect(canWrite("accounts", "quotations")).toBe(false);
  });
  it("sales cannot open purchase invoices or billing (L-2)", () => {
    expect(canRead("sales", "purchases")).toBe(false);
    expect(canRead("sales", "billing")).toBe(false);
  });
  it("only admin reads settings / users", () => {
    for (const r of ROLES.filter((x) => x !== "admin")) {
      expect(canRead(r, "settings")).toBe(false);
      expect(canRead(r, "users")).toBe(false);
    }
  });
  it("undefined role has no access", () => {
    expect(canRead(undefined, "dashboard")).toBe(false);
    expect(canWrite(undefined, "expenses")).toBe(false);
    expect(canSeeBuyingCost(undefined)).toBe(false);
    expect(canSeeVendorRates(undefined)).toBe(false);
    expect(canSeeSellingValues(undefined)).toBe(false);
    expect(discountTierFor(undefined)).toBeNull();
  });
});

describe("v5 cost visibility split (Quotation Reference Pack)", () => {
  const who = (f: (r: Role) => boolean) => ROLES.filter(f).sort();
  it("buying cost, markup and margin: admin and accounts only", () => {
    expect(who(canSeeBuyingCost)).toEqual(["accounts", "admin"]);
  });
  it("vendor rates: admin, accounts and purchase", () => {
    expect(who(canSeeVendorRates)).toEqual(["accounts", "admin", "purchase"]);
  });
  it("selling values: everyone except site engineer and store", () => {
    expect(who(canSeeSellingValues)).toEqual(["accounts", "admin", "coordinator", "operations", "purchase", "sales"]);
  });
  it("sales sees no buying cost and no vendor rates, even though it reads purchase orders", () => {
    expect(canSeeBuyingCost("sales")).toBe(false);
    expect(canSeeVendorRates("sales")).toBe(false);
    expect(canRead("sales", "purchaseOrders")).toBe(true);
  });
  it("purchase sees vendor rates but no quotation estimate or profit", () => {
    expect(canSeeVendorRates("purchase")).toBe(true);
    expect(canSeeBuyingCost("purchase")).toBe(false);
    expect(canRead("purchase", "reports")).toBe(false);
  });
});

describe("v5 roles: operations and coordinator", () => {
  it("operations reads what sales reads and approves discounts in its own tier", () => {
    for (const m of MODULES) if (canRead("sales", m)) expect(canRead("operations", m), m).toBe(true);
    expect(canWrite("operations", "quotations")).toBe(true);
    expect(discountTierFor("operations")).toBe("operations");
    expect(discountTierFor("sales")).toBe("sales");
    expect(discountTierFor("admin")).toBe("owner");
    expect(discountTierFor("purchase")).toBeNull();
    expect(canSeeBuyingCost("operations")).toBe(false);
    expect(canSeeVendorRates("operations")).toBe(false);
  });
  it("coordinator reads leads, quotations and follow-ups, writes follow-ups and leads, never quotations", () => {
    expect(canRead("coordinator", "leads")).toBe(true);
    expect(canRead("coordinator", "quotations")).toBe(true);
    expect(canRead("coordinator", "followups")).toBe(true);
    expect(canWrite("coordinator", "followups")).toBe(true);
    expect(canWrite("coordinator", "leads")).toBe(true);
    expect(canWrite("coordinator", "quotations")).toBe(false);
    expect(canWrite("coordinator", "items")).toBe(false);
    expect(canRead("coordinator", "purchaseOrders")).toBe(false);
    expect(canRead("coordinator", "reports")).toBe(false);
    expect(canSeeBuyingCost("coordinator")).toBe(false);
    expect(canSeeVendorRates("coordinator")).toBe(false);
  });
  it("lost verification is never done by sales itself", () => {
    expect(canVerifyLost("coordinator")).toBe(true);
    expect(canVerifyLost("operations")).toBe(true);
    expect(canVerifyLost("admin")).toBe(true);
    expect(canVerifyLost("sales")).toBe(false);
  });
});

describe("moduleForPath", () => {
  it("maps URL prefixes", () => {
    expect(moduleForPath("/")).toBe("dashboard");
    expect(moduleForPath("/billing/invoices/3")).toBe("billing");
    expect(moduleForPath("/alerts")).toBe("agents");
    expect(moduleForPath("/purchases")).toBe("purchases");
    expect(moduleForPath("/purchasesX")).toBeNull();
    expect(moduleForPath("/unknown")).toBeNull();
  });
});

describe("hrefIfReadable (clickable summary cards)", () => {
  it("keeps the link only when the user can read the target module", () => {
    expect(hrefIfReadable("accounts", "/billing/invoices?overdue=1")).toBe("/billing/invoices?overdue=1");
    expect(hrefIfReadable("store", "/billing/invoices?overdue=1")).toBeUndefined();
    expect(hrefIfReadable("sales", "/settings/users")).toBeUndefined();
    expect(hrefIfReadable("admin", "/settings/users")).toBe("/settings/users");
  });
  it("reads the module from the path only, ignoring query and hash", () => {
    expect(hrefIfReadable("engineer", "/security#findings")).toBeUndefined();
    expect(hrefIfReadable("admin", "/integrations/tally#tally-recon")).toBe("/integrations/tally#tally-recon");
  });
  it("respects per-user overrides", () => {
    expect(hrefIfReadable({ role: "accounts", access: { billing: { read: false } } }, "/billing")).toBeUndefined();
    expect(hrefIfReadable({ role: "store", access: { billing: { read: true } } }, "/billing/receivables")).toBe("/billing/receivables");
  });
  it("leaves pages outside the module map alone (they check access themselves)", () => {
    expect(hrefIfReadable("engineer", "/tech-boq")).toBe("/tech-boq");
    expect(hrefIfReadable(null, "/customers")).toBeUndefined();
  });
});
