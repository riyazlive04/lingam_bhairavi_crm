/**
 * "Fire Extinguishers Monthly Report" in the customer's own format: one A4 portrait sheet per site, bordered table,
 * customer name and report title on top, LOCATION on the left with Service On and Service Due on at the right, then
 * Sl. No. | FE Cylinder Sl. No | Department Location | FE Type | F/E Capacity | Refilling Date | Next Refilling Due Date |
 * Next HP Test Due Date | Remarks. The whole header repeats on every printed page of a long site; each site starts on
 * a new page. The company logo line prints by default; "Customer format" leaves it out. Server-safe.
 * Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/patterns/print-button";

export type ReportRow = { no: string; location: string; type: string; capacity: string; refill: string; due: string; hpt: string; remark: string };
export type ReportSite = { site: string; rows: ReportRow[] };

/** Column widths in percent of the 186 mm printable width (A4 less 12 mm margins). They add up to 100. */
const COLS: { label: string; w: number }[] = [
  { label: "Sl. No.", w: 6 },
  { label: "FE Cylinder Sl. No", w: 12 },
  { label: "Department Location", w: 18.5 },
  { label: "FE Type", w: 8.5 },
  { label: "F/E Capacity", w: 9 },
  { label: "Refilling Date", w: 10.5 },
  { label: "Next Refilling Due Date", w: 10.5 },
  { label: "Next HP Test Due Date", w: 10.5 },
  { label: "Remarks", w: 14.5 },
];

const CSS = `
.fe-doc { max-width: 210mm; margin-inline: auto; color: var(--ink); }
.fe-page { background: var(--surface); border: 1px solid var(--line); border-radius: 1rem; box-shadow: var(--shadow-md); padding: 1rem; margin-bottom: 1.5rem; overflow-x: auto; }
@media (min-width: 640px) { .fe-page { padding: 12mm; } }
.fe-company { display: flex; align-items: center; gap: 3mm; margin-bottom: 3mm; font-size: 9pt; }
.fe-company img { height: 11mm; width: auto; max-width: 45mm; object-fit: contain; }
.fe-company strong { font-size: 11pt; }
.fe-table { width: 100%; min-width: 170mm; border-collapse: collapse; table-layout: fixed; font-family: Arial, Helvetica, sans-serif; font-size: 9pt; line-height: 1.25; color: var(--ink); }
.fe-table th, .fe-table td { border: 1px solid var(--ink); padding: 1.2mm 1.2mm; vertical-align: middle; overflow-wrap: anywhere; }
.fe-table .fe-title { text-align: center; font-weight: 700; font-size: 11pt; padding: 1.8mm; letter-spacing: 0.02em; }
.fe-table .fe-loc { font-weight: 700; font-size: 10pt; text-align: left; }
.fe-table .fe-service { text-align: right; font-weight: 700; font-size: 9pt; line-height: 1.5; white-space: nowrap; }
.fe-table .fe-fill { display: inline-block; width: 24mm; border-bottom: 1px solid currentColor; vertical-align: bottom; }
.fe-table thead .fe-cols th { font-weight: 700; text-align: center; font-size: 8.5pt; overflow-wrap: normal; hyphens: none; padding-inline: 0.8mm; }
.fe-table tbody td { text-align: center; height: 6.5mm; }
.fe-table tbody td.fe-left { text-align: left; }
.fe-table tbody td.fe-remark { text-align: left; font-size: 8.5pt; }
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { background: #fff !important; }
  #main { padding: 12mm !important; max-width: none !important; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  .fe-doc { max-width: none; color: #000; }
  .fe-page { border: 0; border-radius: 0; box-shadow: none; padding: 0 0.5mm; margin: 0; overflow: visible; background: #fff; }
  .fe-page + .fe-page { break-before: page; }
  .fe-table { min-width: 0; color: #000; }
  .fe-table th, .fe-table td { border-color: #000; }
  .fe-table thead { display: table-header-group; }
  .fe-table tr { break-inside: avoid; }
}
`;

/** Screen-only bar above a customer-format sheet: back link, extra buttons and the print button. */
export function SheetToolbar({ backHref, backLabel, actions, notice, printHelp = "amc-ext-print" }: {
  backHref: string; backLabel: string; actions?: ReactNode; notice?: ReactNode; printHelp?: string;
}) {
  return (
    <div className="no-print mx-auto mb-4 max-w-[210mm] space-y-3">
      {notice}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={backHref} className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-ink-soft hover:text-brand-700 dark:hover:text-brand-300">
          <ArrowLeft className="icon-sm" aria-hidden /> {backLabel}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <span data-help={printHelp} className="inline-flex"><PrintButton /></span>
        </div>
      </div>
    </div>
  );
}

/** Shared A4 sheet styles for the LBE formats (master list, hydrant check sheet). */
export const SHEET_CSS = `
.lbe-doc { max-width: 210mm; margin-inline: auto; color: var(--ink); }
.lbe-page { background: var(--surface); border: 1px solid var(--line); border-radius: 1rem; box-shadow: var(--shadow-md); padding: 1rem; margin-bottom: 1.5rem; overflow-x: auto; }
@media (min-width: 640px) { .lbe-page { padding: 12mm; } }
.lbe-table { width: 100%; min-width: 170mm; border-collapse: collapse; table-layout: fixed; font-family: Arial, Helvetica, sans-serif; font-size: 10pt; line-height: 1.3; color: var(--ink); }
.lbe-table th, .lbe-table td { border: 1px solid var(--ink); padding: 1.4mm 1.6mm; vertical-align: middle; overflow-wrap: anywhere; }
.lbe-table th { font-weight: 700; text-align: center; overflow-wrap: normal; }
.lbe-table .lbe-title { font-size: 12pt; padding: 2.2mm; letter-spacing: 0.02em; }
.lbe-table .lbe-sub { text-align: left; font-size: 10pt; }
.lbe-table td { height: 7mm; }
.lbe-table td.c { text-align: center; }
.lbe-company { display: flex; align-items: center; gap: 3mm; margin-bottom: 3mm; font-size: 9pt; }
.lbe-company img { height: 11mm; width: auto; max-width: 45mm; object-fit: contain; }
.lbe-company strong { font-size: 11pt; }
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { background: #fff !important; }
  #main { padding: 12mm !important; max-width: none !important; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  .lbe-doc { max-width: none; color: #000; }
  .lbe-page { border: 0; border-radius: 0; box-shadow: none; padding: 0 0.5mm; margin: 0; overflow: visible; background: #fff; }
  .lbe-page + .lbe-page { break-before: page; }
  .lbe-table { min-width: 0; color: #000; }
  .lbe-table th, .lbe-table td { border-color: #000; }
  .lbe-table thead { display: table-header-group; }
  .lbe-table tr { break-inside: avoid; }
}
`;

export type SheetCompanyInfo = { name: string; logo?: string | null; phone?: string | null };

/** Small logo and company line at the top of an LBE sheet (master list, hydrant check sheet). */
export function SheetCompany({ company }: { company?: SheetCompanyInfo | null }) {
  if (!company) return null;
  return (
    <div className="lbe-company">
      {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings or a bundled brand file */}
      {company.logo && <img src={company.logo} alt="" />}
      <div><strong>{company.name}</strong>{company.phone && <div>Phone {company.phone}</div>}</div>
    </div>
  );
}

export function ExtinguisherReport({ customerName, sites, serviceOn, serviceDue, blank, backHref, backLabel, actions, company, notice }: {
  customerName: string;
  sites: ReportSite[];
  /** dd.mm.yyyy */
  serviceOn: string;
  serviceDue: string;
  /** hand-tick sheet: dates and remarks left empty for the team to fill in */
  blank?: boolean;
  backHref: string;
  backLabel: string;
  actions?: ReactNode;
  /** optional company line on each sheet (off by default: the customer's format has none) */
  company?: { name: string; logo?: string | null; phone?: string | null } | null;
  notice?: ReactNode;
}) {
  return (
    <>
      <style>{CSS}</style>
      <SheetToolbar backHref={backHref} backLabel={backLabel} actions={actions} notice={notice} />
      <div className="fe-doc">
        {sites.map((s) => (
          <section key={s.site} className="fe-page" aria-label={`Location ${s.site}`}>
            {company && (
              <div className="fe-company">
                {/* eslint-disable-next-line @next/next/no-img-element -- small validated data URL from settings */}
                {company.logo && <img src={company.logo} alt="" />}
                <div><strong>{company.name}</strong>{company.phone && <div>Phone {company.phone}</div>}</div>
              </div>
            )}
            <table className="fe-table">
              <colgroup>{COLS.map((c) => <col key={c.label} style={{ width: `${c.w}%` }} />)}</colgroup>
              <thead>
                <tr><th colSpan={9} className="fe-title">{customerName.toUpperCase()}</th></tr>
                <tr><th colSpan={9} className="fe-title">FIRE EXTINGUISHERS MONTHLY REPORT</th></tr>
                <tr>
                  <th colSpan={5} className="fe-loc">LOCATION - {s.site.toUpperCase()}</th>
                  <th colSpan={4} className="fe-service">
                    <div>Service On: {blank ? <span className="fe-fill" /> : serviceOn}</div>
                    <div>Service Due on: {serviceDue}</div>
                  </th>
                </tr>
                <tr className="fe-cols">{COLS.map((c) => <th key={c.label} scope="col">{c.label}</th>)}</tr>
              </thead>
              <tbody>
                {s.rows.map((r, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{r.no}</td>
                    <td className="fe-left">{r.location}</td>
                    <td>{r.type}</td>
                    <td>{r.capacity}</td>
                    <td>{r.refill}</td>
                    <td>{r.due}</td>
                    <td>{r.hpt}</td>
                    <td className="fe-remark">{blank ? "" : r.remark}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </>
  );
}
