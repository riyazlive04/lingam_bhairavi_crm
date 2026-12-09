import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { purchaseOrders, users, vendors } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import { PO_FILES_PER_PO, addPoFile, canRemovePoFiles, deletePoFile, listPoFiles, readPoFile } from "@/app/(app)/purchase-orders/_lib/files";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser | null = null;
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session }));
const { GET } = await import("@/app/(app)/purchase-orders/[id]/files/[fileId]/route");

const PDF = new Uint8Array([...Buffer.from("%PDF-1.7\n"), 0, 1, 2, 255]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0]);
const EXE = new Uint8Array([...Buffer.from("MZ"), 0x90, 0, 3, 0]);
let vendorId: number;
let poId: number;
let admin: { id: number; role: "admin" };
let purchase: { id: number; role: "purchase" };

async function newPo(number: string) {
  const [po] = await t.db.insert(purchaseOrders).values({ number, vendorId, poDate: "2026-12-01" }).returning({ id: purchaseOrders.id });
  return po.id;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const us = await t.db.select({ id: users.id, role: users.role }).from(users);
  admin = { id: us.find((u) => u.role === "admin")!.id, role: "admin" };
  purchase = { id: us.find((u) => u.role === "purchase")!.id, role: "purchase" };
  const [v] = await t.db.select({ id: vendors.id }).from(vendors).limit(1);
  vendorId = v.id;
  poId = await newPo("PO/TEST/1");
});
afterAll(async () => { await t?.close(); });

const get = (pid: number, fid: number) => GET(new Request("http://x"), { params: Promise.resolve({ id: String(pid), fileId: String(fid) }) });

describe("po-files", () => {
  it("stores a vendor PDF and photo byte for byte and lists them without the bytes", async () => {
    const pdfId = await addPoFile(t.db, purchase.id, poId, "Vendor quote.pdf", PDF);
    await addPoFile(t.db, purchase.id, poId, "challan.jpg", JPEG);
    const list = await listPoFiles(t.db, poId);
    expect(list.map((f) => [f.name, f.mime, f.size])).toEqual([
      ["Vendor quote.pdf", "application/pdf", PDF.length],
      ["challan.jpg", "image/jpeg", JPEG.length],
    ]);
    expect(list.every((f) => !("data" in f))).toBe(true);
    expect(new Uint8Array((await readPoFile(t.db, poId, pdfId))!.data)).toEqual(PDF);
  });

  it("rejects a disguised .exe and an unknown PO", async () => {
    await expect(addPoFile(t.db, purchase.id, poId, "quote.pdf", EXE)).rejects.toThrow(/Only PDF, JPEG, PNG or WebP/);
    await expect(addPoFile(t.db, purchase.id, 999999, "a.pdf", PDF)).rejects.toThrow(/not found/);
  });

  it("caps a PO at the file limit", async () => {
    const id = await newPo("PO/TEST/CAP");
    for (let i = 0; i < PO_FILES_PER_PO; i++) await addPoFile(t.db, purchase.id, id, `p${i}.pdf`, PDF);
    await expect(addPoFile(t.db, purchase.id, id, "one-more.pdf", PDF)).rejects.toThrow(/can hold 15 files/);
  });

  it("download needs a session and PO read access, and the file must belong to the PO", async () => {
    const [f] = await listPoFiles(t.db, poId);
    session = null;
    expect((await get(poId, f.id)).status).toBe(401);
    session = { id: 1, name: "E", email: "e@x", role: "engineer" };
    expect((await get(poId, f.id)).status).toBe(404);
    session = { id: purchase.id, name: "P", email: "p@x", role: "purchase" };
    expect((await get(poId + 1000, f.id)).status).toBe(404);
    expect((await get(poId, 999999)).status).toBe(404);
    const ok = await get(poId, f.id);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/pdf");
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(PDF);
  });

  it("live PO: purchase can remove; closed PO: owner only; both audited", async () => {
    const id1 = await addPoFile(t.db, purchase.id, poId, "a.jpg", JPEG);
    await deletePoFile(t.db, purchase, poId, id1);
    expect(await readPoFile(t.db, poId, id1)).toBeNull();
    expect(await scalar(t.client, "select count(*) from audit_log where entity_type = 'purchase_order_file' and entity_id = $1 and action in ('create','delete')", [id1])).toBe(2);

    const id2 = await addPoFile(t.db, purchase.id, poId, "b.jpg", JPEG);
    await t.db.update(purchaseOrders).set({ status: "closed" }).where(eq(purchaseOrders.id, poId));
    await expect(deletePoFile(t.db, purchase, poId, id2)).rejects.toThrow(/Only the owner/);
    await expect(deletePoFile(t.db, admin, poId + 1000, id2)).rejects.toThrow(/not found/);
    await deletePoFile(t.db, admin, poId, id2);
    expect(await readPoFile(t.db, poId, id2)).toBeNull();
    expect(canRemovePoFiles("sent", "purchase")).toBe(true);
    expect(canRemovePoFiles("received", "purchase")).toBe(false);
  });

  it("deleting a PO removes its files (FK cascade)", async () => {
    const id = await newPo("PO/TEST/DEL");
    await addPoFile(t.db, purchase.id, id, "x.pdf", PDF);
    await t.db.delete(purchaseOrders).where(eq(purchaseOrders.id, id));
    expect(await listPoFiles(t.db, id)).toEqual([]);
  });
});
