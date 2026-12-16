/**
 * Tally safety (one-way sync, Tally → CRM): a preview (dry run) reads Tally but writes nothing to the CRM, only its own
 * run row; only the last few previews are kept; a preview works while sync is turned off; nothing is ever sent to Tally
 * except read (export) requests. The page actions keep the old sending settings and let only the admin reset the
 * watermarks. Maintainer: Sirah Digital.
 * Run: npx vitest run tests/tally-safety.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import type { SessionUser } from "@/lib/session";
import type { TestDb } from "./integration/helpers";

// for the page actions: they get the database and the signed-in user from these
let actionDb: TestDb | null = null;
let session: SessionUser = { id: 1, name: "Owner", email: "owner@x", role: "admin" };
vi.mock("@/db", () => ({ getDb: async () => actionDb!.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/integrations/tally",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));
// the page is rendered to HTML below; a plain anchor stands in for next/link (which needs the app router)
vi.mock("@/components/link", async () => {
  const { createElement } = await import("react");
  return { default: (p: { href: string; className?: string; children?: unknown }) => createElement("a", { href: p.href, className: p.className }, p.children as never) };
});

// the test transform compiles JSX to React.createElement, so the page needs React in scope
(globalThis as { React?: typeof React }).React = React;

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

async function setup() {
  const { freshSeededDb, scalar } = await import("./integration/helpers");
  const sync = await import("@/lib/tally/sync");
  const { simulateTally } = await import("@/lib/tally/simulator");
  const { requestKind } = await import("@/lib/tally/xml");
  const schema = await import("@/db/schema");
  const t = await freshSeededDb();
  const sent: string[] = [];
  const spy = (xml: string) => { sent.push(requestKind(xml).kind); return simulateTally(t.db, xml); };
  const TABLES = [
    "customers", "vendors", "items", "sales_invoices", "purchase_invoices", "payments", "stock_movements", "tally_links", "tally_diffs",
    "sales_returns", "purchase_returns",
  ];
  /** Row count and a hash of every row of each table a pull could write, plus the pull watermarks. */
  const state = async () => {
    const rows: Record<string, number | string> = {};
    for (const name of TABLES) {
      rows[name] = await scalar(t.client, `select count(*) from ${name}`);
      const h = await t.client.query<{ h: string | null }>(`select md5(string_agg(x::text, '|' order by x.id)) as h from ${name} x`);
      rows[`${name}#rows`] = h.rows[0]?.h ?? "";
    }
    const pull = await t.client.query("select value from settings where key = 'tally.pullState'");
    rows.pullState = JSON.stringify(pull.rows);
    return rows;
  };
  const runRows = async () => t.db.select().from(schema.tallySyncRuns);
  return { t, sync, schema, sent, spy, state, runRows };
}

describe("Tally preview (dry run)", () => {
  it("reads Tally and lists what a sync would do without changing anything in the CRM", async () => {
    const { t, sync, sent, spy, state, runRows } = await setup();
    try {
      const before = await state();
      const runsBefore = await runRows();
      const p = await sync.runTallySync(t.db, { trigger: "preview", transport: spy });
      expect(sent.length).toBeGreaterThan(0);
      expect(sent.every((k) => k === "export")).toBe(true);
      expect(await state()).toEqual(before);

      // the only new row is the preview's own run row
      const runsAfter = await runRows();
      expect(runsAfter.length).toBe(runsBefore.length + 1);
      const added = runsAfter.filter((r) => !runsBefore.some((b) => b.id === r.id));
      expect(added.map((r) => r.id)).toEqual([p.runId]);
      expect(added[0].trigger).toBe("preview");

      expect(p.status).not.toBe("error");
      expect(p.counts.preview).toBe(true);
      expect(p.summary).toMatch(/^Preview only, nothing was changed/);
      expect(p.counts.pushed).toEqual({});
      const plan = p.counts.plan ?? [];
      expect(plan.every((r) => ["pull_create", "pull_update", "pull_cancel", "flag", "apply_receipt"].includes(r.action))).toBe(true);
      // the simulator holds 2 receipts that match open invoices: the preview shows them but does not record them
      expect(p.counts.pulled.applied).toBe(2);
      expect(plan.filter((r) => r.action === "apply_receipt").length).toBeGreaterThanOrEqual(2);
      expect(p.counts.snapshot).toBeUndefined();
      // a preview never reads balances (that is part of a real run only)
      expect(p.counts.balances ?? null).toBeNull();

      // previews stay out of the run history
      expect((await sync.recentRuns(t.db)).some((r) => r.trigger === "preview")).toBe(false);
      expect((await sync.latestPreview(t.db))?.id).toBe(p.runId);

      // the real run then applies the receipts the preview listed
      const real = await sync.runTallySync(t.db, { trigger: "manual", transport: spy });
      expect(real.counts.preview).toBeUndefined();
      expect(real.counts.pulled.applied).toBe(p.counts.pulled.applied);
      expect(sent.every((k) => k === "export")).toBe(true);
    } finally {
      await t.close();
    }
  });

  it("works while sync is turned off, and keeps only the last few previews", async () => {
    const { t, sync, spy, schema, state } = await setup();
    const { loadTallyConfig, saveTallyConfig } = await import("@/lib/tally/config");
    const { eq } = await import("drizzle-orm");
    try {
      await saveTallyConfig(t.db, { ...(await loadTallyConfig(t.db)), enabled: false });
      const off = await sync.runTallySync(t.db, { trigger: "manual", transport: spy });
      expect(off.status).toBe("error");
      expect(off.summary).toMatch(/turned off/);
      const before = await state();
      const p = await sync.runTallySync(t.db, { trigger: "preview", transport: spy });
      expect(p.status).not.toBe("error");
      expect(p.counts.preview).toBe(true);
      for (let i = 0; i < sync.PREVIEWS_KEPT + 2; i++) await sync.runTallySync(t.db, { trigger: "preview", transport: spy });
      expect(await state()).toEqual(before);
      const kept = await t.db.select().from(schema.tallySyncRuns).where(eq(schema.tallySyncRuns.trigger, "preview"));
      expect(kept.length).toBe(sync.PREVIEWS_KEPT);
      // the newest preview is among the ones kept
      expect(kept.some((r) => r.id === p.runId)).toBe(false);
      expect(Math.max(...kept.map((r) => r.id))).toBe((await sync.latestPreview(t.db))?.id);
    } finally {
      await t.close();
    }
  });
});

describe("Tally page actions", () => {
  it("saving settings stores the 9 pull switches and keeps the old ledger names, voucher types and secrets", async () => {
    const { freshSeededDb } = await import("./integration/helpers");
    const { loadTallyConfig, saveTallyConfig, sealSecret, PULL_KEYS } = await import("@/lib/tally/config");
    const schema = await import("@/db/schema");
    const { desc, eq } = await import("drizzle-orm");
    actionDb = await freshSeededDb();
    const db = actionDb.db;
    try {
      const [admin] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.role, "admin")).limit(1);
      session = { id: admin.id, name: "Owner", email: "owner@x", role: "admin" };
      const before = await loadTallyConfig(db);
      await saveTallyConfig(db, { ...before, invoiceMode: "item", auth: { ...before.auth, type: "basic", username: "proxy", password: sealSecret("s3cret") } });
      const stored = await loadTallyConfig(db);
      const { saveTallySettingsAction } = await import("@/app/(app)/integrations/tally/actions");

      const f = new FormData();
      f.set("enabled", "on");
      f.set("mode", "demo");
      f.set("company", "Linga Bhairavi Enterprise");
      f.set("startDate", "2026-05-01");
      f.set("auth_type", "basic");
      f.set("auth_username", "proxy");
      for (const k of PULL_KEYS) if (k !== "stock" && k !== "debitNotes") f.set(`pull_${k}`, "on");
      const url = await redirectOf(saveTallySettingsAction(f));
      expect(url).toMatch(/\?tab=settings&ok=Tally settings saved/);

      const after = await loadTallyConfig(db);
      expect(after.startDate).toBe("2026-05-01");
      expect(after.pull).toEqual({ parties: true, items: true, salesInvoices: true, receipts: true, purchases: true, payments: true, creditNotes: true, debitNotes: false, stock: false });
      expect(after.ledgers).toEqual(stored.ledgers);
      expect(after.ledgers.sales).toBe("Sales GST 18%");
      expect(after.voucherTypes).toEqual(stored.voucherTypes);
      expect(after.invoiceMode).toBe("item");
      expect(after.auth.password).toBe(stored.auth.password);
      expect("push" in after).toBe(false);

      const [log] = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entityType, "tally_config")).orderBy(desc(schema.auditLog.id)).limit(1);
      expect(log.action).toBe("update");
      expect(JSON.stringify(log.details)).toContain("\"stock\":false");
      expect(JSON.stringify(log.details)).not.toMatch(/s3cret|enc:v1/);
    } finally {
      await actionDb.close();
      actionDb = null;
    }
  });

  it("Read everything again is for the admin only and clears the watermarks", async () => {
    const { freshSeededDb } = await import("./integration/helpers");
    const { loadPullState, savePullState } = await import("@/lib/tally/pull/state");
    const schema = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    actionDb = await freshSeededDb();
    const db = actionDb.db;
    try {
      const [admin] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.role, "admin")).limit(1);
      const { readEverythingAgainAction } = await import("@/app/(app)/integrations/tally/actions");
      const held = { alterIds: { salesInvoices: 120, customers: 40 }, lastFullAt: "2026-12-16T02:30:00.000Z" };
      await savePullState(db, held);

      session = { id: admin.id, name: "Accounts", email: "accounts@x", role: "accounts" };
      expect(await redirectOf(readEverythingAgainAction())).toMatch(/err=Only the admin/);
      expect(await loadPullState(db)).toEqual(held);

      session = { id: admin.id, name: "Owner", email: "owner@x", role: "admin" };
      expect(await redirectOf(readEverythingAgainAction())).toMatch(/ok=Done\. The next sync reads everything/);
      expect(await loadPullState(db)).toEqual({ alterIds: {}, lastFullAt: null });
    } finally {
      await actionDb.close();
      actionDb = null;
    }
  });

  it("the page renders every tab: one-way banner, review links, no sending settings, Read everything again for the admin only", async () => {
    const { freshSeededDb } = await import("./integration/helpers");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const schema = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    actionDb = await freshSeededDb();
    const db = actionDb.db;
    try {
      const [admin] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.role, "admin")).limit(1);
      session = { id: admin.id, name: "Owner", email: "owner@x", role: "admin" };
      const { runTallySync } = await import("@/lib/tally/sync");
      await runTallySync(db, { trigger: "preview" });
      await runTallySync(db, { trigger: "schedule" });
      const { default: TallyPage } = await import("@/app/(app)/integrations/tally/page");
      const html = async (tab?: string) => renderToStaticMarkup(await TallyPage({ searchParams: Promise.resolve(tab ? { tab } : {}) }));

      const overview = await html();
      expect(overview).toContain("One-way sync: the CRM reads from Tally and never writes into it.");
      expect(overview).toContain('href="/integrations/tally/differences"');
      expect(overview).toContain('href="/integrations/tally/unlinked"');
      expect(overview).toContain("Differences to review");
      expect(overview).toContain("Invoices not linked to an order");
      expect(overview).toContain("Last 30-minute run");
      expect(overview).toContain("Read everything again");
      expect(overview).toContain("Preview: what Sync now would bring in");
      expect(overview).not.toMatch(/Backup taken|\/backup"/);

      const settings = await html("settings");
      expect(settings).toContain("Bring in from Tally");
      for (const k of ["parties", "items", "salesInvoices", "receipts", "purchases", "payments", "creditNotes", "debitNotes", "stock"]) {
        expect(settings).toContain(`name="pull_${k}"`);
      }
      expect(settings).not.toMatch(/name="push_|name="pullReceipts"|name="ledger_|name="vtype_/);

      expect(await html("connect")).toContain("How to connect your Tally");

      session = { id: admin.id, name: "Accounts", email: "accounts@x", role: "accounts" };
      expect(await html()).not.toContain("Read everything again");
    } finally {
      await actionDb.close();
      actionDb = null;
    }
  });
});
