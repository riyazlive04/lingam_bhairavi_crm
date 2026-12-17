/**
 * Survey layout drawing sheet: renders from the real page components on the demo data with the default legend,
 * the owner's legend and notes from settings, the customer and survey details, the rotation and paper from the page
 * address, and a clear message for a PDF. Set PRINT_OUT=<folder> (and LAYOUT_IMG=<image file>) to also write the
 * A3 and A4 sheets as HTML for a Chrome headless print check.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { asc, eq } from "drizzle-orm";
import { customers, settings, siteSurveys, surveyFiles, users } from "@/db/schema";
import { DEFAULT_LAYOUT_NOTES, LEGEND_SYMBOLS, drawingNumber } from "@/lib/layout-sheet";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "crm.example.in", "x-forwarded-proto": "https" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  usePathname: () => "/", useRouter: () => ({ push: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams(),
}));

type Page = (props: Record<string, unknown>) => Promise<ReactElement>;

async function resolveTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveTree));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === "function") {
    let out: unknown;
    try { out = (el.type as (p: unknown) => unknown)(el.props); } catch { return el; }
    if (out instanceof Promise) return resolveTree(await out as ReactNode);
    if (isValidElement(out) || Array.isArray(out) || out == null || typeof out !== "object") return resolveTree(out as ReactNode);
  }
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(el.props)) props[k] = isValidElement(v) || Array.isArray(v) ? await resolveTree(v as ReactNode) : v;
  return createElement(el.type, { ...props, key: el.key });
}

let Layout: Page;
const ids = { survey: 0, image: 0, image2: 0, pdf: 0 };
let surveyNumber = "";
let customerName = "";
let engineer = "";

async function render(name: string, params: Record<string, string>, search: Record<string, string> = {}): Promise<string> {
  const html = renderToStaticMarkup(await resolveTree(createElement(Layout, { params: Promise.resolve(params), searchParams: Promise.resolve(search) })) as ReactElement);
  const out = process.env.PRINT_OUT;
  if (out) {
    const css = fs.readFileSync(path.resolve("src/app/globals.css"), "utf8");
    const ls = css.slice(css.indexOf("/* ------------------------------------------------------------------ layout drawing sheet"), css.indexOf("/* Printing from dark mode"));
    const img = process.env.LAYOUT_IMG ? pathToFileURL(process.env.LAYOUT_IMG).href : "";
    const logo = pathToFileURL(path.resolve("public/brand/lbe-logo.png")).href;
    const body = html
      .replace(/src="\/site-surveys\/\d+\/files\/\d+"/g, `src="${img}"`)
      .replace(/src="\/brand\/lbe-logo.png"/g, `src="${logo}"`);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `${name}.html`), `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title><style>
body { margin: 0; } .no-print { display: none !important; }
${ls}</style></head><body><main id="main">${body}</main></body></html>`);
  }
  return html;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" } as SessionUser;
  const [s] = await t.db.select().from(siteSurveys).orderBy(asc(siteSurveys.id)).limit(1);
  const [c] = await t.db.select().from(customers).orderBy(asc(customers.id)).limit(1);
  const [eng] = await t.db.select({ id: users.id, name: users.name }).from(users).where(eq(users.role, "engineer")).limit(1);
  await t.db.update(siteSurveys).set({ customerId: c.id, createdBy: eng.id, projectName: "Plant 2 expansion", siteAddress: "SIPCOT, Hosur" }).where(eq(siteSurveys.id, s.id));
  ids.survey = s.id; surveyNumber = s.number; customerName = c.name; engineer = eng.name;
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const add = async (name: string, mime: string) =>
    (await t.db.insert(surveyFiles).values({ surveyId: s.id, name, mime, size: 8, data: png, uploadedBy: admin.id }).returning({ id: surveyFiles.id }))[0].id;
  ids.pdf = await add("Layout.pdf", "application/pdf");
  ids.image = await add("Ground floor layout.jpg", "image/jpeg");
  ids.image2 = await add("First floor layout.png", "image/png");
  Layout = (await import("@/app/(app)/site-surveys/[id]/files/[fileId]/layout/page")).default as Page;
}, 180_000);
afterAll(async () => { await t?.close(); });

const p = (fileId: number) => ({ id: String(ids.survey), fileId: String(fileId) });

describe("layout drawing sheet", () => {
  it("renders the image, the default legend and notes, the customer, project and title block, and the logo", async () => {
    const html = await render("layout-a3", p(ids.image));
    expect(html).toContain(`src="/site-surveys/${ids.survey}/files/${ids.image}"`);
    expect(html).toMatch(/<img[^>]+src="(data:image\/|\/brand\/)/);
    for (const s of LEGEND_SYMBOLS) {
      expect(html, s.key).toContain(`data-symbol="${s.key}"`);
      expect(html, s.key).toContain(s.label);
    }
    for (const n of DEFAULT_LAYOUT_NOTES) expect(html).toContain(n);
    for (const must of ["Butterfly valve", "hydrant valve", "Hose reel drum", "Booster pump", "Pressure switch"]) expect(html).toContain(must);
    expect(html).toContain(customerName.replace(/&/g, "&amp;"));
    expect(html).toContain("Plant 2 expansion");
    expect(html).toContain("SIPCOT, Hosur");
    expect(html).toContain("Fire Protection Layout");
    // the first layout image on the survey is sheet 1 (the PDF does not count)
    expect(html).toContain(drawingNumber(surveyNumber, 1));
    expect(html).toContain(">NTS<");
    expect(html).toContain(">R0<");
    expect(html).toContain(engineer);
    expect(html).toContain('data-paper="a3"');
    expect(html).toContain("size: A3 landscape; margin: 0");
    const second = await render("layout-sheet2", p(ids.image2));
    expect(second).toContain(drawingNumber(surveyNumber, 2));
  });

  it("takes the rotation, paper, title block and notes for this print from the page address", async () => {
    const html = await render("layout-a4", p(ids.image), {
      paper: "a4", rot: "90", title: "Hydrant layout", dwg: "LBE/DWG/7", scale: "1:200", rev: "R2", date: "2026-12-01", checked: "S. Kumar", notes: "Pipe underground\n\nRing main 150 NB",
    });
    expect(html).toContain('data-paper="a4"');
    expect(html).toContain('data-rotate="90"');
    expect(html).toContain("rotate(90deg)");
    expect(html).toContain("size: A4 landscape; margin: 0");
    for (const s of ["Hydrant layout", "LBE/DWG/7", "1:200", ">R2<", "01 Dec 2026", "S. Kumar", "<li>Pipe underground</li>", "<li>Ring main 150 NB</li>"]) expect(html).toContain(s);
    expect(await render("layout-badrot", p(ids.image), { rot: "45" })).toContain('data-rotate="0"');
  });

  it("uses the owner's legend and notes from settings", async () => {
    const legend = [
      { key: "butterfly_valve", label: "BF valve", visible: true },
      { key: "hydrant_line", label: "Hydrant line", visible: false },
    ];
    await t.db.insert(settings).values({ key: "layoutSheet", value: { legend, notes: ["Hydrant pipes in MS C class."] } })
      .onConflictDoUpdate({ target: settings.key, set: { value: { legend, notes: ["Hydrant pipes in MS C class."] } } });
    const html = await render("layout-settings", p(ids.image));
    expect(html).toContain("BF valve");
    expect(html).not.toContain('data-symbol="hydrant_line"');
    expect(html).toContain("Hydrant pipes in MS C class.");
    expect(html).not.toContain(DEFAULT_LAYOUT_NOTES[0]);
    // the owner's order first, then the rest of the built-in symbols
    expect(html.indexOf('data-symbol="butterfly_valve"')).toBeLessThan(html.indexOf('data-symbol="hydrant_single"'));
    await t.db.delete(settings).where(eq(settings.key, "layoutSheet"));
  });

  it("Settings > Documents saves the legend and notes per company, and Reset brings back the standard ones", async () => {
    const { saveLayoutSheetSettings } = await import("@/app/(app)/settings/document-actions");
    const f = new FormData();
    f.set("company", "chakraa"); f.set("count", "2");
    f.set("key_0", "hydrant_single"); f.set("pos_0", "2"); f.set("label_0", "Hydrant"); f.set("show_0", "on");
    f.set("key_1", "smoke_detector"); f.set("pos_1", "1"); f.set("label_1", "Smoke"); f.set("show_1", "on");
    f.set("notes", "Chakraa note");
    await expect(saveLayoutSheetSettings(f)).rejects.toThrow(/REDIRECT \/settings\/documents\?company=chakraa&ok=[^#]+#layout-sheet$/);
    const [row] = await t.db.select().from(settings).where(eq(settings.key, "chakraa:layoutSheet"));
    const v = row.value as { legend: { key: string; label: string }[]; notes: string[] };
    expect(v.legend.slice(0, 2).map((r) => r.label)).toEqual(["Smoke", "Hydrant"]);
    expect(v.notes).toEqual(["Chakraa note"]);
    expect((await t.db.select().from(settings).where(eq(settings.key, "layoutSheet")))).toHaveLength(0);
    const r = new FormData();
    r.set("company", "chakraa"); r.set("reset", "1");
    await expect(saveLayoutSheetSettings(r)).rejects.toThrow(/REDIRECT/);
    const [after] = await t.db.select().from(settings).where(eq(settings.key, "chakraa:layoutSheet"));
    expect((after.value as { notes: string[] }).notes).toEqual(DEFAULT_LAYOUT_NOTES);
  });

  it("a PDF gets a clear message instead of a sheet; a file of another survey is not found", async () => {
    const html = await render("layout-pdf", p(ids.pdf));
    expect(html).toContain("This file cannot go on a layout sheet");
    expect(html).toContain("PNG or JPEG");
    expect(html).not.toContain("ls-sheet");
    await expect(render("layout-missing", { id: String(ids.survey), fileId: "999999" })).rejects.toThrow("NOT_FOUND");
  });
});
