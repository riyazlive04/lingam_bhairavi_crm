/** v6: the site engineer's sketch on a quotation: stored, listed without bytes, served to the engineer, never to a store user. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { quotations, users } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import { addQuoteFile, deleteQuoteFile, listQuoteFiles } from "@/app/(app)/quotations/_lib/files";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser | null = null;
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session }));
const { GET } = await import("@/app/(app)/tech-boq/[id]/files/[fileId]/route");

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0]);
const EXE = new Uint8Array([...Buffer.from("MZ"), 0x90, 0, 3, 0]);
let qid: number;
let eng: { id: number; role: "engineer" };
let store: { id: number; role: "store" };

beforeAll(async () => {
  t = await freshSeededDb();
  const us = await t.db.select({ id: users.id, role: users.role, name: users.name, email: users.email }).from(users);
  eng = { id: us.find((u) => u.role === "engineer")!.id, role: "engineer" };
  store = { id: us.find((u) => u.role === "store")!.id, role: "store" };
  const [q] = await t.db.select({ id: quotations.id }).from(quotations).limit(1);
  qid = q.id;
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("quotation sketches", () => {
  it("stores a photo, refuses other files, and serves it to the engineer only", async () => {
    const fid = await addQuoteFile(t.db, eng.id, qid, "site sketch.jpg", JPEG);
    await expect(addQuoteFile(t.db, eng.id, qid, "virus.exe", EXE)).rejects.toThrow();
    const list = await listQuoteFiles(t.db, qid);
    expect(list.map((f) => f.name)).toContain("site sketch.jpg");
    const call = () => GET(new Request("http://x"), { params: Promise.resolve({ id: String(qid), fileId: String(fid) }) });
    session = { ...eng, name: "E", email: "e@x" } as unknown as SessionUser;
    expect((await call()).status).toBe(200);
    session = { ...store, name: "S", email: "s@x" } as unknown as SessionUser;
    expect((await call()).status).toBe(404);
    await deleteQuoteFile(t.db, eng.id, qid, fid);
    expect((await listQuoteFiles(t.db, qid)).length).toBe(0);
  });
});
