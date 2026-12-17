/**
 * Vector legend symbols for the layout drawing sheet (and the legend list in Settings > Documents). One viewBox
 * (24 x 12) and one line weight for every symbol, drawn in currentColor. Server-safe. Maintainer: Sirah Digital.
 */
import type { ReactNode } from "react";
import type { LegendSymbolKey } from "@/lib/layout-sheet";

const W = 0.8; // line weight, viewBox units
const txt = (x: number, y: number, s: string, size = 4.6, anchor: "middle" | "start" = "middle") => (
  <text x={x} y={y} fontSize={size} fontWeight={700} fontFamily="Arial, Helvetica, sans-serif" textAnchor={anchor} dominantBaseline="central" fill="currentColor" stroke="none">{s}</text>
);
const stubs = <path d="M2 6H7M17 6H22" />;
const bowtie = (fillLeft = false) => (
  <>
    <path d="M7 2.5V9.5L12 6Z" fill={fillLeft ? "currentColor" : "none"} />
    <path d="M17 2.5V9.5L12 6Z" />
  </>
);
const cylinder = (
  <>
    <rect x={3.2} y={3} width={5} height={8} rx={1.6} />
    <path d="M5.7 3V1.4H8.6" />
  </>
);
const pump = (letter: string) => (
  <>
    <circle cx={7.5} cy={6} r={4.6} />
    <path d="M5.4 3.6V8.4L10 6Z" fill="currentColor" />
    {txt(17, 6, letter)}
  </>
);

const SYMBOLS: Record<LegendSymbolKey, ReactNode> = {
  hydrant_single: (
    <>
      <path d="M12 1.2A4.8 4.8 0 0 0 12 10.8Z" fill="currentColor" />
      <circle cx={12} cy={6} r={4.8} />
    </>
  ),
  hydrant_double: (
    <>
      <path d="M12 6V1.2A4.8 4.8 0 0 0 7.2 6ZM12 6V10.8A4.8 4.8 0 0 0 16.8 6Z" fill="currentColor" />
      <circle cx={12} cy={6} r={4.8} />
      <path d="M7.2 6H16.8M12 1.2V10.8" />
    </>
  ),
  hose_reel: (
    <>
      <circle cx={12} cy={6} r={4.8} />
      <circle cx={12} cy={6} r={2.4} />
      <circle cx={12} cy={6} r={0.8} fill="currentColor" />
    </>
  ),
  landing_valve: (
    <>
      <circle cx={12} cy={6} r={4.8} />
      {txt(12, 6.2, "LV", 4)}
    </>
  ),
  fire_brigade_inlet: (
    <>
      <rect x={6} y={2} width={12} height={8} />
      <circle cx={9.5} cy={6} r={1.8} />
      <circle cx={14.5} cy={6} r={1.8} />
      <path d="M18 6H22" />
    </>
  ),
  butterfly_valve: (
    <>
      {stubs}
      {bowtie()}
      <path d="M12 1V11" />
      <circle cx={12} cy={6} r={0.9} fill="currentColor" />
    </>
  ),
  non_return_valve: (
    <>
      {stubs}
      {bowtie(true)}
    </>
  ),
  gate_valve: (
    <>
      {stubs}
      {bowtie()}
      <path d="M12 6V1.2M10 1.2H14" />
    </>
  ),
  air_release_valve: (
    <>
      <path d="M4 10.8H20M12 10.8V8.2" />
      <circle cx={12} cy={4.6} r={3.6} />
      {txt(12, 4.8, "A", 4.2)}
    </>
  ),
  pressure_switch: (
    <>
      <path d="M12 10.8V11.6" />
      <circle cx={12} cy={6} r={4.8} />
      {txt(12, 6.2, "PS", 4)}
    </>
  ),
  pressure_gauge: (
    <>
      <circle cx={12} cy={5.4} r={4.4} />
      <path d="M12 5.4L14.8 2.9M12 9.8V11.8" />
      <circle cx={12} cy={5.4} r={0.7} fill="currentColor" />
    </>
  ),
  main_pump: pump("M"),
  jockey_pump: pump("J"),
  booster_pump: pump("B"),
  ext_abc: <>{cylinder}{txt(10.4, 7, "ABC", 4.4, "start")}</>,
  ext_co2: <>{cylinder}{txt(10.4, 7, "CO2", 4.4, "start")}</>,
  ext_foam: <>{cylinder}{txt(10.4, 7, "FOAM", 4.2, "start")}</>,
  ext_clean_agent: <>{cylinder}{txt(10.4, 7, "CA", 4.4, "start")}</>,
  dcp_trolley: (
    <>
      <rect x={3} y={1.4} width={6} height={7.6} rx={1.8} />
      <path d="M2 9H10" />
      <circle cx={3.8} cy={10.4} r={1.1} />
      <circle cx={8.2} cy={10.4} r={1.1} />
      {txt(11.4, 5.6, "DCP", 4.4, "start")}
    </>
  ),
  sprinkler_pendant: (
    <>
      <path d="M12 0.6V3" />
      <circle cx={12} cy={6.4} r={3.4} fill="currentColor" />
    </>
  ),
  sprinkler_upright: (
    <>
      <path d="M12 9.2V11.4" />
      <circle cx={12} cy={5.6} r={3.4} />
      <circle cx={12} cy={5.6} r={1} fill="currentColor" />
    </>
  ),
  smoke_detector: (
    <>
      <circle cx={12} cy={6} r={4.8} />
      {txt(12, 6.2, "S")}
    </>
  ),
  heat_detector: (
    <>
      <circle cx={12} cy={6} r={4.8} />
      {txt(12, 6.2, "H")}
    </>
  ),
  manual_call_point: (
    <>
      <rect x={7.4} y={1.4} width={9.2} height={9.2} />
      <circle cx={12} cy={6} r={2.2} fill="currentColor" />
    </>
  ),
  hooter: (
    <>
      <rect x={6} y={4} width={3.4} height={4} />
      <path d="M9.4 4L15.4 1.4V10.6L9.4 8M17 3.6Q18.6 6 17 8.4" />
    </>
  ),
  fire_alarm_panel: (
    <>
      <rect x={4} y={1.6} width={16} height={8.8} />
      {txt(12, 6.2, "FAP", 4.2)}
    </>
  ),
  hydrant_line: <path d="M1.5 6H22.5" strokeWidth={1.8} />,
  sprinkler_line: <path d="M1.5 6H22.5" strokeWidth={1.1} strokeDasharray="3.2 1.6" />,
};

export function LegendSymbol({ k, className }: { k: LegendSymbolKey; className?: string }) {
  return (
    <svg viewBox="0 0 24 12" className={className} fill="none" stroke="currentColor" strokeWidth={W} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-symbol={k}>
      {SYMBOLS[k]}
    </svg>
  );
}
