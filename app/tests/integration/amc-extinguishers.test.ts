/**
 * AMC extinguisher register (Dec 2026): import the customer's monthly report sheets (one sheet per site, title rows
 * above the headings), import again without duplicates, record the monthly checks on a visit, and edit a contract
 * (engineer moves upcoming visits, replanning never touches done visits). Who may do what.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { and, asc, eq } from "drizzle-orm";
import { amcContracts, amcExtinguisherChecks, amcVisits, auditLog, customers, extinguisherAssets, users } from "@/db/schema";
import { addDays, todayIST } from "@/lib/format";
import { REGISTER_CHECK_ITEM } from "@/lib/amc-extinguishers";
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

const { applyExtinguisherImport, previewExtinguisherImport, saveExtinguisherChecks } = await import("@/app/(app)/amc/extinguisher-actions");
const { updateContract } = await import("@/app/(app)/amc/actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

const today = todayIST();
let contractId: number;
let adminId: number;
let engineerId: number;
let otherEngineerId: number;
let coordinatorId: number;

async function customerWorkbook(): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const head = ["Sl. No.", "FE Cylinder Sl. No", "Department Location", "FE Type", "F/E Capacity", "Refilling Date", "Next Refilling Due Date", "Next HP Test Due Date", "Remarks"];
  const h1 = wb.addWorksheet("Hanger 1");
  h1.addRow(["AIR WORKS INDIA ENGINEERING PVT. LTD."]);
  h1.addRow(["FIRE EXTINGUISHERS MONTHLY REPORT"]);
  h1.addRow(["LOCATION - HANGER - 1", null, null, null, null, null, null, "Service On: 14.11.2026"]);
  h1.addRow(head);
  h1.addRow([1, "H1/01", "Security Office", "ABC", "6 KG", "12-06-2026", "11-06-2027", "11-06-2029", null]);
  h1.addRow([2, "H1/02", "Store", "CO2", "4.5 KG", new Date(Date.UTC(2026, 5, 12)), "11.06.2027", null, null]);
  const sp = wb.addWorksheet("Spares");
  sp.addRow(head);
  sp.addRow([1, null, "Spares", "ABC", "6 KG", null, null, null, null]);
  const buf = await wb.xlsx.writeBuffer();
  return new File([buf as ArrayBuffer], "airworks.xlsx");
}

function importForm(file: File) {
  const f = new FormData();
  f.set("contractId", String(contractId));
  f.set("file", file);
  return f;
}

beforeAll(async () => {
  t = await freshSeededDb();
  [{ id: adminId }] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  const engs = await t.db.select({ id: users.id }).from(users).where(and(eq(users.role, "engineer"), eq(users.active, true))).limit(2);
  engineerId = engs[0].id;
  otherEngineerId = engs[1]?.id ?? engs[0].id;
  const [coord] = await t.db.insert(users).values({ name: "Coordinator", email: "coord-ext@x", passwordHash: "x", role: "coordinator", active: true }).returning({ id: users.id });
  coordinatorId = coord.id;
  session = { id: adminId, role: "admin", name: "Owner", email: "owner@x" };
  const [c] = await t.db.select({ id: customers.id }).from(customers).limit(1);
  const [k] = await t.db.insert(amcContracts).values({
    number: "AMC-EXT-1", customerId: c.id, startDate: addDays(today, -60), endDate: addDays(today, 300), value: 90000,
    status: "active", responseHours: 24, systems: ["extinguisher_refill"], visitsPerYear: 12,
  }).returning({ id: amcContracts.id });
  contractId = k.id;
});
afterAll(async () => { await t?.close(); });

const assets = () => t.db.select().from(extinguisherAssets).where(eq(extinguisherAssets.contractId, contractId)).orderBy(asc(extinguisherAssets.sortOrder));

describe("importing the customer's extinguisher list", () => {
  it("previews the customer's own sheets: sites from LOCATION lines and sheet names", async () => {
    const s = await previewExtinguisherImport({ status: "idle" }, importForm(await customerWorkbook()));
    expect(s.status).toBe("preview");
    if (s.status !== "preview") return;
    expect(s.counts).toEqual({ new: 3, update: 0 });
    expect(s.sites).toEqual([{ site: "HANGER - 1", count: 2 }, { site: "Spares", count: 1 }]);
    expect(await assets()).toHaveLength(0);
  });

  it("imports with dates read day first and Excel dates, and keeps refills working", async () => {
    const s = await applyExtinguisherImport({ status: "idle" }, importForm(await customerWorkbook()));
    expect(s).toMatchObject({ status: "done", created: 3, updated: 0 });
    const list = await assets();
    expect(list.map((a) => [a.site, a.serialNo, a.extType, a.capacity])).toEqual([
      ["HANGER - 1", "H1/01", "ABC 6 KG", "6 KG"], ["HANGER - 1", "H1/02", "CO2 4.5 KG", "4.5 KG"], ["Spares", null, "ABC 6 KG", "6 KG"],
    ]);
    expect(list[0]).toMatchObject({ lastRefillDate: "2026-06-12", nextDueDate: "2027-06-11", hptDueDate: "2029-06-11", status: "active", qty: 1 });
    expect(list[1].lastRefillDate).toBe("2026-06-12");
    // no dates at all: due at the contract end so it still shows in the refill tracker
    const [k] = await t.db.select().from(amcContracts).where(eq(amcContracts.id, contractId));
    expect(list[2].nextDueDate).toBe(k.endDate);
    expect(list[0].customerId).toBe(k.customerId);
  });

  it("importing the same file again updates instead of adding twice", async () => {
    const s = await applyExtinguisherImport({ status: "idle" }, importForm(await customerWorkbook()));
    expect(s).toMatchObject({ status: "done", created: 0, updated: 3 });
    expect(await assets()).toHaveLength(3);
  });

  it("the coordinator can import; an engineer cannot", async () => {
    session = { id: coordinatorId, role: "coordinator", name: "Coordinator", email: "coord-ext@x" };
    expect((await previewExtinguisherImport({ status: "idle" }, importForm(await customerWorkbook()))).status).toBe("preview");
    session = { id: engineerId, role: "engineer", name: "Engineer", email: "eng@x" };
    const s = await previewExtinguisherImport({ status: "idle" }, importForm(await customerWorkbook()));
    expect(s.status).toBe("error");
    session = { id: adminId, role: "admin", name: "Owner", email: "owner@x" };
  });
});

describe("monthly checks on a visit", () => {
  let visitId: number;
  const form = (checks: unknown[], finish = false) => {
    const f = new FormData();
    f.set("contractId", String(contractId));
    f.set("visitId", String(visitId));
    f.set("doneDate", today);
    f.set("checks", JSON.stringify(checks));
    if (finish) f.set("finish", "1");
    return f;
  };

  beforeAll(async () => {
    const [v] = await t.db.insert(amcVisits).values({ contractId, scheduledDate: today, status: "scheduled", engineerId }).returning({ id: amcVisits.id });
    visitId = v.id;
  });

  it("saves progress without finishing the visit and keeps one checklist line", async () => {
    session = { id: engineerId, role: "engineer", name: "Engineer", email: "eng@x" };
    const [a, b] = await assets();
    const url = await redirectOf(saveExtinguisherChecks(form([{ assetId: a.id, result: "ok" }, { assetId: b.id, result: "missing", remarks: "Not at store" }])));
    expect(url).toContain("Checks saved");
    const checks = await t.db.select().from(amcExtinguisherChecks).where(eq(amcExtinguisherChecks.visitId, visitId));
    expect(checks.map((c) => c.result).sort()).toEqual(["missing", "ok"]);
    const [v] = await t.db.select().from(amcVisits).where(eq(amcVisits.id, visitId));
    expect(v.status).toBe("scheduled");
    expect(v.checklist.filter((c) => c.item === REGISTER_CHECK_ITEM)).toEqual([
      { item: REGISTER_CHECK_ITEM, ok: false, remark: "2 of 3 checked, 1 OK; 1 missing (H1/02)" },
    ]);
  });

  it("finishing marks the visit done; a cleared unit loses its check", async () => {
    const [a, b, c] = await assets();
    const url = await redirectOf(saveExtinguisherChecks(form([{ assetId: a.id, result: "ok" }, { assetId: b.id, result: null }, { assetId: c.id, result: "ok" }], true)));
    expect(url).toContain("Visit done. 2 extinguishers checked");
    const checks = await t.db.select().from(amcExtinguisherChecks).where(eq(amcExtinguisherChecks.visitId, visitId));
    expect(checks).toHaveLength(2);
    const [v] = await t.db.select().from(amcVisits).where(eq(amcVisits.id, visitId));
    expect(v).toMatchObject({ status: "done", doneDate: today });
    expect(v.checklist.find((x) => x.item === REGISTER_CHECK_ITEM)?.ok).toBe(true);
  });

  it("another engineer cannot record checks on this visit", async () => {
    if (otherEngineerId === engineerId) return;
    session = { id: otherEngineerId, role: "engineer", name: "Other", email: "o@x" };
    const [a] = await assets();
    const url = await redirectOf(saveExtinguisherChecks(form([{ assetId: a.id, result: "damaged" }])));
    expect(url).toContain("assigned to another engineer");
    session = { id: adminId, role: "admin", name: "Owner", email: "owner@x" };
  });
});

describe("editing a contract", () => {
  const editForm = (over: Record<string, string>) => {
    const f = new FormData();
    const base: Record<string, string> = {
      id: String(contractId), siteAddress: "Hangar road", scope: "Monthly check", startDate: addDays(today, -60), endDate: addDays(today, 300),
      value: "90000", billingFrequency: "yearly", visitsPerYear: "12", coverage: "non_comprehensive", responseHours: "24", engineerId: "", notes: "",
    };
    for (const [k, v] of Object.entries({ ...base, ...over })) f.set(k, v);
    f.append("systems", "extinguisher_refill");
    return f;
  };

  it("an engineer cannot edit the contract", async () => {
    session = { id: engineerId, role: "engineer", name: "Engineer", email: "eng@x" };
    expect(await redirectOf(updateContract(editForm({})))).toContain("Only the owner, sales or the coordinator");
  });

  it("the coordinator assigns the site engineer; upcoming visits move to them", async () => {
    session = { id: coordinatorId, role: "coordinator", name: "Coordinator", email: "coord-ext@x" };
    const [future] = await t.db.insert(amcVisits).values({ contractId, scheduledDate: addDays(today, 20), status: "scheduled" }).returning({ id: amcVisits.id });
    const url = await redirectOf(updateContract(editForm({ engineerId: String(otherEngineerId), siteAddress: "Hangar road, Gate 3" })));
    expect(url).toContain("Contract saved");
    const [k] = await t.db.select().from(amcContracts).where(eq(amcContracts.id, contractId));
    expect(k).toMatchObject({ engineerId: otherEngineerId, siteAddress: "Hangar road, Gate 3" });
    const [v] = await t.db.select().from(amcVisits).where(eq(amcVisits.id, future.id));
    expect(v.engineerId).toBe(otherEngineerId);
    const logs = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "amc_contract"), eq(auditLog.entityId, contractId)));
    expect(logs.some((l) => l.userId === coordinatorId)).toBe(true);
  });

  it("replanning replaces only future scheduled visits; done visits stay", async () => {
    session = { id: adminId, role: "admin", name: "Owner", email: "owner@x" };
    const before = await t.db.select().from(amcVisits).where(eq(amcVisits.contractId, contractId));
    const done = before.filter((v) => v.status === "done").map((v) => v.id);
    const url = await redirectOf(updateContract(editForm({ visitsPerYear: "4", engineerId: String(otherEngineerId), replan: "1" })));
    expect(url).toContain("Upcoming visits planned again");
    const after = await t.db.select().from(amcVisits).where(eq(amcVisits.contractId, contractId));
    for (const id of done) expect(after.some((v) => v.id === id && v.status === "done")).toBe(true);
    const future = after.filter((v) => v.status === "scheduled" && v.scheduledDate >= today);
    expect(future.length).toBeGreaterThan(0);
    expect(future.length).toBeLessThanOrEqual(4);
    expect(future.every((v) => v.engineerId === otherEngineerId)).toBe(true);
  });
});
