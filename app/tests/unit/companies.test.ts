import { describe, expect, it } from "vitest";
import {
  allowedCompanies, companiesToStore, companyPrefix, companySettingKey, inheritCompany, parseCompany, pickCompany,
} from "@/lib/companies";
import { isPasswordExpired, parsePasswordExpiryDays } from "@/lib/password-expiry";

describe("two companies", () => {
  it("keeps LBE prefixes and gives Chakraa Fire its own", () => {
    expect(companyPrefix("LBE/INV", "lbe")).toBe("LBE/INV");
    expect(companyPrefix("LBE/INV", "chakraa")).toBe("CF/INV");
    expect(companyPrefix("EXP", "chakraa")).toBe("CF-EXP");
    expect(companyPrefix("PRJ", "lbe")).toBe("PRJ");
  });

  it("keeps LBE settings keys and stores Chakraa Fire's beside them", () => {
    expect(companySettingKey("company", "lbe")).toBe("company");
    expect(companySettingKey("documentBranding", "chakraa")).toBe("chakraa:documentBranding");
  });

  it("works out who may use which company", () => {
    expect(allowedCompanies(null)).toEqual(["lbe", "chakraa"]);
    expect(allowedCompanies(["chakraa"])).toEqual(["chakraa"]);
    expect(allowedCompanies(["chakraa"], "admin")).toEqual(["lbe", "chakraa"]);
    expect(allowedCompanies([])).toEqual(["lbe", "chakraa"]);
    expect(allowedCompanies(["nope"])).toEqual(["lbe", "chakraa"]);
    expect(companiesToStore(["lbe", "chakraa"])).toBeNull();
    expect(companiesToStore([])).toBeNull();
    expect(companiesToStore(["chakraa"])).toEqual(["chakraa"]);
  });

  it("only lets a person work in a company they may use", () => {
    expect(pickCompany("chakraa", ["lbe", "chakraa"])).toBe("chakraa");
    expect(pickCompany("chakraa", ["lbe"])).toBe("lbe");
    expect(pickCompany("bogus", ["chakraa"])).toBe("chakraa");
    expect(pickCompany(undefined, [])).toBe("lbe");
    expect(parseCompany("x")).toBe("lbe");
  });

  it("a document made from another stays in the parent's company", () => {
    expect(inheritCompany({ company: "chakraa" }, "lbe")).toBe("chakraa");
    expect(inheritCompany(null, "chakraa")).toBe("chakraa");
    expect(inheritCompany({ company: null }, "lbe")).toBe("lbe");
  });
});

describe("password expiry", () => {
  const now = new Date("2026-12-17T00:00:00Z");
  it("reads only the allowed choices, off by default", () => {
    expect(parsePasswordExpiryDays(undefined)).toBe(0);
    expect(parsePasswordExpiryDays({ passwordExpiryDays: 60 })).toBe(60);
    expect(parsePasswordExpiryDays({ passwordExpiryDays: 45 })).toBe(0);
  });
  it("expires old passwords, never when off, never for demo logins", () => {
    const old = new Date("2026-09-01T00:00:00Z");
    expect(isPasswordExpired(old, 0, "a@b.com", now)).toBe(false);
    expect(isPasswordExpired(old, 30, "a@b.com", now)).toBe(true);
    expect(isPasswordExpired(old, 90, "a@b.com", now)).toBe(true);
    expect(isPasswordExpired(new Date("2026-12-01T00:00:00Z"), 30, "a@b.com", now)).toBe(false);
    expect(isPasswordExpired(old, 30, "owner@lbe.demo", now)).toBe(false);
  });
});
