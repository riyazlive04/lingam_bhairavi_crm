import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { expenseFiles, expenses, users } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { addExpenseFile, deleteExpenseFile, listExpenseFiles, readExpenseFile } from "@/app/(app)/expenses/_lib/files";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser | null = null;
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session }));
const { GET } = await import("@/app/(app)/expenses/[id]/files/[fileId]/route");

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0]);
const EXE = new Uint8Array([...Buffer.from("MZ"), 0x90, 0, 3, 0]);
type Who = { id: number; role: Role };
const who: Record<string, Who> = {};
const as = (w: Who): SessionUser => ({ id: w.id, role: w.role, name: "x", email: "x@x" });
const get = (eid: number, fid: number) => GET(new Request("http://x"), { params: Promise.resolve({ id: String(eid), fileId: String(fid) }) });

async function newVoucher(owner: Who, status = "pending") {
  const [e] = await t.db.insert(expenses).values({ voucherNo: `EXP/T/${Math.random()}`, date: "2026-12-01", category: "petrol", amount: 500, userId: owner.id, status })
    .returning({ id: expenses.id });
  return e.id;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const us = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of ["admin", "accounts", "engineer", "sales"] as const) who[r] = { id: us.find((u) => u.role === r)!.id, role: r };
});
afterAll(async () => { await t?.close(); });

describe("expense-receipt-photo", () => {
  it("AC1: the owner adds a bill photo to a pending voucher; it is listed and stored byte for byte", async () => {
    const eid = await newVoucher(who.engineer);
    const fid = await addExpenseFile(t.db, who.engineer, eid, "petrol bill.jpg", JPEG);
    const list = await listExpenseFiles(t.db, eid);
    expect(list.map((f) => [f.name, f.mime, f.size])).toEqual([["petrol bill.jpg", "image/jpeg", JPEG.length]]);
    expect(list.every((f) => !("data" in f))).toBe(true);
    expect(new Uint8Array((await readExpenseFile(t.db, who.engineer, eid, fid))!.data)).toEqual(JPEG);
  });

  it("AC3: a renamed .exe, an empty file and a sixth file are refused", async () => {
    const eid = await newVoucher(who.engineer);
    await expect(addExpenseFile(t.db, who.engineer, eid, "bill.jpg", EXE)).rejects.toThrow(/Only PDF, JPEG, PNG or WebP/);
    await expect(addExpenseFile(t.db, who.engineer, eid, "bill.jpg", new Uint8Array())).rejects.toThrow(/empty/);
    for (let i = 0; i < 5; i++) await addExpenseFile(t.db, who.engineer, eid, `b${i}.jpg`, JPEG);
    await expect(addExpenseFile(t.db, who.engineer, eid, "b6.jpg", JPEG)).rejects.toThrow(/can hold 5 files/);
    await expect(addExpenseFile(t.db, who.engineer, 999999, "b.jpg", JPEG)).rejects.toThrow(/Voucher not found/);
  });

  it("only the owner (or admin) adds to a voucher; accounts cannot add to someone else's", async () => {
    const eid = await newVoucher(who.engineer);
    await expect(addExpenseFile(t.db, who.accounts, eid, "b.jpg", JPEG)).rejects.toThrow(/only to your own voucher/);
    await expect(addExpenseFile(t.db, who.sales, eid, "b.jpg", JPEG)).rejects.toThrow(/only to your own voucher/);
    expect(await addExpenseFile(t.db, who.admin, eid, "b.jpg", JPEG)).toBeGreaterThan(0);
  });

  it("AC4: the file URL is for approvers and the owner only; others get 404, logged out 401", async () => {
    const eid = await newVoucher(who.engineer);
    const fid = await addExpenseFile(t.db, who.engineer, eid, "bill.jpg", JPEG);
    session = null;
    expect((await get(eid, fid)).status).toBe(401);
    session = as(who.sales);
    expect((await get(eid, fid)).status).toBe(404);
    session = as(who.engineer);
    const ok = await get(eid, fid);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/jpeg");
    expect(ok.headers.get("content-disposition")).toMatch(/^inline; filename="bill.jpg"/);
    session = as(who.accounts);
    expect((await get(eid, fid)).status).toBe(200);
    expect((await get(eid + 1000, fid)).status).toBe(404);
  });

  it("AC5: an approved voucher is final: no add or remove, even for its owner; the photo stays viewable", async () => {
    const eid = await newVoucher(who.engineer);
    const fid = await addExpenseFile(t.db, who.engineer, eid, "bill.jpg", JPEG);
    await t.db.update(expenses).set({ status: "approved" }).where(eq(expenses.id, eid));
    await expect(addExpenseFile(t.db, who.engineer, eid, "b2.jpg", JPEG)).rejects.toThrow(/awaits approval/);
    await expect(deleteExpenseFile(t.db, who.engineer, eid, fid)).rejects.toThrow(/awaits approval/);
    await expect(deleteExpenseFile(t.db, who.admin, eid, fid)).rejects.toThrow(/awaits approval/);
    expect(await readExpenseFile(t.db, who.accounts, eid, fid)).not.toBeNull();
  });

  it("AC6: remove is audited; deleting the voucher deletes its files", async () => {
    const eid = await newVoucher(who.engineer);
    const fid = await addExpenseFile(t.db, who.engineer, eid, "bill.jpg", JPEG);
    await deleteExpenseFile(t.db, who.engineer, eid, fid);
    expect(await scalar(t.client, "select count(*) from audit_log where entity_type = 'expense_file' and entity_id = $1", [fid])).toBe(2);

    // deleteExpense action: same transaction removes allocations, files and the voucher
    const eid2 = await newVoucher(who.engineer);
    await addExpenseFile(t.db, who.engineer, eid2, "bill.jpg", JPEG);
    session = as(who.engineer);
    vi.doMock("next/navigation", () => ({ redirect: () => { throw new Error("REDIRECT"); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
    vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));
    vi.doMock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => as(who.engineer) }));
    vi.resetModules();
    const { deleteExpense } = await import("@/app/(app)/expenses/actions");
    const fd = new FormData(); fd.set("id", String(eid2));
    await expect(deleteExpense(fd)).rejects.toThrow("REDIRECT");
    expect(await t.db.select().from(expenses).where(eq(expenses.id, eid2))).toHaveLength(0);
    expect(await t.db.select({ id: expenseFiles.id }).from(expenseFiles).where(eq(expenseFiles.expenseId, eid2))).toHaveLength(0);
  });
});
