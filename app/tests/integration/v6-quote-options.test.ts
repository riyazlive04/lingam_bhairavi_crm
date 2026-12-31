/**
 * v6 quotation options through the real server actions: lump sum (unit and presentation), alternative options
 * (kept out of the totals, "Use this option"), lost reason categories and the loss report, a discount approved
 * after sending, sketches locked on closed quotations, and full long descriptions in the email.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { customers, leads, quotationLines, quotationOptionLines, quotations, settings, users } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role, number>> = {};
const as = (role: Role) => { session = { id: ids[role]!, role, name: role, email: `${role}@lbe.demo` }; };

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const { saveQuotation, markSent, markWon, markLost, reviseQuotation, useQuoteOption } = await import("@/app/(app)/quotations/actions");
const { requestDiscount } = await import("@/app/(app)/quotations/pricing-actions");
const { markLeadLost } = await import("@/app/(app)/leads/actions");
const { uploadQuoteFile, removeQuoteFile } = await import("@/app/(app)/quotations/file-actions");
const { addQuoteFile, listQuoteFiles } = await import("@/app/(app)/quotations/_lib/files");
const { quotationEmailHtml } = await import("@/app/(app)/quotations/_lib/email-html");
const { lossReport } = await import("@/lib/loss-report");
const { getCompanySettings } = await import("@/lib/quotations");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };

let customerId = 0;
const LONG = `Supply and fixing of MS ERW C-class pipe, 100 NB, with all fittings, supports and painting.\n${"Includes hydro test at 15 kg/cm2 for two hours and red oxide primer with two coats of enamel. ".repeat(6)}`;

type L = { section: string; description: string; qty: number; uom?: string; supplyRate: number; erectionRate?: number; costRate?: number };
async function save(project: string, lines: L[], extra: { options?: { section: string; replacesSection?: string | null }[]; lumpSum?: boolean; lumpSumSections?: string[]; id?: number } = {}) {
  const f = fd({
    id: extra.id ?? "", customerId, templateId: "", projectName: project, siteLocation: "", system: "", quoteDate: "2026-12-11",
    validUntil: "", markupPct: "20", discountPct: 0, gstPct: "18", terms: "", notes: "",
  });
  f.set("lines", JSON.stringify(lines.map((l) => ({ itemId: null, uom: "Nos", erectionRate: 0, costRate: Math.round(l.supplyRate * 0.5), ...l }))));
  f.set("options", JSON.stringify(extra.options ?? []));
  f.set("lumpSumSections", JSON.stringify(extra.lumpSumSections ?? []));
  if (extra.lumpSum) f.set("lumpSum", "on");
  return redirectOf(saveQuotation(f));
}
const byProject = async (p: string) => (await t.db.select().from(quotations).where(eq(quotations.projectName, p)))[0];

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
  const [p] = await t.db.select().from(settings).where(eq(settings.key, "pricing"));
  await t.db.update(settings).set({ value: { ...(p.value as Record<string, unknown>), approvalMode: "off" } }).where(eq(settings.key, "pricing"));
  const [c] = await t.db.insert(customers).values({ name: "V6 Options Test Mills", type: "customer" }).returning({ id: customers.id });
  customerId = c.id;
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("lump sum and alternative options", () => {
  it("keeps options out of the totals, stores lump-sum settings and turns any lump-sum unit into LS with quantity 1", async () => {
    as("admin");
    const msg = await save("Options job", [
      { section: "A - Pump house", description: "Main pump set", qty: 1, supplyRate: 100000 },
      { section: "B - Piping", description: LONG, qty: 10, supplyRate: 1000 },
      { section: "B - Piping", description: "Commissioning", qty: 4, uom: "Lump sum", supplyRate: 5000 },
      { section: "Option B: 80 mm main (budget)", description: "MS pipe 80 NB", qty: 10, supplyRate: 700 },
    ], { options: [{ section: "Option B: 80 mm main (budget)", replacesSection: "B - Piping" }], lumpSumSections: ["B - Piping"] });
    expect(msg).toContain("alternative option line");
    const q = await byProject("Options job");
    // 100000 + 10000 + 5000 (LS forced to qty 1); the option's 7000 is not counted
    expect(q.subtotalSupply).toBe(115000);
    expect(q.grandTotal).toBe(135700);
    expect(q.lumpSumSections).toEqual(["B - Piping"]);
    expect(q.lumpSum).toBe(false);
    const lines = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id));
    const ls = lines.find((l) => l.description === "Commissioning")!;
    expect([ls.uom, ls.qty]).toEqual(["LS", 1]);
    expect(lines.find((l) => l.section === "B - Piping" && l.qty === 10)!.description).toBe(LONG.trim());
    const opts = await t.db.select().from(quotationOptionLines).where(eq(quotationOptionLines.quotationId, q.id));
    expect(opts).toHaveLength(1);
    expect(opts[0]).toMatchObject({ optionGroup: "Option B: 80 mm main (budget)", replacesSection: "B - Piping", qty: 10, supplyRate: 700 });
  });

  it("prints the full description, the lump sum and the options in the email", async () => {
    const q = await byProject("Options job");
    const [lines, options, company] = await Promise.all([
      t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id)),
      t.db.select().from(quotationOptionLines).where(eq(quotationOptionLines.quotationId, q.id)),
      getCompanySettings(t.db),
    ]);
    const html = quotationEmailHtml({ q, customer: undefined, lines, company, message: null, senderName: "Sales", options });
    expect(html).toContain("two coats of enamel. Includes hydro test"); // nothing cut short
    expect(html).toContain("<br>"); // typed line break kept
    expect(html).toContain("In lump sum");
    expect(html).toContain("Lump sum: B - Piping");
    expect(html).toContain("Alternative options");
    expect(html).toContain("Lump sum</td>"); // the LS unit prints as Lump sum
  });

  it("Use this option swaps the option in and keeps the replaced section as an option; Revise carries options", async () => {
    as("admin");
    const q = await byProject("Options job");
    const msg = await redirectOf(useQuoteOption(fd({ id: q.id, group: "Option B: 80 mm main (budget)" })));
    expect(msg).toContain("is now in the scope");
    const after = (await t.db.select().from(quotations).where(eq(quotations.id, q.id)))[0];
    expect(after.subtotalSupply).toBe(107000); // 100000 + 7000
    const main = await t.db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id));
    expect(main.filter((l) => l.section === "B - Piping").map((l) => l.description)).toEqual(["MS pipe 80 NB"]);
    const opts = await t.db.select().from(quotationOptionLines).where(eq(quotationOptionLines.quotationId, q.id));
    expect(new Set(opts.map((o) => o.optionGroup))).toEqual(new Set(["Original: B - Piping"]));
    expect(opts.every((o) => o.replacesSection === "B - Piping")).toBe(true);

    await redirectOf(markSent(fd({ id: q.id })));
    // a sent quotation is locked: use the option on a revision instead
    expect(await redirectOf(useQuoteOption(fd({ id: q.id, group: "Original: B - Piping" })))).toContain("Use Revise first");
    const rev = await redirectOf(reviseQuotation(fd({ id: q.id })));
    const revId = Number(/\/quotations\/(\d+)\/edit/.exec(rev)![1]);
    expect(await t.db.select().from(quotationOptionLines).where(eq(quotationOptionLines.quotationId, revId))).toHaveLength(2);
    const r = (await t.db.select().from(quotations).where(eq(quotations.id, revId)))[0];
    expect(r.lumpSumSections).toEqual(["B - Piping"]);
  });

  it("saves the whole-quote lump sum switch", async () => {
    as("admin");
    await save("Whole lump", [{ section: "", description: "Fire alarm system, complete", qty: 1, supplyRate: 50000 }], { lumpSum: true });
    expect((await byProject("Whole lump")).lumpSum).toBe(true);
  });
});

describe("discount approved after sending", () => {
  it("refuses Mark won at the old price and asks for a revision; the revision wins at the discounted price", async () => {
    as("admin");
    await save("Discount later", [{ section: "", description: "Hydrant valve set", qty: 2, supplyRate: 40000 }]);
    const q = await byProject("Discount later");
    await redirectOf(markSent(fd({ id: q.id })));
    expect(await redirectOf(requestDiscount(fd({ id: q.id, discountPct: 5, customerRequest: "Better price", reason: "Order this week", paymentTerms: "50% advance" }))))
      .toContain("Revise");
    const won = await redirectOf(markWon(fd({ id: q.id, customerPoNumber: "PO-77", customerPoDate: "2026-04-01", expectedDelivery: "", projectName: "", budget: "" })));
    expect(won).toContain("Use Revise first");
    expect((await t.db.select().from(quotations).where(eq(quotations.id, q.id)))[0].status).toBe("sent");
    const rev = await redirectOf(reviseQuotation(fd({ id: q.id })));
    const revId = Number(/\/quotations\/(\d+)\/edit/.exec(rev)![1]);
    const r = (await t.db.select().from(quotations).where(eq(quotations.id, revId)))[0];
    expect(r.discountPct).toBe(5);
    expect(await redirectOf(markWon(fd({ id: revId, customerPoNumber: "PO-77", customerPoDate: "2026-04-01", expectedDelivery: "", projectName: "", budget: "" })))).toContain("Won!");
  });
});

describe("lost reasons and the loss report", () => {
  it("needs a category (and a note for Other), saves it on quotations and leads, and reports it", async () => {
    as("admin");
    await save("Lost job", [{ section: "", description: "Sprinkler heads", qty: 100, supplyRate: 300 }]);
    const q = await byProject("Lost job");
    expect(await redirectOf(markLost(fd({ id: q.id, reason: "Too costly" })))).toContain("Choose why");
    expect(await redirectOf(markLost(fd({ id: q.id, category: "other", reason: "" })))).toContain("Other needs a note");
    expect(await redirectOf(markLost(fd({ id: q.id, category: "competitor", reason: "" })))).toContain("ok=");
    const lost = (await t.db.select().from(quotations).where(eq(quotations.id, q.id)))[0];
    expect([lost.lostCategory, lost.lostReason]).toEqual(["competitor", "Went with a competitor"]);

    const [l] = await t.db.insert(leads).values({ number: "LD-V6-1", name: "Ravi", source: "walk_in", status: "contacted", estValue: 25000, ownerId: ids.admin })
      .returning({ id: leads.id });
    expect(await redirectOf(markLeadLost(fd({ id: l.id, category: "delivery_time", reason: "Needed it in a week" })))).toContain("ok=");
    expect((await t.db.select().from(leads).where(eq(leads.id, l.id)))[0].lostCategory).toBe("delivery_time");

    const { rows, summary } = await lossReport(t.db, null);
    expect(rows.find((r) => r.kind === "quotation" && r.id === q.id)).toMatchObject({ category: "competitor", value: lost.grandTotal, legacy: false });
    expect(rows.find((r) => r.kind === "lead" && r.id === l.id)).toMatchObject({ category: "delivery_time", value: 25000 });
    // seeded losses from before categories: no saved category, counted as Other or the guessed demo category, never dropped
    expect(summary.count).toBe(rows.length);
    expect(summary.byCategory.reduce((s, c) => s + c.count, 0)).toBe(rows.length);
    expect(summary.byCategory.find((c) => c.category === "competitor")!.value).toBeGreaterThanOrEqual(lost.grandTotal);
  });
});

describe("sketches on closed quotations", () => {
  it("cannot be added once won or lost, and only the owner can remove one", async () => {
    const q = await byProject("Lost job"); // lost above
    const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0]);
    const fid = await addQuoteFile(t.db, ids.admin!, q.id, "sketch.jpg", JPEG);
    as("sales");
    await t.db.update(quotations).set({ preparedBy: ids.sales }).where(eq(quotations.id, q.id));
    const up = new FormData();
    up.set("id", String(q.id));
    up.set("file", new File([JPEG], "late.jpg", { type: "image/jpeg" }));
    expect((await uploadQuoteFile(up)).error).toContain("closed");
    expect(await redirectOf(removeQuoteFile(fd({ id: q.id, fileId: fid, back: "quote" })))).toContain("Only the owner");
    expect((await listQuoteFiles(t.db, q.id)).length).toBe(1);
    as("admin");
    expect(await redirectOf(removeQuoteFile(fd({ id: q.id, fileId: fid, back: "quote" })))).toContain("File removed");
  });
});
