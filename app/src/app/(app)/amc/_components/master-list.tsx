/**
 * "FIRE EXTINGUISHER MASTER LIST" (LBE format): one bordered A4 table per site, title row centred and bold, then
 * Ex. No. | Type | Capacity | Location | Last Refill Date | Next Refill Date | Remark. Dates dd.mm.yyyy. The header
 * repeats on every printed page; each site starts on a new page. Server-safe. Maintainer: Sirah Digital.
 */
import { SHEET_CSS, SheetCompany, type SheetCompanyInfo } from "./extinguisher-report";

export type MasterRow = { no: string; type: string; capacity: string; location: string; last: string; next: string; remark: string };

const COLS: { label: string; w: number }[] = [
  { label: "Ex. No.", w: 10 }, { label: "Type", w: 19 }, { label: "Capacity", w: 10 }, { label: "Location", w: 22 },
  { label: "Last Refill Date", w: 12 }, { label: "Next Refill Date", w: 12 }, { label: "Remark", w: 15 },
];

export function MasterList({ customerName, sites, company }: { customerName: string; sites: { site: string; rows: MasterRow[] }[]; company?: SheetCompanyInfo | null }) {
  return (
    <>
      <style>{SHEET_CSS}</style>
      <div className="lbe-doc">
        {sites.map((s) => (
          <section key={s.site} className="lbe-page" aria-label={`Master list ${s.site}`}>
            <SheetCompany company={company} />
            <table className="lbe-table">
              <colgroup>{COLS.map((c) => <col key={c.label} style={{ width: `${c.w}%` }} />)}</colgroup>
              <thead>
                <tr><th colSpan={7} className="lbe-title">FIRE EXTINGUISHER MASTER LIST</th></tr>
                <tr><th colSpan={7} className="lbe-sub">{customerName}{sites.length > 1 || s.site !== "Main" ? `, ${s.site}` : ""}</th></tr>
                <tr>{COLS.map((c) => <th key={c.label} scope="col">{c.label}</th>)}</tr>
              </thead>
              <tbody>
                {s.rows.map((r, i) => (
                  <tr key={i}>
                    <td className="c">{r.no}</td><td>{r.type}</td><td className="c">{r.capacity}</td><td>{r.location}</td>
                    <td className="c">{r.last}</td><td className="c">{r.next}</td><td>{r.remark}</td>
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
