/**
 * Tally safety: preview (dry run) sends and changes nothing; a real run keeps a backup taken before sending.
 * Run: npx vitest run tests/tally-safety.test.ts
 */
import { describe, expect, it } from "vitest";

async function setup() {
  const { freshSeededDb } = await import("./integration/helpers");
  const sync = await import("@/lib/tally/sync");
  const { simulateTally } = await import("@/lib/tally/simulator");
  const { requestKind } = await import("@/lib/tally/xml");
  const schema = await import("@/db/schema");
  const t = await freshSeededDb();
  const sent: string[] = [];
  const spy = (xml: string) => { sent.push(requestKind(xml).kind); return simulateTally(t.db, xml); };
  const state = async () => {
    const [links, pays, invs] = await Promise.all([
      t.db.select().from(schema.tallyLinks),
      t.db.select().from(schema.payments),
      t.db.select({ id: schema.salesInvoices.id, paid: schema.salesInvoices.paidAmount, status: schema.salesInvoices.status }).from(schema.salesInvoices),
    ]);
    return { links: links.length, pays: pays.length, invs: JSON.stringify(invs.sort((a, b) => a.id - b.id)) };
  };
  return { t, sync, schema, sent, spy, state };
}

describe("Tally preview (dry run)", () => {
  it("lists what a sync would do without sending or changing anything", async () => {
    const { t, sync, sent, spy, state } = await setup();
    try {
      const before = await state();
      const p = await sync.runTallySync(t.db, { trigger: "preview", transport: spy });
      expect(sent).not.toContain("import");
      expect(await state()).toEqual(before);

      expect(p.counts.preview).toBe(true);
      expect(p.summary).toMatch(/^Preview only, nothing was sent to Tally/);
      const plan = p.counts.plan ?? [];
      expect(plan.length).toBeGreaterThan(0);
      expect(plan.every((r) => ["create", "alter", "apply_receipt", "import"].includes(r.action))).toBe(true);
      // the simulator holds 2 receipts that match open invoices: the preview shows them but does not record them
      expect(p.counts.pulled.applied).toBe(2);
      expect(plan.filter((r) => r.action === "apply_receipt").length).toBeGreaterThanOrEqual(2);
      expect(p.counts.snapshot).toBeUndefined();

      // previews stay out of the run history
      expect((await sync.recentRuns(t.db)).some((r) => r.trigger === "preview")).toBe(false);
      expect((await sync.latestPreview(t.db))?.id).toBe(p.runId);

      // the real run then does what the preview said
      const real = await sync.runTallySync(t.db, { trigger: "manual", transport: spy });
      expect(real.counts.pushed).toEqual(p.counts.pushed);
      expect(real.counts.pulled.applied).toBe(p.counts.pulled.applied);
      expect(real.counts.pulled.amount).toBe(p.counts.pulled.amount);
    } finally {
      await t.close();
    }
  });

  it("works while sync is turned off, and keeps only the last few previews", async () => {
    const { t, sync, spy, schema } = await setup();
    const { loadTallyConfig, saveTallyConfig } = await import("@/lib/tally/config");
    const { eq } = await import("drizzle-orm");
    try {
      await saveTallyConfig(t.db, { ...(await loadTallyConfig(t.db)), enabled: false });
      const off = await sync.runTallySync(t.db, { trigger: "manual", transport: spy });
      expect(off.status).toBe("error");
      const p = await sync.runTallySync(t.db, { trigger: "preview", transport: spy });
      expect(p.status).not.toBe("error");
      for (let i = 0; i < sync.PREVIEWS_KEPT + 2; i++) await sync.runTallySync(t.db, { trigger: "preview", transport: spy });
      const kept = await t.db.select().from(schema.tallySyncRuns).where(eq(schema.tallySyncRuns.trigger, "preview"));
      expect(kept.length).toBe(sync.PREVIEWS_KEPT);
    } finally {
      await t.close();
    }
  });
});

describe("Tally backup before sending", () => {
  it("reads Tally balances first and keeps the previous state of everything it changes", async () => {
    const { t, sync, sent, spy, schema } = await setup();
    const { eq } = await import("drizzle-orm");
    try {
      const r = await sync.runTallySync(t.db, { trigger: "manual", transport: spy });
      // the first request of a real run is the backup read, before any import
      expect(sent[0]).toBe("export");
      const snap = r.counts.snapshot!;
      expect(snap).toBeTruthy();
      expect(Array.isArray(snap.tallyBalances)).toBe(true);
      const pushed = Object.values(r.counts.pushed).reduce((s, n) => s + n, 0);
      expect(snap.changed.length).toBe(pushed);
      expect(snap.changed.every((c) => c.action === "create" ? c.before === null : c.before !== null)).toBe(true);
      expect(snap.invoicesBefore.length).toBeGreaterThanOrEqual(2);
      for (const b of snap.invoicesBefore) {
        const [inv] = await t.db.select().from(schema.salesInvoices).where(eq(schema.salesInvoices.id, b.id));
        expect(Number(inv.paidAmount)).toBeGreaterThan(b.paidAmount);
      }
      // stored with the run
      const [row] = await t.db.select().from(schema.tallySyncRuns).where(eq(schema.tallySyncRuns.id, r.runId));
      expect((row.counts as { snapshot?: unknown }).snapshot).toEqual(JSON.parse(JSON.stringify(snap)));
    } finally {
      await t.close();
    }
  });

  it("sends nothing when the backup cannot be taken", async () => {
    const { t, sync, schema } = await setup();
    try {
      const linksBefore = (await t.db.select().from(schema.tallyLinks)).length;
      const kinds: string[] = [];
      const { requestKind } = await import("@/lib/tally/xml");
      const broken = async (xml: string) => { kinds.push(requestKind(xml).kind); throw new sync.TallyConnectionError("Could not reach Tally"); };
      const r = await sync.runTallySync(t.db, { trigger: "manual", transport: broken });
      expect(r.status).toBe("error");
      expect(r.summary).toMatch(/Could not take the backup from Tally, so nothing was sent/);
      expect(kinds).toEqual(["export"]);
      expect((await t.db.select().from(schema.tallyLinks)).length).toBe(linksBefore);
    } finally {
      await t.close();
    }
  });
});
