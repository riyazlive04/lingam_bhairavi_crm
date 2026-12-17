/** v6: per-user access ticks on top of role defaults, masters admin-only by default, BDO preset, password rule. */
import { describe, expect, it } from "vitest";
import { canRead, canWrite, normaliseOverrides, parseOverrides, presetTicks, effectiveAccess } from "@/lib/rbac";
import { canSee, navFor } from "@/components/nav";
import { checkNewPassword, zPassword } from "@/lib/password-rules";
import { signSession, verifySession, isDemoEmail } from "@/lib/session";

describe("role defaults", () => {
  it("masters are written by the owner only; customers stay with sales and accounts", () => {
    for (const m of ["items", "vendors", "boq"] as const) {
      expect(canWrite("admin", m)).toBe(true);
      for (const r of ["purchase", "sales", "operations", "accounts"] as const) expect(canWrite(r, m)).toBe(false);
    }
    expect(canRead("purchase", "items")).toBe(true);
    expect(canRead("purchase", "vendors")).toBe(true);
    expect(canWrite("sales", "customers")).toBe(true);
    expect(canWrite("accounts", "customers")).toBe(true);
  });
  it("a bare role still works and no role gets nothing", () => {
    expect(canRead("sales", "quotations")).toBe(true);
    expect(canRead(undefined, "dashboard")).toBe(false);
    expect(canRead(null, "dashboard")).toBe(false);
  });
});

describe("overrides", () => {
  it("grant and revoke per module; write implies read; no read means no write", () => {
    const purchaseWithItems = { role: "purchase" as const, access: { items: { write: true }, vendors: { write: true } } };
    expect(canWrite(purchaseWithItems, "items")).toBe(true);
    expect(canWrite(purchaseWithItems, "vendors")).toBe(true);
    const salesNoQuotes = { role: "sales" as const, access: { quotations: { read: false } } };
    expect(canRead(salesNoQuotes, "quotations")).toBe(false);
    expect(canWrite(salesNoQuotes, "quotations")).toBe(false);
    const storeWritesBilling = { role: "store" as const, access: { billing: { write: true } } };
    expect(effectiveAccess(storeWritesBilling, "billing")).toEqual({ read: true, write: true });
  });
  it("stores only the differences from the role", () => {
    expect(normaliseOverrides("sales", { quotations: { read: true, write: true } })).toBeNull();
    expect(normaliseOverrides("purchase", { items: { read: true, write: true } })).toEqual({ items: { write: true } });
    expect(normaliseOverrides("sales", { quotations: { read: false, write: false } })).toEqual({ quotations: { read: false, write: false } });
  });
  it("drops junk from untrusted JSON", () => {
    expect(parseOverrides({ items: { write: true, read: "yes" }, nope: { read: true }, orders: 5 })).toEqual({ items: { write: true } });
    expect(parseOverrides("x")).toBeNull();
    expect(parseOverrides([])).toBeNull();
  });
  it("the menu follows the overrides", () => {
    const who = { role: "store" as const, access: { billing: { read: true } } };
    expect(navFor(who).flatMap((g) => g.items).some((i) => i.module === "billing")).toBe(true);
    expect(navFor("store").flatMap((g) => g.items).some((i) => i.module === "billing")).toBe(false);
    expect(canSee(undefined, { href: "/x", label: "x", icon: (() => null) as never, module: null })).toBe(false);
  });
  it("the session token carries the overrides and the first-login flag", async () => {
    const t = await verifySession(await signSession({ id: 3, name: "A", email: "a@x.in", role: "purchase", access: { items: { write: true } }, mustChangePassword: true }, 2));
    expect(t?.access).toEqual({ items: { write: true } });
    expect(t?.mustChangePassword).toBe(true);
    const old = await verifySession(await signSession({ id: 3, name: "A", email: "a@x.in", role: "purchase" }));
    expect(old?.access).toBeNull();
    expect(old?.mustChangePassword).toBe(false);
  });
});

describe("BDO (marketing) preset", () => {
  it("customers, quotations and orders writable, stock read only, no masters or reports", () => {
    const who = { role: "sales" as const, access: normaliseOverrides("sales", presetTicks("bdo")!) };
    for (const m of ["customers", "quotations", "orders"] as const) expect(canWrite(who, m)).toBe(true);
    expect(canRead(who, "stock")).toBe(true);
    expect(canWrite(who, "stock")).toBe(false);
    for (const m of ["items", "vendors", "boq", "reports", "settings", "purchaseOrders", "billing"] as const) expect(canRead(who, m)).toBe(false);
  });
});

describe("passwords", () => {
  it("strength rule and checks", () => {
    expect(zPassword.safeParse("short1").success).toBe(false);
    expect(zPassword.safeParse("lettersonly").success).toBe(false);
    expect(zPassword.safeParse("Password123").success).toBe(false);
    expect(zPassword.safeParse("Hosur2026site").success).toBe(true);
    expect(checkNewPassword({ current: "Old12345", next: "Hosur2026site", confirm: "Hosur2026sit", email: "a@x.in" })).toMatch(/do not match/);
    expect(checkNewPassword({ current: "Hosur2026site", next: "Hosur2026site", confirm: "Hosur2026site", email: "a@x.in" })).toMatch(/different/);
    expect(checkNewPassword({ current: "x", next: "ravi2026ok", confirm: "ravi2026ok", email: "ravi@lbe.in" })).toMatch(/email name/);
    expect(checkNewPassword({ current: "x", next: "Hosur2026site", confirm: "Hosur2026site", email: "a@x.in" })).toBeNull();
  });
  it("demo logins are recognised", () => {
    expect(isDemoEmail("Sales@LBE.demo")).toBe(true);
    expect(isDemoEmail("sales@lbe.in")).toBe(false);
  });
});
