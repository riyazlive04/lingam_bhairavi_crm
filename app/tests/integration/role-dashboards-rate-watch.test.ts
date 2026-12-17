import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq, inArray, isNotNull, notInArray } from "drizzle-orm";
import { alerts, salesInvoiceLines, salesInvoices, salesOrderLines, users } from "@/db/schema";
import { runAgents } from "@/lib/agents";
import { addDays, todayIST } from "@/lib/format";
import { accountsDashboard, engineerDashboard, salesDashboard } from "@/lib/role-dashboards";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
beforeAll(async () => { t = await freshSeededDb(); });
afterAll(async () => { await t?.close(); });

const today = todayIST();
const range = { from: addDays(today, -60), to: today };

describe("role dashboards run on the seeded data", () => {
  it("accounts: money, ageing and lists", async () => {
    const r = await accountsDashboard(t.db, range, today, { expenses: true, orders: true });
    expect(r.invoiced.count).toBeGreaterThanOrEqual(0);
    for (const c of r.toCollect) expect(c.netDue).toBeGreaterThan(0);
    for (const o of r.notInvoiced) expect(o.uninvoicedValue).toBeGreaterThanOrEqual(0);
    for (const d of r.dueThisWeek.list) expect(d.dueDate >= today && d.dueDate <= addDays(today, 6)).toBe(true);
  });

  it("sales: a salesperson only counts their own quotations", async () => {
    const [sales] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "sales")).limit(1);
    const own = await salesDashboard(t.db, { id: sales.id, role: "sales" }, range, today, { leads: true, quotes: true });
    const all = await salesDashboard(t.db, { id: 1, role: "admin" }, range, today, { leads: true, quotes: true });
    expect(own.quotes.pipelineCount).toBeLessThanOrEqual(all.quotes.pipelineCount);
    expect(own.leads.open).toBeLessThanOrEqual(all.leads.open);
  });

  it("engineer: no money in the data", async () => {
    const [eng] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "engineer")).limit(1);
    const r = await engineerDashboard(t.db, eng?.id ?? null, range, today, { surveys: true, boq: true, projects: true });
    const team = await engineerDashboard(t.db, null, range, today, { surveys: true, boq: true, projects: true });
    expect(r.visits.upcoming).toBeLessThanOrEqual(team.visits.upcoming);
    expect(JSON.stringify(r)).not.toMatch(/"(rate|value|total|grandTotal|price|amount)"/i);
  });
});

describe("Rate Watch agent", () => {
  it("flags an invoice billed below its order rate, once, and clears it when fixed", async () => {
    const [line] = await t.db.select({ id: salesInvoiceLines.id, invoiceId: salesInvoiceLines.invoiceId, rate: salesInvoiceLines.rate, orderRate: salesOrderLines.rate })
      .from(salesInvoiceLines)
      .innerJoin(salesOrderLines, eq(salesOrderLines.id, salesInvoiceLines.orderLineId))
      .innerJoin(salesInvoices, eq(salesInvoices.id, salesInvoiceLines.invoiceId))
      .where(and(isNotNull(salesInvoiceLines.orderLineId), notInArray(salesInvoices.status, ["draft", "cancelled"])))
      .orderBy(desc(salesInvoices.invoiceDate)).limit(1);
    expect(line).toBeTruthy();
    const key = `rate:inv:${line.invoiceId}`;
    await t.db.update(salesInvoices).set({ invoiceDate: today }).where(eq(salesInvoices.id, line.invoiceId));
    await t.db.update(salesInvoiceLines).set({ rate: Number(line.orderRate) * 0.5 }).where(eq(salesInvoiceLines.id, line.id));

    const run = await runAgents(t.db, { trigger: "manual", only: "rate_watch" });
    expect(run.totals.errors).toBe(0);
    const open = await t.db.select().from(alerts).where(eq(alerts.dedupeKey, key));
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ agent: "rate_watch", assignedRole: "admin", status: "open", severity: "critical", link: `/billing/invoices/${line.invoiceId}` });
    expect(open[0].message).toContain("order rate");

    const again = await runAgents(t.db, { trigger: "manual", only: "rate_watch" });
    expect(again.outcomes[0].alertsCreated).toBe(0);

    await t.db.update(salesInvoiceLines).set({ rate: Number(line.orderRate) }).where(eq(salesInvoiceLines.id, line.id));
    await runAgents(t.db, { trigger: "manual", only: "rate_watch" });
    const [after] = await t.db.select({ status: alerts.status }).from(alerts).where(eq(alerts.dedupeKey, key));
    // the line now matches its order; it may still be flagged only if another rule fires (below the customer's usual rate)
    const stillLow = await t.db.select({ id: alerts.id }).from(alerts).where(and(eq(alerts.dedupeKey, key), inArray(alerts.status, ["open"])));
    if (stillLow.length) expect((await t.db.select({ m: alerts.message }).from(alerts).where(eq(alerts.dedupeKey, key)))[0].m).not.toContain("order rate");
    else expect(after.status).toBe("done");
  });
});
