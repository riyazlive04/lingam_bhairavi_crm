/**
 * "Check Sheet For Hydrant" (LBE format): a monthly sheet with weekly ticks. Title underlined, Date line, then
 * S. No | Check Points | Activity Done (1st, 2nd, 3rd, 4th week) | Remarks, and a footer with three signature boxes:
 * Checked By | Verified By (Security Officer) | Team Leader (Fire Fighting). Blank for the site to fill in by hand.
 * Server-safe. Maintainer: Sirah Digital.
 */
import { SHEET_CSS, SheetCompany, type SheetCompanyInfo } from "./extinguisher-report";

export const HYDRANT_CHECK_POINTS = [
  "Check the water level of the UG tank, it should be full",
  "Check the proper running of the pump",
  "Check the opening of the valve",
  "Check the entire hydrant valve cap, it should not be jammed",
  "Check the pipeline for any leakage in the running condition",
  "Check all the hose reel drums for easy rotation",
  "Check flow at every point covering all points in one month",
  "Check the running of the sprinkler system (if any)",
  "Perform a mock drill",
] as const;

const CSS = `
.hy-title { text-align: center; font-family: Arial, Helvetica, sans-serif; font-size: 15pt; font-weight: 700; text-decoration: underline; margin: 0 0 5mm; }
.hy-meta { display: flex; justify-content: space-between; gap: 6mm; font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; margin-bottom: 4mm; }
.hy-line { display: inline-block; min-width: 45mm; border-bottom: 1px solid currentColor; }
.hy-table td { height: 11mm; }
.hy-sign td { height: 24mm; vertical-align: bottom; text-align: center; font-weight: 700; }
`;

export function HydrantSheet({ customerName, site, date, company }: { customerName: string; site?: string | null; date?: string; company?: SheetCompanyInfo | null }) {
  return (
    <>
      <style>{SHEET_CSS + CSS}</style>
      <div className="lbe-doc">
        <section className="lbe-page" aria-label="Check sheet for hydrant">
          <SheetCompany company={company} />
          <h1 className="hy-title">Check Sheet For Hydrant</h1>
          <div className="hy-meta">
            <span>{customerName}{site ? `, ${site}` : ""}</span>
            <span>Date: {date ? date : <span className="hy-line" />}</span>
          </div>
          <table className="lbe-table hy-table">
            <colgroup>
              <col style={{ width: "7%" }} /><col style={{ width: "43%" }} />
              <col style={{ width: "8.5%" }} /><col style={{ width: "8.5%" }} /><col style={{ width: "8.5%" }} /><col style={{ width: "8.5%" }} />
              <col style={{ width: "16%" }} />
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={2}>S. No</th><th rowSpan={2}>Check Points</th><th colSpan={4}>Activity Done (Weeks)</th><th rowSpan={2}>Remarks</th>
              </tr>
              <tr><th>1st</th><th>2nd</th><th>3rd</th><th>4th</th></tr>
            </thead>
            <tbody>
              {HYDRANT_CHECK_POINTS.map((p, i) => (
                <tr key={i}><td className="c">{i + 1}</td><td>{p}</td><td /><td /><td /><td /><td /></tr>
              ))}
            </tbody>
          </table>
          <table className="lbe-table hy-sign" style={{ marginTop: "8mm" }}>
            <tbody>
              <tr><td>Checked By</td><td>Verified By<br />(Security Officer)</td><td>Team Leader<br />(Fire Fighting)</td></tr>
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
