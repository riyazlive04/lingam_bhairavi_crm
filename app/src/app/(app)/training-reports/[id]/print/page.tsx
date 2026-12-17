import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, salesOrders, trainingAttendees, trainingReports } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { parseCompany } from "@/lib/companies";
import { getFormatBranding } from "@/lib/document-settings";
import { getPrintCompany } from "@/lib/print-company";
import { getCompanySettings } from "@/lib/quotations";
import { parseTrainingSections } from "@/lib/training-report";
import { FormatLetterhead, PrintFormat, SignatureImages, dmy } from "@/components/print-format";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Fire fighting training report", async () => (await (await getDb()).select({ n: trainingReports.number }).from(trainingReports).where(eq(trainingReports.id, id)))[0]?.n);
}

/**
 * Fire Fighting Training Report on the company letterhead (as the quotation): date, the customer, numbered sections
 * from the report's own text, the sign-off block, then the list of attendees on its own pages with the header
 * repeated. Signature and stamp images print only when switched on in Settings, Documents.
 */
export default async function TrainingReportPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("amc", "training");
  const { id } = await params;
  const reportId = Number(id);
  if (!Number.isInteger(reportId) || reportId <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ r: trainingReports, c: customers, orderPo: salesOrders.customerPoNumber, orderPoDate: salesOrders.customerPoDate })
    .from(trainingReports).innerJoin(customers, eq(customers.id, trainingReports.customerId))
    .leftJoin(salesOrders, eq(salesOrders.id, trainingReports.orderId)).where(eq(trainingReports.id, reportId));
  if (!row) notFound();
  const { r, c } = row;
  const key = parseCompany(r.company);
  const [company, branding, profile, attendees] = await Promise.all([
    getPrintCompany(db, key),
    getFormatBranding(db, key),
    getCompanySettings(db, key),
    db.select().from(trainingAttendees).where(eq(trainingAttendees.reportId, reportId)).orderBy(asc(trainingAttendees.sortOrder), asc(trainingAttendees.id)),
  ]);
  const s = parseTrainingSections(r.sections);
  const po = r.customerPo || row.orderPo;

  // numbered sections, skipping any the report left empty
  const blocks: { title: string; body: ReactNode }[] = [];
  const list = (items: string[]) => <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
  if (s.objective) blocks.push({ title: "Objective", body: <p>{s.objective}</p> });
  if (s.topics.length) blocks.push({ title: "Topics Covered", body: list(s.topics) });
  if (s.practicalIntro || s.practical.length) blocks.push({ title: "Practical Demonstration", body: <>{s.practicalIntro && <p>{s.practicalIntro}</p>}{s.practical.length > 0 && list(s.practical)}</> });
  if (s.participation) blocks.push({ title: "Participation", body: <p>{s.participation}</p> });
  if (s.observations.length) blocks.push({ title: "Observations", body: list(s.observations) });
  if (s.conclusion) blocks.push({ title: "Conclusion", body: <p>{s.conclusion}</p> });

  const signRow = (k: string, v: ReactNode) => <tr><td className="k">{k}</td><td><div className="line">{v}</div></td></tr>;

  return (
    <PrintFormat variant="tr" toolbar={{ backHref: `/training-reports/${r.id}`, backLabel: `Back to ${r.number}` }}>
      <FormatLetterhead company={company} logo={branding.letterhead} partners={branding.partners} band={profile.tagline} />

      <h1 className="tr-title" data-help="tr-print-title">FIRE FIGHTING TRAINING REPORT</h1>
      <p className="tr-date">Date: {dmy(r.reportDate, ".")}</p>
      <div className="tr-to">
        <p>To,</p>
        <p className="b">{c.name}</p>
        {c.address && <p className="pre">{c.address}</p>}
        {c.city && !(c.address ?? "").toLowerCase().includes(c.city.toLowerCase()) && <p>{c.city}</p>}
        {po && <p style={{ marginTop: "2mm" }}>Ref: Your PO No. {po}{!r.customerPo && row.orderPoDate ? ` dated ${dmy(row.orderPoDate, ".")}` : ""}</p>}
      </div>

      {blocks.map((b, i) => (
        <section key={b.title}>
          <h2>{i + 1}. {b.title}</h2>
          {b.body}
        </section>
      ))}
      {s.recommendations.length > 0 && (
        <section>
          <h2>Recommendations</h2>
          {list(s.recommendations)}
        </section>
      )}

      <div className="sign pf-keep" data-help="tr-print-sign">
        <table>
          <colgroup><col style={{ width: "60%" }} /><col style={{ width: "40%" }} /></colgroup>
          <tbody>
            <tr>
              <td style={{ paddingRight: "8mm" }}>
                <table>
                  <tbody>
                    {signRow("Conducted By:", company.name)}
                    {signRow("Trainer's Name:", r.trainerName ?? "")}
                    {signRow("Signature:", "")}
                    {signRow("Client Representative:", r.clientRepresentative ?? "")}
                    {signRow("Signature:", "")}
                    {signRow("Date:", "")}
                  </tbody>
                </table>
                {attendees.length > 0 && <p className="b" style={{ marginTop: "4mm" }}>Encl: List of Attendees</p>}
              </td>
              <td style={{ textAlign: "center", verticalAlign: "bottom" }}>
                <div className="b">for {company.name.toUpperCase()}</div>
                <SignatureImages signatory={branding.signatory} height="18mm" />
                {branding.signatory.name && <div>{branding.signatory.name}</div>}
                <div className="b">Authorized Signatory</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {attendees.length > 0 && (
        <section className="att-page">
          <h2 style={{ textAlign: "center", fontSize: "12pt", marginTop: 0 }}>List of Attendees</h2>
          <p style={{ textAlign: "center" }}>{c.name}, Fire Fighting Training on {dmy(r.reportDate, ".")}</p>
          <table className="att" data-help="tr-print-attendees">
            <colgroup>
              <col style={{ width: "12mm" }} /><col style={{ width: "22mm" }} /><col /><col style={{ width: "34mm" }} /><col style={{ width: "26mm" }} /><col style={{ width: "32mm" }} />
            </colgroup>
            <thead><tr><th>S. no</th><th>Emp No</th><th>Name</th><th>Department</th><th>Plant</th><th>Phone / ID</th></tr></thead>
            <tbody>
              {attendees.map((a, i) => (
                <tr key={a.id}>
                  <td className="c">{i + 1}</td><td>{a.empNo}</td><td>{a.name}</td><td>{a.department}</td><td>{a.plant}</td><td>{a.phone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </PrintFormat>
  );
}
