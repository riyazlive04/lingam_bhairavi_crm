/**
 * The layout drawing sheet: an engineering drawing sheet (A3 landscape, or the same sheet scaled to A4 landscape)
 * with a double border and grid reference frame, the uploaded layout in the drawing area and the title block on the
 * right (legend, notes, client, project, drawing title and number, scale, date, revision, drawn / checked /
 * approved by and the contractor). Drawn in millimetres on an A3 sheet; styles are the .ls-* rules in globals.css.
 * Server-safe and pure, so the print test renders it as printed. Maintainer: Sirah Digital.
 */
import type { CSSProperties } from "react";
import { sheetDate, type LayoutPrint, type LegendRow } from "@/lib/layout-sheet";
import { LegendSymbol } from "./legend-symbols";

/** A3 landscape, mm. M = the page margin, kept as space inside the sheet so nothing prints in the browser margin. */
export const SHEET = { w: 420, h: 297, m: 8, band: 6, block: 92 } as const;
const IN = { x: SHEET.m + SHEET.band, y: SHEET.m + SHEET.band, w: SHEET.w - 2 * (SHEET.m + SHEET.band), h: SHEET.h - 2 * (SHEET.m + SHEET.band) };
/** drawing area (left of the title block) and the image box inside it */
export const DRAW = { x: IN.x, y: IN.y, w: IN.w - SHEET.block, h: IN.h, pad: 4 } as const;
const COLS = 8;
const ROWS = 6;

export type LayoutSheetProps = {
  company: { name: string; address: string; phone: string; email: string; logo: string | null };
  client: { name: string; address: string; gstin: string };
  project: { name: string; site: string; surveyNumber: string };
  image: { src: string; name: string };
  print: LayoutPrint;
  legend: LegendRow[];
  /** standard notes from settings followed by the notes typed for this print */
  notes: string[];
};

function Frame() {
  const o = { x: SHEET.m, y: SHEET.m, w: SHEET.w - 2 * SHEET.m, h: SHEET.h - 2 * SHEET.m };
  const cw = o.w / COLS, rh = o.h / ROWS, b = SHEET.band;
  const label = (x: number, y: number, s: string) => (
    <text key={`${s}-${x}-${y}`} x={x} y={y} fontSize={3.4} fontFamily="Arial, Helvetica, sans-serif" textAnchor="middle" dominantBaseline="central" fill="#000">{s}</text>
  );
  return (
    <svg className="ls-frame" viewBox={`0 0 ${SHEET.w} ${SHEET.h}`} aria-hidden>
      <rect x={o.x} y={o.y} width={o.w} height={o.h} fill="none" stroke="#000" strokeWidth={0.7} />
      <rect x={IN.x} y={IN.y} width={IN.w} height={IN.h} fill="none" stroke="#000" strokeWidth={0.4} />
      <line x1={DRAW.x + DRAW.w} y1={IN.y} x2={DRAW.x + DRAW.w} y2={IN.y + IN.h} stroke="#000" strokeWidth={0.4} />
      {Array.from({ length: COLS - 1 }, (_, i) => o.x + cw * (i + 1)).map((x) => (
        <path key={`c${x}`} d={`M${x} ${o.y}V${o.y + b}M${x} ${o.y + o.h - b}V${o.y + o.h}`} stroke="#000" strokeWidth={0.3} />
      ))}
      {Array.from({ length: ROWS - 1 }, (_, i) => o.y + rh * (i + 1)).map((y) => (
        <path key={`r${y}`} d={`M${o.x} ${y}H${o.x + b}M${o.x + o.w - b} ${y}H${o.x + o.w}`} stroke="#000" strokeWidth={0.3} />
      ))}
      {Array.from({ length: COLS }, (_, i) => [label(o.x + cw * (i + 0.5), o.y + b / 2, String(i + 1)), label(o.x + cw * (i + 0.5), o.y + o.h - b / 2, String(i + 1))])}
      {Array.from({ length: ROWS }, (_, i) => {
        const L = String.fromCharCode(65 + i);
        return [label(o.x + b / 2, o.y + rh * (i + 0.5), L), label(o.x + o.w - b / 2, o.y + rh * (i + 0.5), L)];
      })}
    </svg>
  );
}

const mm = (v: number) => `${v}mm`;

export function LayoutSheet({ company, client, project, image, print: p, legend, notes }: LayoutSheetProps) {
  const sideways = p.rotate === 90 || p.rotate === 270;
  const iw = DRAW.w - 2 * DRAW.pad, ih = DRAW.h - 2 * DRAW.pad;
  const imgBox: CSSProperties = { width: mm(sideways ? ih : iw), height: mm(sideways ? iw : ih), transform: `translate(-50%, -50%) rotate(${p.rotate}deg)` };
  const shown = legend.filter((r) => r.visible);
  return (
    <div className="ls-sheet" data-paper={p.paper} data-rotate={p.rotate}>
      <Frame />
      <div className="ls-draw" style={{ left: mm(DRAW.x), top: mm(DRAW.y), width: mm(DRAW.w), height: mm(DRAW.h) }}>
        <div className="ls-img" style={imgBox}>
          {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated survey file, not a static asset */}
          <img src={image.src} alt={image.name} />
        </div>
      </div>

      <div className="ls-block" style={{ left: mm(DRAW.x + DRAW.w), top: mm(IN.y), width: mm(SHEET.block), height: mm(IN.h) }}>
        <section className="ls-legend">
          <h3>Legend</h3>
          <ul>
            {shown.map((r) => (
              <li key={r.key}><LegendSymbol k={r.key} className="ls-sym" /><span>{r.label}</span></li>
            ))}
          </ul>
        </section>

        <section className="ls-notes">
          <h3>Notes</h3>
          {notes.length ? <ol>{notes.map((n, i) => <li key={i}>{n}</li>)}</ol> : <p className="ls-muted">None.</p>}
        </section>

        <section className="ls-client">
          <p className="ls-k">Client</p>
          <p className="ls-name">{client.name}</p>
          {client.address && <p className="ls-addr">{client.address}</p>}
          {client.gstin && <p className="ls-addr">GSTIN {client.gstin}</p>}
        </section>

        <section className="ls-project">
          <p className="ls-k">Project</p>
          <p className="ls-v">{project.name}</p>
          {project.site && <p className="ls-addr">Site: {project.site}</p>}
          <p className="ls-addr">Survey no. {project.surveyNumber}</p>
        </section>

        <section className="ls-title">
          <p className="ls-k">Drawing title</p>
          <p className="ls-tv">{p.title}</p>
        </section>

        <section className="ls-grid">
          <div className="ls-cell ls-wide"><p className="ls-k">Drawing no.</p><p className="ls-v">{p.dwg}</p></div>
          <div className="ls-cell"><p className="ls-k">Scale</p><p className="ls-v">{p.scale}</p></div>
          <div className="ls-cell"><p className="ls-k">Date</p><p className="ls-v">{sheetDate(p.date)}</p></div>
          <div className="ls-cell"><p className="ls-k">Revision</p><p className="ls-v">{p.rev}</p></div>
        </section>

        <section className="ls-sign">
          {([["Drawn by", p.drawn], ["Checked by", p.checked], ["Approved by", p.approved]] as const).map(([k, v]) => (
            <div key={k} className="ls-cell"><p className="ls-k">{k}</p><p className="ls-v">{v || " "}</p><p className="ls-line" /></div>
          ))}
        </section>

        <section className="ls-co">
          <p className="ls-k">Contractor</p>
          <div className="ls-co-row">
            {company.logo && (
              // eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings or the bundled brand file
              <img src={company.logo} alt="" className="ls-logo" />
            )}
            <div>
              <p className="ls-name">{company.name}</p>
              {company.address && <p className="ls-addr">{company.address}</p>}
              {(company.phone || company.email) && <p className="ls-addr">{[company.phone && `Phone ${company.phone}`, company.email].filter(Boolean).join(" · ")}</p>}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
