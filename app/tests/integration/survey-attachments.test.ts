import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { siteSurveys, users } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import { FILE_MAX_BYTES as SURVEY_FILE_MAX_BYTES, sniffFile as sniffSurveyFile } from "@/lib/attachments";
import { SURVEY_FILES_PER_SURVEY, addSurveyFile, deleteSurveyFile, listSurveyFiles, readSurveyFile } from "@/app/(app)/site-surveys/_lib/files";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser | null = null;
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session }));
const { GET } = await import("@/app/(app)/site-surveys/[id]/files/[fileId]/route");

const PDF = new Uint8Array([...Buffer.from("%PDF-1.7\n"), 0, 1, 2, 255, 0x5c, 0x78]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0]);
const EXE = new Uint8Array([...Buffer.from("MZ"), 0x90, 0, 3, 0]);
let surveyId: number;
let admin: { id: number; role: "admin" };
let sales: { id: number; role: "sales" };

beforeAll(async () => {
  t = await freshSeededDb();
  const us = await t.db.select({ id: users.id, role: users.role }).from(users);
  admin = { id: us.find((u) => u.role === "admin")!.id, role: "admin" };
  sales = { id: us.find((u) => u.role === "sales")!.id, role: "sales" };
  const [s] = await t.db.insert(siteSurveys).values({ number: "SS/TEST/1", projectName: "Attachment test" }).returning({ id: siteSurveys.id });
  surveyId = s.id;
});
afterAll(async () => { await t?.close(); });

const get = (sid: number, fid: number) => GET(new Request("http://x"), { params: Promise.resolve({ id: String(sid), fileId: String(fid) }) });

describe("survey-attachments", () => {
  it("AC1: a PDF and a photo are stored byte for byte and listed with name and size", async () => {
    const pdfId = await addSurveyFile(t.db, sales.id, surveyId, "Ground floor plan.pdf", PDF);
    await addSurveyFile(t.db, sales.id, surveyId, "site.jpg", JPEG);
    const list = await listSurveyFiles(t.db, surveyId);
    expect(list.map((f) => [f.name, f.mime, f.size])).toEqual([
      ["Ground floor plan.pdf", "application/pdf", PDF.length],
      ["site.jpg", "image/jpeg", JPEG.length],
    ]);
    const f = await readSurveyFile(t.db, surveyId, pdfId);
    expect(new Uint8Array(f!.data)).toEqual(PDF);
  });

  it("AC3: an .exe renamed to .pdf is rejected by its bytes", async () => {
    expect(sniffSurveyFile(EXE)).toBeNull();
    await expect(addSurveyFile(t.db, sales.id, surveyId, "drawing.pdf", EXE)).rejects.toThrow(/Only PDF, JPEG, PNG, WebP, DWG or DXF/);
  });

  it("sniffs PNG and WebP, and rejects empty and over-4 MB files", async () => {
    expect(sniffSurveyFile(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffSurveyFile(new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]))).toBe("image/webp");
    expect(sniffSurveyFile(new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WAVE")]))).toBeNull();
    await expect(addSurveyFile(t.db, sales.id, surveyId, "x.pdf", new Uint8Array())).rejects.toThrow(/empty/);
    const big = new Uint8Array(SURVEY_FILE_MAX_BYTES + 1); big.set(PDF);
    await expect(addSurveyFile(t.db, sales.id, surveyId, "big.pdf", big)).rejects.toThrow(/Over 4 MB/);
  });

  it("strips path and quote characters from the name; rejects an unknown survey", async () => {
    const id = await addSurveyFile(t.db, sales.id, surveyId, '..\\..\\"evil"/x.pdf', PDF);
    expect((await readSurveyFile(t.db, surveyId, id))!.name).toBe(".._..__evil__x.pdf");
    await expect(addSurveyFile(t.db, sales.id, 999999, "a.pdf", PDF)).rejects.toThrow(/not found/);
  });

  it("caps a survey at the file limit", async () => {
    const [s] = await t.db.insert(siteSurveys).values({ number: "SS/TEST/CAP", projectName: "Cap" }).returning({ id: siteSurveys.id });
    for (let i = 0; i < SURVEY_FILES_PER_SURVEY; i++) await addSurveyFile(t.db, sales.id, s.id, `p${i}.pdf`, PDF);
    await expect(addSurveyFile(t.db, sales.id, s.id, "one-more.pdf", PDF)).rejects.toThrow(/can hold 15 files/);
  });

  it("AC4: download needs a session and survey access, and the file must belong to the survey", async () => {
    const [f] = await listSurveyFiles(t.db, surveyId);
    session = null;
    expect((await get(surveyId, f.id)).status).toBe(401);
    session = { id: 1, name: "S", email: "s@x", role: "store" };
    expect((await get(surveyId, f.id)).status).toBe(404);
    session = { id: sales.id, name: "S", email: "s@x", role: "sales" };
    expect((await get(surveyId + 1000, f.id)).status).toBe(404);
    expect((await get(surveyId, 999999)).status).toBe(404);
    const ok = await get(surveyId, f.id);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/pdf");
    expect(ok.headers.get("content-disposition")).toMatch(/^attachment; filename="Ground floor plan.pdf"/);
    expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(PDF);
    const [, img] = await listSurveyFiles(t.db, surveyId);
    expect((await get(surveyId, img.id)).headers.get("content-disposition")).toMatch(/^inline/);
  });

  it("AC5: the list never carries the file bytes", async () => {
    const list = await listSurveyFiles(t.db, surveyId);
    expect(list.every((f) => !("data" in f))).toBe(true);
  });

  it("AC6 and delete rules: open survey anyone with write access, approved survey owner only; both audited", async () => {
    const id1 = await addSurveyFile(t.db, sales.id, surveyId, "a.jpg", JPEG);
    await deleteSurveyFile(t.db, sales, surveyId, id1);
    expect(await readSurveyFile(t.db, surveyId, id1)).toBeNull();
    expect(await scalar(t.client, "select count(*) from audit_log where entity_type = 'survey_file' and entity_id = $1 and action in ('create','delete')", [id1])).toBe(2);

    const id2 = await addSurveyFile(t.db, sales.id, surveyId, "b.jpg", JPEG);
    await t.db.update(siteSurveys).set({ status: "approved" }).where(eq(siteSurveys.id, surveyId));
    await expect(deleteSurveyFile(t.db, sales, surveyId, id2)).rejects.toThrow(/Only the owner/);
    await expect(deleteSurveyFile(t.db, admin, surveyId + 1000, id2)).rejects.toThrow(/not found/);
    await deleteSurveyFile(t.db, admin, surveyId, id2);
    expect(await readSurveyFile(t.db, surveyId, id2)).toBeNull();
  });
});
