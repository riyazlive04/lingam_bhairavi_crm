/**
 * v10 client meeting (31 Dec 2026): "In the master BOQ, part numbers should come. Once we have part numbers we match
 * them and update the stock report." The master BOQ upload reads a PART NO. column and saves it as the item code:
 * existing items matched by description take the new part number (audited), a part number another item already has is
 * a conflict that changes nothing, new items keep their part number, rows without one keep the current code, and the
 * template's code column is headed PART NO. All data is fictional.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { and, eq, inArray } from "drizzle-orm";
import { auditLog, items, users } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { classifyHeader, parseMasterSheets, planMasterImport, type ExistingItem } from "@/lib/master-boq";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role, number>> = {};
const as = (role: Role) => { session = { id: ids[role]!, role, name: role, email: `${role}@lbe.demo` }; };

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({
  getSession: async () => session,
  requireUser: async () => session,
  requireWrite: async (m: string) => {
    const { canWrite } = await import("@/lib/rbac");
    if (!canWrite(session.role, m as never)) throw new Error("You do not have permission for this action");
    return session;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const importActions = await import("@/app/(app)/items/master-import/actions");
const server = await import("@/lib/master-boq-server");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

const HEAD = ["S.NO", "PART NO.", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "SUPPLIER PRICE", "CUSTOMER PRICE"];
type Line = [partNo: string | null, description: string, supplier: number, customer: number];

async function xlsx(lines: Line[], head = HEAD): Promise<File> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("SPRINKLER");
  ws.addRow(head);
  lines.forEach(([code, d, s, c], i) => ws.addRow([i + 1, code, d, "Firetech", "Nos", s, c]));
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return new File([new Uint8Array(buf)], "MASTER BOQ WITH PART NO.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

const form = (o: Record<string, string | boolean | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) {
    if (v instanceof File) f.set(k, v);
    else if (v !== false) f.set(k, v === true ? "on" : v);
  }
  return f;
};

async function previewAndApply(file: File) {
  const st = await importActions.previewMasterImport({ status: "idle" }, form({ file, replace: false }));
  if (st.status !== "ready") throw new Error(`preview failed: ${JSON.stringify(st)}`);
  const msg = await redirectOf(importActions.applyMasterImportAction(form({ rows: JSON.stringify(st.rows.map(({ action: _a, oldCode: _o, ...r }) => { void _a; void _o; return r; })) })));
  return { st, msg };
}

const PENDANT = "Fictional pendant sprinkler 15 mm 68 deg C";
const UPRIGHT = "Fictional upright sprinkler 15 mm 68 deg C";
const SIDEWALL = "Fictional sidewall sprinkler 15 mm";
const ALARM = "Fictional alarm valve 150 mm";
const FLOW = "Fictional flow switch 100 mm";
const BULB = "Fictional quartz bulb sprinkler 20 mm";
const DELUGE = "Fictional deluge valve 100 mm";

const FILE: Line[] = [
  ["lb-p-0001 ", PENDANT, 210, 320], // existing item, new part number (stored upper case, trimmed)
  ["LB-P-0900", UPRIGHT, 220, 330], // the flow switch already has LB-P-0900: conflict
  [null, SIDEWALL, 230, 340], // no part number: code stays
  ["LB-P-0002", BULB, 400, 560], // new item with its part number
  ["LB-P-0001", DELUGE, 9000, 12500], // new item, but row 1 took LB-P-0001: conflict, next free code
  ["mb-sprinkler-704", ALARM, 6000, 8200], // the item's own code (case ignored): no change
];

const byName = async () => new Map((await t.db.select().from(items).where(inArray(items.name, [PENDANT, UPRIGHT, SIDEWALL, ALARM, FLOW, BULB, DELUGE]))).map((i) => [i.name, i]));

beforeAll(async () => {
  t = await freshSeededDb();
  for (const r of await t.db.select({ id: users.id, role: users.role }).from(users)) ids[r.role as Role] ??= r.id;
  const base = { system: "hydrant_sprinkler", groupName: "Sprinkler system", uom: "Nos", make: "Firetech" } as const;
  await t.db.insert(items).values([
    { ...base, code: "MB-SPRINKLER-701", name: PENDANT, description: PENDANT, boqCategory: "sprinkler", supplierPrice: 200, customerPrice: 300 },
    { ...base, code: "MB-SPRINKLER-702", name: UPRIGHT, description: UPRIGHT, boqCategory: "sprinkler", supplierPrice: 200, customerPrice: 300 },
    { ...base, code: "MB-SPRINKLER-703", name: SIDEWALL, description: SIDEWALL, boqCategory: "sprinkler", supplierPrice: 200, customerPrice: 300 },
    { ...base, code: "MB-SPRINKLER-704", name: ALARM, description: ALARM, boqCategory: "sprinkler", supplierPrice: 5000, customerPrice: 8000 },
    // a stock item (not in the master) that already carries the part number LB-P-0900
    { ...base, code: "LB-P-0900", name: FLOW, description: FLOW, groupName: "Flow switch", make: "Systemsensor" },
  ]);
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("PART NO. column headers", () => {
  it("reads the part number column under its usual names", () => {
    for (const h of ["PART NO", "PART NO.", "Part No.", "PART NUMBER", "Part Number", "PARTNO", "P/N", "ITEM CODE", "CODE", "Item Code"]) expect(classifyHeader(h), h).toBe("code");
    // a tax code is not a part number; serial number and description still read as before
    expect(classifyHeader("HSN CODE")).toBeNull();
    expect(classifyHeader("S.NO")).toBe("sno");
    expect(classifyHeader("Particulars")).toBe("description");
  });

  it("puts the part number on the row, trimmed and upper case, for each header variant", () => {
    for (const h of ["PART NO.", "PART NUMBER", "ITEM CODE", "CODE"]) {
      const r = parseMasterSheets([{ name: "PUMP", grid: [["S.NO", h, "MATERIAL DESCRIPTION", "UNIT"], [1, "  lb-p-0042 ", "Fictional jockey pump 180 LPM", "Nos"], [2, null, "Fictional pressure gauge", "Nos"]] }]);
      expect(r.rows.map((x) => x.code), h).toEqual(["LB-P-0042", null]);
      expect(r.sheets[0].columns).toContain("part no.");
    }
  });
});

describe("planMasterImport with part numbers", () => {
  const item = (o: Partial<ExistingItem> & { id: number; code: string; name: string }): ExistingItem => ({
    description: null, make: null, boqCategory: "pump", active: true, supplierPrice: null, customerPrice: null, erectionRate: 0, ...o,
  });
  it("a part number typed on the wrong row never renames the item that has it; that item is not archived either", () => {
    const rows = parseMasterSheets([{ name: "PUMP", grid: [["S.NO", "PART NO", "MATERIAL DESCRIPTION", "UNIT"], [1, "LB-P-0007", "Fictional main pump 2280 LPM", "Nos"]] }]).rows;
    const plan = planMasterImport([
      item({ id: 1, code: "MB-PUMP-001", name: "Fictional main pump 2280 LPM" }),
      item({ id: 2, code: "LB-P-0007", name: "Fictional jockey pump 180 LPM" }),
    ], rows, true);
    expect(plan.updates.map((u) => [u.id, u.newCode])).toEqual([[1, null]]);
    expect(plan.codeConflicts).toMatchObject([{ code: "LB-P-0007", keptCode: "MB-PUMP-001", usedBy: expect.stringContaining("LB-P-0007") }]);
    expect(plan.archives).toEqual([]);
  });

  it("two items never swap codes in one import", () => {
    const rows = parseMasterSheets([{ name: "PUMP", grid: [["S.NO", "PART NO", "MATERIAL DESCRIPTION", "UNIT"], [1, "X-2", "Fictional pump one", "Nos"], [2, "X-1", "Fictional pump two", "Nos"]] }]).rows;
    const plan = planMasterImport([item({ id: 1, code: "X-1", name: "Fictional pump one" }), item({ id: 2, code: "X-2", name: "Fictional pump two" })], rows, false);
    expect(plan.updates.map((u) => [u.id, u.newCode])).toEqual([[1, null], [2, null]]);
    expect(plan.codeConflicts.map((c) => c.code)).toEqual(["X-2", "X-1"]);
  });
});

describe("master BOQ upload with part numbers", () => {
  it("previews the part-number changes and conflicts", async () => {
    as("admin");
    const st = await importActions.previewMasterImport({ status: "idle" }, form({ file: await xlsx(FILE) }));
    if (st.status !== "ready") throw new Error(JSON.stringify(st));
    expect(st.counts).toMatchObject({ create: 2, update: 4, partNos: 1, partNoConflicts: 2 });
    expect(st.rows.find((r) => r.description === PENDANT)).toMatchObject({ action: "update", code: "LB-P-0001", oldCode: "MB-SPRINKLER-701" });
    expect(st.rows.find((r) => r.description === UPRIGHT)).toMatchObject({ action: "update", oldCode: null });
    expect(st.codeConflicts).toEqual([
      expect.objectContaining({ code: "LB-P-0900", keptCode: "MB-SPRINKLER-702", usedBy: expect.stringContaining(FLOW) }),
      expect.objectContaining({ code: "LB-P-0001", keptCode: null, usedBy: expect.stringMatching(/SPRINKLER row 2 of this file/) }),
    ]);
  });

  it("applies: existing item takes the part number, conflicts change nothing, new items keep theirs, blank keeps the code", async () => {
    as("admin");
    const { msg } = await previewAndApply(await xlsx(FILE));
    expect(msg).toMatch(/Master BOQ imported: 2 new, 4 updated/);
    expect(msg).toMatch(/1 part number updated/);
    expect(msg).toMatch(/2 part numbers not used/);
    const m = await byName();
    expect(m.get(PENDANT)).toMatchObject({ code: "LB-P-0001", customerPrice: 320 });
    // conflict: both the row's item and the item that has the part number stay as they were (prices still update)
    expect(m.get(UPRIGHT)).toMatchObject({ code: "MB-SPRINKLER-702", customerPrice: 330 });
    expect(m.get(FLOW)).toMatchObject({ code: "LB-P-0900", name: FLOW, boqCategory: null, make: "Systemsensor" });
    expect(m.get(SIDEWALL)?.code).toBe("MB-SPRINKLER-703");
    expect(m.get(ALARM)?.code).toBe("MB-SPRINKLER-704");
    expect(m.get(BULB)).toMatchObject({ code: "LB-P-0002", boqCategory: "sprinkler", customerPrice: 560 });
    expect(m.get(DELUGE)?.code).toMatch(/^MB-SPRINKLER-\d{3}$/);
    // each part-number change is audited with the old and new code
    const logs = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "item"), eq(auditLog.entityId, m.get(PENDANT)!.id)));
    expect(logs.map((l) => l.changes)).toContainEqual({ code: ["MB-SPRINKLER-701", "LB-P-0001"] });
    expect(await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "item"), eq(auditLog.entityId, m.get(UPRIGHT)!.id)))).toHaveLength(0);
  });

  it("uploading the same file again matches by part number and changes no code", async () => {
    as("admin");
    const { st, msg } = await previewAndApply(await xlsx(FILE));
    if (st.status !== "ready") throw new Error();
    // the deluge valve now exists (by description), so only the upright row's part number is still a conflict...
    // ...and the deluge row's LB-P-0001 (on the pendant sprinkler) too
    expect(st.counts).toMatchObject({ create: 0, update: 6, partNos: 0, partNoConflicts: 2 });
    expect(msg).not.toMatch(/part numbers? updated/);
    const m = await byName();
    expect(m.get(PENDANT)?.code).toBe("LB-P-0001");
    expect(m.get(BULB)?.code).toBe("LB-P-0002");
  });

  it("the template heads the code column PART NO. and reads back the part numbers", async () => {
    const buf = await server.masterTemplateWorkbook(t.db);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("SPRINKLER")!;
    expect(ws.getRow(1).getCell(2).value).toBe("PART NO.");
    const back = await server.readMasterWorkbook("master-boq-template.xlsx", new Uint8Array(buf));
    expect(back.rows.find((r) => r.description === PENDANT)?.code).toBe("LB-P-0001");
  });
});
