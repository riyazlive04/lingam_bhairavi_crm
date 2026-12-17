/** One-page "Fire protection recommendation" for the client, after the owner's approval. Maintainer: Sirah Digital. */
import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { getActiveCompany } from "@/lib/active-company";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, leads, siteSurveys } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { getCompany } from "@/lib/billing";
import { getDocPrintBranding } from "@/lib/document-settings";
import { istDate } from "@/lib/quotations";
import { checkText, figureText, groupLabel, parseRecommendation, parseSurveyStatus, subdivisionLabel } from "@/lib/nbc";
import { DocNotes, DocSignature, DocTable, DocumentSheet } from "@/components/patterns";
import { effectiveStatus } from "../../_components/rec-view";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Fire protection recommendation", async () => (await (await getDb()).select({ n: siteSurveys.number }).from(siteSurveys).where(eq(siteSurveys.id, id)))[0]?.n);
}

export default async function SurveyPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("surveys", "surveys");
  const { id } = await params;
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid <= 0) notFound();
  const db = await getDb();
  // v7: surveys are shared, so the letterhead is the company this session works in
  const co = await getActiveCompany(user);
  const branding = await getDocPrintBranding(db, co); // v5: owner's logo, signatory, signature and stamp
  const [s] = await db.select().from(siteSurveys).where(eq(siteSurveys.id, sid));
  if (!s) notFound();
  const status = parseSurveyStatus(s.status);
  const rec = parseRecommendation(s.result);
  if ((status !== "approved" && status !== "quoted") || !rec?.final) {
    redirect(`/site-surveys/${sid}?err=${encodeURIComponent("The owner must approve the recommendation before it is printed for the client")}`);
  }
  const [[c], [lead], company] = await Promise.all([
    s.customerId ? db.select().from(customers).where(eq(customers.id, s.customerId)) : Promise.resolve([]),
    s.leadId ? db.select({ name: leads.name, company: leads.company, city: leads.city }).from(leads).where(eq(leads.id, s.leadId)) : Promise.resolve([]),
    getCompany(db, co),
  ]);
  const final = rec.final;
  const facts: [ReactNode, ReactNode][] = [
    ["Occupancy", `${groupLabel(s.groupCode)}, ${subdivisionLabel(s.subdivision)}`],
    ["Building height", s.heightM != null ? `${s.heightM} m` : "Not given"],
    ["Floors", `${s.floorsAbove ?? "-"} above ground${s.basements ? `, ${s.basements} basement${s.basements === 1 ? "" : "s"}` : ""}`],
  ];
  if (s.builtUpAreaSqm != null) facts.push(["Built-up area", `${s.builtUpAreaSqm.toLocaleString("en-IN")} m²`]);
  if (s.rooms != null) facts.push(["Rooms", s.rooms]);
  const figures = rec.figures.filter((f) => f.status !== "not_required");
  const layer = rec.state;
  const stateFigures = layer?.rec.figures.filter((f) => f.status === "value" || f.status === "see_note") ?? [];

  return (
    <DocumentSheet
      company={{ ...company, logo: branding.logo }}
      title="Fire protection recommendation"
      numberLabel="Survey no."
      number={s.number}
      date={fmtDate(s.approvedAt ? istDate(s.approvedAt) : istDate(s.createdAt))}
      meta={[["Project", s.projectName], ...(s.siteAddress ? [["Site", s.siteAddress] as [ReactNode, ReactNode]] : [])]}
      party={c
        ? { label: "Prepared for", name: c.name, address: c.address, city: c.city, state: c.state, gstin: c.gstin }
        : { label: "Prepared for", name: lead ? lead.company || lead.name : "-", city: lead?.city ?? null }}
      facts={facts}
      toolbar={{ backHref: `/site-surveys/${s.id}`, backLabel: `Back to ${s.number}` }}
    >
      <DocTable>
        <thead>
          <tr><th>#</th><th>Fire protection system</th><th>Requirement</th><th>Reference</th></tr>
        </thead>
        <tbody>
          {rec.systems.map((x, i) => {
            const st = effectiveStatus(x, final.systems);
            return (
              <tr key={x.key}>
                <td>{i + 1}</td>
                <td className="whitespace-normal">{x.label}</td>
                <td><strong>{st === "not_required" ? "Not required" : "Required"}</strong></td>
                <td className="whitespace-normal">
                  {final.changed.includes(x.key) ? "As decided at review" : st === "required_note" ? checkText(x.notes, "NBC", x.cond) : rec.rule ? "Table 7" : "As decided at review"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </DocTable>

      {figures.length > 0 && (
        <DocTable>
          <thead><tr><th>Water storage and pumps</th><th className="num">As per NBC 2016</th></tr></thead>
          <tbody>
            {figures.map((f) => (
              <tr key={f.key}><td className="whitespace-normal">{f.label}</td><td className="num">{figureText(f)}</td></tr>
            ))}
          </tbody>
        </DocTable>
      )}

      {stateFigures.length > 0 && (
        <DocTable>
          <thead><tr><th>Water storage and pumps</th><th className="num">As per {layer!.label}</th></tr></thead>
          <tbody>
            {stateFigures.map((f) => (
              <tr key={f.key}><td className="whitespace-normal">{f.label}</td><td className="num">{figureText(f, layer!.label)}</td></tr>
            ))}
          </tbody>
        </DocTable>
      )}

      <DocNotes title="Basis">
        <p>Based on NBC 2016 Part 4 Table 7{layer ? `, the ${layer.label} (${layer.name})` : ""} and the information provided at the site survey. Final design subject to the fire department&apos;s approval.</p>
        {rec.rule?.sourceRef && <p>Reference: {rec.rule.sourceRef} ({rec.rule.occupancy}, {rec.rule.condition.toLowerCase()}).</p>}
        {layer?.rec.rule?.sourceRef && <p>Reference: {layer.rec.rule.sourceRef} ({layer.rec.rule.occupancy}, {layer.rec.rule.condition.toLowerCase()}).</p>}
      </DocNotes>

      <DocSignature company={company.name} signatory={branding.signatory} />
    </DocumentSheet>
  );
}
