/**
 * Layout drawing sheet for a site survey drawing or photo: the engineer's marked-up building layout printed on an
 * A3 (or A4) landscape drawing sheet with the legend, notes and title block. Same access as the survey itself.
 * Maintainer: Sirah Digital.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, type DB } from "@/db";
import { customers, leads, siteSurveys, surveyFiles, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { getActiveCompany } from "@/lib/active-company";
import { getDocPrintBranding } from "@/lib/document-settings";
import { getPrintCompany, phones } from "@/lib/print-company";
import { parseSurveyStatus } from "@/lib/nbc";
import { canPrintLayout, drawingNumber, getLayoutSheetSettings, parseLayoutPrint, LAYOUT_MIMES } from "@/lib/layout-sheet";
import { LinkButton } from "@/components/ui";
import { Callout } from "@/components/patterns";
import { LayoutPrintEditor } from "../../../../_components/layout-print-editor";
import { emails } from "@/lib/print-company";

type Params = { id: string; fileId: string };
type Search = Record<string, string | string[] | undefined>;

const ids = (p: Params) => {
  const sid = Number(p.id), fid = Number(p.fileId);
  return Number.isInteger(sid) && sid > 0 && Number.isInteger(fid) && fid > 0 ? { sid, fid } : null;
};

/** The file (no bytes) and its sheet number: its place among the survey's layout images, from 1. */
async function loadFile(db: DB, sid: number, fid: number) {
  const files = await db.select({ id: surveyFiles.id, name: surveyFiles.name, mime: surveyFiles.mime })
    .from(surveyFiles).where(and(eq(surveyFiles.surveyId, sid), inArray(surveyFiles.mime, LAYOUT_MIMES))).orderBy(asc(surveyFiles.id));
  const i = files.findIndex((f) => f.id === fid);
  if (i >= 0) return { ...files[i], sheet: i + 1 };
  const [other] = await db.select({ id: surveyFiles.id, name: surveyFiles.name, mime: surveyFiles.mime })
    .from(surveyFiles).where(and(eq(surveyFiles.surveyId, sid), eq(surveyFiles.id, fid)));
  return other ? { ...other, sheet: 0 } : null;
}

/** Tab and PDF name: the drawing number. */
export async function generateMetadata({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Search> }): Promise<Metadata> {
  const fallback = { title: "Layout drawing" };
  try {
    const p = ids(await params);
    const sp = await searchParams;
    const typed = typeof sp.dwg === "string" ? sp.dwg.trim() : "";
    if (typed) return { title: { absolute: typed } };
    if (!p) return fallback;
    const db = await getDb();
    const [[s], f] = await Promise.all([db.select({ n: siteSurveys.number }).from(siteSurveys).where(eq(siteSurveys.id, p.sid)), loadFile(db, p.sid, p.fid)]);
    return s && f?.sheet ? { title: { absolute: drawingNumber(s.n, f.sheet) } } : fallback;
  } catch {
    return fallback;
  }
}

export default async function SurveyLayoutPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Search> }) {
  const user = await requireUser("surveys", "surveys");
  const p = ids(await params);
  if (!p) notFound();
  const { sid, fid } = p;
  const sp = await searchParams;
  const db = await getDb();
  const [s] = await db.select().from(siteSurveys).where(eq(siteSurveys.id, sid));
  if (!s) notFound();
  const f = await loadFile(db, sid, fid);
  if (!f) notFound();
  const back = { href: `/site-surveys/${sid}`, label: `Back to ${s.number}` };

  if (!canPrintLayout(f.mime) || !f.sheet) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Callout tone="warning" title="This file cannot go on a layout sheet"
          action={<LinkButton href={back.href} variant="secondary">{back.label}</LinkButton>}>
          {f.name} is {f.mime === "application/pdf" ? "a PDF" : "not an image"}. A layout sheet prints the drawing as a picture.
          Add the layout to the survey as a photo or as a PNG or JPEG export of the drawing, then click Print layout on it.
        </Callout>
      </div>
    );
  }

  // surveys are shared between the companies: the sheet carries the company this session works in
  const co = await getActiveCompany(user);
  const people = [s.createdBy, s.approvedBy].filter((x): x is number => x != null);
  const [[c], [lead], company, branding, cfg, names] = await Promise.all([
    s.customerId ? db.select().from(customers).where(eq(customers.id, s.customerId)) : Promise.resolve([]),
    s.leadId ? db.select({ name: leads.name, company: leads.company, city: leads.city }).from(leads).where(eq(leads.id, s.leadId)) : Promise.resolve([]),
    getPrintCompany(db, co),
    getDocPrintBranding(db, co),
    getLayoutSheetSettings(db, co),
    people.length ? db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, people)) : Promise.resolve([]),
  ]);
  const nameOf = (id: number | null) => names.find((u) => u.id === id)?.name ?? "";
  const approved = parseSurveyStatus(s.status);
  const initial = parseLayoutPrint(sp, {
    dwg: drawingNumber(s.number, f.sheet),
    date: todayIST(),
    drawn: nameOf(s.createdBy),
    checked: "",
    approved: approved === "approved" || approved === "quoted" ? nameOf(s.approvedBy) : "",
  });
  const client = c
    ? { name: c.name, address: [c.address, c.city, c.state].filter(Boolean).join(", "), gstin: c.gstin ?? "" }
    : { name: lead ? lead.company || lead.name : "-", address: lead?.city ?? "", gstin: "" };

  return (
    <LayoutPrintEditor
      initial={initial}
      standardNotes={cfg.notes}
      legend={cfg.legend}
      backHref={back.href}
      backLabel={back.label}
      company={{ name: company.name, address: company.address, phone: phones(company), email: emails(company), logo: branding.logo }}
      client={client}
      project={{ name: s.projectName, site: s.siteAddress ?? "", surveyNumber: s.number }}
      image={{ src: `/site-surveys/${sid}/files/${fid}`, name: f.name }}
    />
  );
}
