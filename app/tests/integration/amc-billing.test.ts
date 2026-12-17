/**
 * AMC billing gap (Dec 2026): an AMC invoice is tied to one billing period of the contract, so the same
 * period cannot be invoiced twice. A cancelled invoice frees its period. The new-invoice page fills in the
 * earliest unbilled period, and next_billing_date follows the earliest unbilled period.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as React from "react";
import { amcContracts, customers, salesInvoiceLines, salesInvoices, users } from "@/db/schema";
import { billingSchedule } from "@/lib/amc";
import { amcPeriodInvoices, linkLegacyAmcInvoices, unlinkedAmcInvoices } from "@/lib/amc-billing";
import { addDays, addMonths, fmtDate, todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

// the test transform compiles JSX to React.createElement, so the page needs React in scope
(globalThis as { React?: typeof React }).React = React;

const { createInvoice, cancelInvoice } = await import("@/app/(app)/billing/actions");
const { default: NewInvoicePage } = await import("@/app/(app)/billing/invoices/new/page");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

const today = todayIST();
// quarterly contract that started 4 months ago: periods 1 and 2 have started, 3 and 4 are still to come
const startDate = addMonths(today, -4);
const endDate = addDays(addMonths(startDate, 12), -1);
let customerId: number;
let contractId: number;
let periods: ReturnType<typeof billingSchedule>;

function invoiceForm(extra: Record<string, string | number>) {
  const f = new FormData();
  f.set("customerId", String(customerId));
  f.set("invoiceDate", today);
  f.set("lines", JSON.stringify([{ orderLineId: null, itemId: null, description: "AMC charges", qty: 1, rate: 30000, gstRate: 18 }]));
  for (const [k, v] of Object.entries(extra)) f.set(k, String(v));
  return f;
}
const idFrom = (url: string) => Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);
const nextBillingDate = async () => (await t.db.select({ d: amcContracts.nextBillingDate }).from(amcContracts).where(eq(amcContracts.id, contractId)))[0].d;

/** Hidden inputs and warning text the new-invoice page renders (walks the element tree without rendering it). */
function scan(node: unknown, out: { hidden: Record<string, unknown>; text: string[] } = { hidden: {}, text: [] }) {
  if (node == null || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.text.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const n of node) scan(n, out); return out; }
  if (typeof node === "object") {
    const props = (node as { props?: Record<string, unknown> }).props;
    if (props) {
      if (props.type === "hidden" && typeof props.name === "string") out.hidden[props.name] = props.value;
      for (const v of Object.values(props)) if (v && typeof v === "object") scan(v, out);
      if (typeof props.children === "string") out.text.push(props.children);
    }
  }
  return out;
}
const openNewInvoice = async (q: Record<string, string>) => scan(await NewInvoicePage({ searchParams: Promise.resolve({ customerId: String(customerId), amcId: String(contractId), ...q }) }));

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" };
  const [c] = await t.db.select({ id: customers.id }).from(customers).limit(1);
  customerId = c.id;
  const [k] = await t.db.insert(amcContracts).values({
    number: "AMC-TEST-1", customerId, startDate, endDate, value: 120000, billingFrequency: "quarterly", status: "active", nextBillingDate: startDate,
  }).returning({ id: amcContracts.id });
  contractId = k.id;
  periods = billingSchedule(startDate, endDate, 120000, "quarterly");
  expect(periods).toHaveLength(4);
});
afterAll(async () => { await t?.close(); });

describe("AMC billing periods", () => {
  let firstInvoiceId: number;

  it("the new-invoice page fills in period 1 first (arrears before the current period)", async () => {
    const r = await openNewInvoice({});
    expect(r.hidden.amcId).toBe(contractId);
    expect(r.hidden.amcPeriod).toBe(1);
  });

  it("an invoice needs the billing period when it is for an AMC", async () => {
    const url = await redirectOf(createInvoice(invoiceForm({ amcId: contractId })));
    expect(url).toContain("err=Choose which billing period of AMC AMC-TEST-1");
  });

  it("refuses a period that is not on the contract", async () => {
    const url = await redirectOf(createInvoice(invoiceForm({ amcId: contractId, amcPeriod: 9 })));
    expect(url).toContain("has no billing period 9");
  });

  it("links the invoice to the contract and period and moves next_billing_date on", async () => {
    const url = await redirectOf(createInvoice(invoiceForm({ amcId: contractId, amcPeriod: 1 })));
    firstInvoiceId = idFrom(url);
    expect(firstInvoiceId).toBeGreaterThan(0);
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, firstInvoiceId));
    expect([inv.amcContractId, inv.amcPeriodIndex]).toEqual([contractId, 1]);
    expect(await nextBillingDate()).toBe(periods[1].from);
  });

  it("refuses to bill the same period twice", async () => {
    const url = await redirectOf(createInvoice(invoiceForm({ amcId: contractId, amcPeriod: 1 })));
    expect(url).toContain("err=");
    expect(url).toContain("period 1");
    expect(url).toContain("is already billed on invoice");
    expect((await amcPeriodInvoices(t.db, contractId)).map((i) => i.periodIndex)).toEqual([1]);
  });

  it("the page then offers period 2, and warns when asked for period 1 again", async () => {
    expect((await openNewInvoice({})).hidden.amcPeriod).toBe(2);
    const again = await openNewInvoice({ amcPeriod: "1" });
    expect(again.hidden.amcPeriod).toBeUndefined();
    expect(again.text.join(" ")).toContain("already billed on invoice");
  });

  it("once every started period is billed, nothing is pre-filled; a later period can still be billed in advance", async () => {
    await redirectOf(createInvoice(invoiceForm({ amcId: contractId, amcPeriod: 2 })));
    const r = await openNewInvoice({});
    expect(r.hidden.amcPeriod).toBeUndefined();
    expect(r.text.join(" ")).toContain("that has started is already invoiced");
    expect((await openNewInvoice({ amcPeriod: "3" })).hidden.amcPeriod).toBe(3);
    expect(await nextBillingDate()).toBe(periods[2].from);
  });

  it("cancelling an invoice frees its period so it can be billed again", async () => {
    await redirectOf(cancelInvoice((() => { const f = new FormData(); f.set("invoiceId", String(firstInvoiceId)); f.set("reason", "Raised for the wrong period"); return f; })()));
    expect((await amcPeriodInvoices(t.db, contractId)).map((i) => i.periodIndex)).toEqual([2]);
    expect(await nextBillingDate()).toBe(periods[0].from);
    expect((await openNewInvoice({})).hidden.amcPeriod).toBe(1);
    const url = await redirectOf(createInvoice(invoiceForm({ amcId: contractId, amcPeriod: 1 })));
    expect(idFrom(url)).toBeGreaterThan(0);
  });

  it("the database refuses a second live invoice for the same period even without the app check", async () => {
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.amcContractId, contractId)).limit(1);
    const dup = { ...inv, id: undefined, number: `${inv.number}-DUP`, status: "issued" };
    await expect(t.db.insert(salesInvoices).values(dup)).rejects.toThrow();
    // a cancelled copy is allowed (the index only covers live invoices)
    await t.db.insert(salesInvoices).values({ ...dup, number: `${inv.number}-CXL`, status: "cancelled" });
  });

  it("refuses an AMC that belongs to another customer", async () => {
    const [other] = await t.db.select({ id: customers.id }).from(customers).where(eq(customers.active, true)).offset(1).limit(1);
    const f = invoiceForm({ amcId: contractId, amcPeriod: 3 });
    f.set("customerId", String(other.id));
    expect(await redirectOf(createInvoice(f))).toContain("belongs to a different customer");
  });
});

describe("linking AMC invoices raised before periods were tracked", () => {
  let k2: { id: number; number: string };
  const legacy = async (number: string, description: string, status = "issued") => {
    const [inv] = await t.db.insert(salesInvoices).values({
      number, customerId, invoiceDate: today, dueDate: today, subtotal: 30000, taxAmount: 5400, total: 35400, status,
    }).returning({ id: salesInvoices.id });
    await t.db.insert(salesInvoiceLines).values({ invoiceId: inv.id, description, qty: 1, rate: 30000, gstRate: 18, amount: 30000 });
    return inv.id;
  };

  beforeAll(async () => {
    [k2] = await t.db.insert(amcContracts).values({
      number: "AMC-TEST-2", customerId, startDate, endDate, value: 120000, billingFrequency: "quarterly", status: "active", nextBillingDate: startDate,
    }).returning({ id: amcContracts.id, number: amcContracts.number });
    const p = periods; // same dates as the first contract
    const old = (i: number) => `AMC charges: AMC-TEST-2, ${fmtDate(p[i].from)} to ${fmtDate(p[i].to)}`;
    await legacy("OLD-1", old(0));           // period 1
    await legacy("OLD-2", old(0));           // period 1 again: double billing
    await legacy("OLD-3", old(1));           // period 2
    await legacy("OLD-4", `AMC charges: AMC-TEST-2, ${fmtDate(p[0].from)} to ${fmtDate(addDays(p[0].to, 3))}`); // dates are not a period
    await legacy("OLD-5", old(2), "cancelled"); // cancelled: ignored
  });

  it("links exact matches, reports the double billing and the unmatched line", async () => {
    const r = await linkLegacyAmcInvoices(t.db);
    expect(r.linked).toEqual([{ invoice: "OLD-1", contract: "AMC-TEST-2", period: 1 }, { invoice: "OLD-3", contract: "AMC-TEST-2", period: 2 }]);
    expect(r.duplicates).toEqual([{ invoice: "OLD-2", contract: "AMC-TEST-2", period: 1, billedOn: "OLD-1" }]);
    expect(r.unmatched).toEqual(["OLD-4"]);
    expect((await amcPeriodInvoices(t.db, k2.id)).map((i) => [i.number, i.periodIndex])).toEqual([["OLD-1", 1], ["OLD-3", 2]]);
    expect((await t.db.select({ d: amcContracts.nextBillingDate }).from(amcContracts).where(eq(amcContracts.id, k2.id)))[0].d).toBe(periods[2].from);
  });

  it("the contract page lists the invoices left unlinked, and running again changes nothing", async () => {
    expect((await unlinkedAmcInvoices(t.db, k2.id, k2.number)).map((u) => u.number).sort()).toEqual(["OLD-2", "OLD-4"]);
    const again = await linkLegacyAmcInvoices(t.db);
    expect(again.linked).toEqual([]);
    expect((await amcPeriodInvoices(t.db, k2.id)).map((i) => i.number)).toEqual(["OLD-1", "OLD-3"]);
  });

  it("a new invoice for an already-linked old period is refused", async () => {
    const url = await redirectOf(createInvoice(invoiceForm({ amcId: k2.id, amcPeriod: 2 })));
    expect(url).toContain("is already billed on invoice OLD-3");
  });
});
