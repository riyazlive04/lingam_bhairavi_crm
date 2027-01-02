/** v8: areas inside a module (users.access[m].areas): resolution, storage, links, menus and the editor's tick rules. */
import { describe, expect, it } from "vitest";
import {
  AREAS, areaForPath, areasOf, canOpen, canRead, canReadArea, canReadPath, canWrite, canWriteArea, effectiveAreas, normaliseOverrides,
  parseOverrides, presetTicks, MODULES, effectiveAccess,
} from "@/lib/rbac";
import { stateFor, stateForPreset, toggle } from "@/lib/access-state";
import { canSee, navFor, quickCreateFor } from "@/components/nav";
import { viewsFor, viewsByAccess } from "@/lib/role-dashboard-views";

const acc = (access: unknown) => ({ role: "accounts" as const, access: parseOverrides(access) });

describe("area resolution", () => {
  it("old values without areas keep working: every area follows the module", () => {
    const who = acc({ items: { write: true } });
    for (const a of areasOf("billing")) expect(canReadArea(who, "billing", a.key as "invoices")).toBe(true);
    expect(canWriteArea(who, "billing", "payables")).toBe(true);
    expect(canReadArea("sales", "billing", "invoices")).toBe(false); // no module, no area
  });

  it("an area switched off narrows the module only", () => {
    const who = acc({ billing: { areas: { payables: false } } });
    expect(canRead(who, "billing")).toBe(true);
    expect(canReadArea(who, "billing", "payables")).toBe(false);
    expect(canWriteArea(who, "billing", "payables")).toBe(false);
    expect(canReadArea(who, "billing", "receivables")).toBe(true);
    expect(effectiveAreas(who, "billing")).toMatchObject({ payables: false, receivables: true, gst: true });
  });

  it("an area set to true never grants beyond the module", () => {
    const who = { role: "sales" as const, access: parseOverrides({ billing: { areas: { invoices: true } } }) };
    expect(canReadArea(who, "billing", "invoices")).toBe(false);
  });

  it("parse keeps known areas with boolean values and drops the rest", () => {
    expect(parseOverrides({ billing: { read: true, areas: { payables: false, gst: "no", bogus: false } }, quotations: { areas: [] } }))
      .toEqual({ billing: { read: true, areas: { payables: false } } });
  });

  it("paths map to areas by the longest prefix; module pages outside any area need only the module", () => {
    expect(areaForPath("billing", "/billing/payables")).toBe("payables");
    expect(areaForPath("billing", "/billing/export/gst-reports")).toBe("gst");
    expect(areaForPath("billing", "/billing/invoices/12/print")).toBe("invoices");
    expect(areaForPath("billing", "/billing")).toBeNull();
    expect(areaForPath("reports", "/reports/owner")).toBe("owner");
    expect(areaForPath("reports", "/reports/export")).toBe("profit");
    expect(areaForPath("settings", "/settings")).toBe("company");
    expect(areaForPath("settings", "/settings/users")).toBeNull(); // the exact match does not swallow sub-pages
    expect(areaForPath("settings", "/settings/users/4/access")).toBeNull();
    const who = acc({ billing: { areas: { payables: false } } });
    expect(canReadPath(who, "billing", "/billing")).toBe(true);
    expect(canReadPath(who, "billing", "/billing/payables?vendor=3")).toBe(false);
    expect(canOpen(who, "/billing/export/payables")).toBe(false);
    expect(canOpen(who, "/billing/receivables/9")).toBe(true);
    expect(canOpen(who, "/help")).toBe(true);
    expect(canOpen(null, "/help")).toBe(false);
  });

  it("every area path belongs to its module's routes", async () => {
    const { moduleForPath } = await import("@/lib/rbac");
    for (const [m, defs] of Object.entries(AREAS)) for (const a of defs) for (const p of a.paths) {
      expect(moduleForPath(p.replace(/^=/, ""))).toBe(m);
    }
  });
});

describe("saving areas", () => {
  const full = (role: "accounts" | "sales") => Object.fromEntries(MODULES.map((m) => [m, { ...effectiveAccess(role, m), areas: effectiveAreas(role, m) }]));

  it("stores only switched-off areas, and nothing when all match the role", () => {
    expect(normaliseOverrides("accounts", full("accounts"))).toBeNull();
    const t = full("accounts");
    t.billing = { ...t.billing, areas: { ...t.billing.areas, payables: false, gst: false } };
    expect(normaliseOverrides("accounts", t)).toEqual({ billing: { areas: { payables: false, gst: false } } });
  });

  it("all areas off switches the module off; a module off stores no areas", () => {
    const t = full("accounts");
    t.billing = { read: true, write: true, areas: Object.fromEntries(areasOf("billing").map((a) => [a.key, false])) };
    expect(normaliseOverrides("accounts", t)).toEqual({ billing: { read: false, write: false } });
  });

  it("presets give every area of the modules they include", () => {
    const s = stateForPreset("bdo")!;
    expect(s.quotations.areas).toEqual({ quotations: true, boqImport: true });
    expect(s.billing.areas).toEqual(Object.fromEntries(areasOf("billing").map((a) => [a.key, false])));
    expect(presetTicks("bdo")!.billing).toEqual({ read: false, write: false });
  });
});

describe("access editor ticks", () => {
  it("ticking the module ticks all areas, unticking clears them, a partial module goes fully on", () => {
    const off = stateFor("sales", null).billing;
    const on = toggle(off, "billing", "read");
    expect(on.read).toBe(true);
    expect(Object.values(on.areas).every(Boolean)).toBe(true);
    const partial = toggle(on, "billing", { area: "payables" });
    expect(partial).toMatchObject({ read: true, areas: { payables: false, invoices: true } });
    expect(toggle(partial, "billing", "read").areas.payables).toBe(true);
    const cleared = toggle(on, "billing", "read");
    expect(cleared.read).toBe(false);
    expect(Object.values(cleared.areas).some(Boolean)).toBe(false);
  });

  it("an area ticked on an unticked module turns the module on; the last area off turns it off", () => {
    const off = stateFor("sales", null).reports;
    const one = toggle(off, "reports", { area: "owner" });
    expect(one).toMatchObject({ read: true, areas: { owner: true, profit: false } });
    expect(toggle(one, "reports", { area: "owner" })).toMatchObject({ read: false, write: false });
  });

  it("write turns read on, and the editor starts from saved areas", () => {
    expect(toggle(stateFor("sales", null).billing, "billing", "write")).toMatchObject({ read: true, write: true });
    expect(stateFor("accounts", { billing: { areas: { gst: false } } }).billing.areas.gst).toBe(false);
  });
});

describe("menus, quick create and dashboards", () => {
  const who = acc({ billing: { areas: { advances: false, payments: false } }, dashboard: { areas: { roleDashboards: false } } });

  it("nav and quick create hide switched-off areas", () => {
    const hrefs = navFor(who).flatMap((g) => g.items.map((i) => i.href));
    expect(hrefs).toContain("/billing");
    expect(hrefs).not.toContain("/billing/advances");
    const nc = quickCreateFor(who).map((q) => q.href);
    expect(nc).not.toContain("/billing/advances");
    expect(nc).not.toContain("/billing/payments");
    expect(canSee("accounts", { href: "/billing/advances", label: "x", icon: (() => null) as never, module: "billing" })).toBe(true);
  });

  it("role dashboards follow their area and the areas behind each view", () => {
    expect(viewsFor(who)).toEqual([]);
    expect(viewsByAccess("accounts")).toContain("accounts");
    const noMoney = acc({ billing: { areas: { invoices: false, receivables: false, payments: false } } });
    expect(viewsByAccess(noMoney)).not.toContain("accounts");
    expect(canWrite(noMoney, "billing")).toBe(true);
  });
});
