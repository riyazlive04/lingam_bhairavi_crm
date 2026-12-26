/**
 * Print sections of the techno-commercial offer (inside DocumentSheet): Annexure B (AMC comparison),
 * Annexure C (refill rate schedule, never part of the BOQ totals), the technical BOQ (no prices) and
 * the central-office contact note. Customer-safe props only. Server-safe. Maintainer: Sirah Digital.
 */
import type { ReactNode } from "react";
import { DocTable } from "@/components/patterns";
import { cx } from "@/components/ui";
import { money0, qty } from "@/lib/format";
import {
  AMC_FOOTNOTE, AMC_INTRO, OFFICIAL_CHANNEL_NOTE, REFILL_NOTE, amcComparisonRows, amcTierLabel, refillLabel, refillRowAmount,
} from "@/lib/offer-templates";
import type { OfferDocument } from "../_lib/offer-document";

export function AnnexureHeading({ children, newPage }: { children: ReactNode; newPage?: boolean }) {
  return (
    <h2 className={cx("pt-2 font-display text-[1.0625rem] font-bold text-brand-700 dark:text-brand-300 print:text-black", newPage && "print:break-before-page")}>
      {children}
    </h2>
  );
}

export function AnnexureAmcPrint({ options, technicalScope, coverage, letter = "B" }: {
  options: OfferDocument["amcOptions"]; technicalScope: string; coverage: string; letter?: string;
}) {
  if (!options.length) return null;
  const rows = amcComparisonRows(options);
  const selected = options.find((o) => o.selected);
  return (
    <section className="space-y-3">
      <AnnexureHeading newPage>Annexure {letter} - Service contract options</AnnexureHeading>
      <p>{AMC_INTRO}</p>
      <DocTable className="text-[0.75rem]">
        <thead>
          <tr>
            <th>Feature</th>
            {options.map((o) => <th key={o.id} className="num">{amcTierLabel(o.termYears)}{o.selected ? " (selected)" : ""}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.feature}>
              <td>{r.feature}</td>
              {r.values.map((v, i) => <td key={i} className={cx("num", options[i].selected && "font-semibold")}>{r.money ? money0(Number(v)) : v}</td>)}
            </tr>
          ))}
        </tbody>
      </DocTable>
      <p className="text-[0.6875rem] text-[var(--doc-soft)]">{AMC_FOOTNOTE}</p>
      <div className="doc-avoid-break space-y-1 text-[0.75rem]">
        <p className="font-semibold uppercase tracking-wider">Technical scope</p>
        <p>{technicalScope}</p>
        <p className="pt-1 font-semibold uppercase tracking-wider">Coverage and exclusions</p>
        <p>{coverage}</p>
      </div>
      <div className="doc-avoid-break space-y-2 text-[0.75rem]">
        <p className="font-semibold uppercase tracking-wider">Acceptance</p>
        <p>Selected package: {selected ? <strong>{amcTierLabel(selected.termYears)}</strong> : "[1 / 2 / 3 years]"} &nbsp; Start date: __________</p>
        <p>Customer authorised signature: ____________________</p>
      </div>
    </section>
  );
}

export function AnnexureRefillPrint({ rows, totals, letter = "C" }: { rows: OfferDocument["refillRows"]; totals: OfferDocument["refillTotals"]; letter?: string }) {
  if (!rows.length) return null;
  const hpt = rows.some((r) => r.hptRate > 0);
  return (
    <section className="space-y-3">
      <AnnexureHeading newPage>Annexure {letter} - Refilling rate schedule</AnnexureHeading>
      <DocTable className="text-[0.75rem]">
        <thead>
          <tr>
            <th>Existing extinguisher</th>
            <th className="num">Qty</th>
            <th className="num">Refill rate</th>
            {hpt && <th className="num">HPT rate</th>}
            <th className="num">Every (months)</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{refillLabel(r)}{r.remarks && <span className="block text-[0.6875rem] text-[var(--doc-soft)]">{r.remarks}</span>}</td>
              <td className="num">{qty(r.qty)}</td>
              <td className="num">{money0(r.refillRate)}</td>
              {hpt && <td className="num">{r.hptRate ? money0(r.hptRate) : "-"}</td>}
              <td className="num">{r.frequencyMonths}</td>
              <td className="num">{money0(refillRowAmount(r))}</td>
            </tr>
          ))}
          <tr className="font-bold">
            <td>Total</td>
            <td className="num">{qty(totals.qty)}</td>
            <td colSpan={hpt ? 3 : 2} />
            <td className="num">{money0(totals.total)}</td>
          </tr>
        </tbody>
      </DocTable>
      <p className="text-[0.6875rem] text-[var(--doc-soft)]">{REFILL_NOTE} Amounts exclude GST and are not part of the supply total above.</p>
    </section>
  );
}

/** Official channel wording (Reference Pack page 2) with the central office contact. Never the salesperson. */
export function CentralContactNote({ contact }: { contact: string }) {
  return (
    <section className="doc-avoid-break text-[0.75rem] text-[var(--doc-soft)]" data-doc="central-contact">
      <p className="mb-0.5 font-semibold uppercase tracking-wider text-[var(--doc-ink)]">Verification and contact</p>
      <p>{OFFICIAL_CHANNEL_NOTE}</p>
      {contact && <p className="mt-0.5 font-medium text-[var(--doc-ink)]">Central office: {contact}</p>}
    </section>
  );
}

/**
 * Technical BOQ: Description, Qty, Unit and Remarks (spec to confirm in bold). No rates, amounts or costs.
 * v10 (client): the description takes most of the width; the other columns stay narrow.
 */
export function TechBoqPrintTable({ lines }: { lines: OfferDocument["lines"] }) {
  return (
    <DocTable className="w-full text-[0.75rem]">
      <thead>
        <tr>
          <th className="w-10">Sl</th>
          <th className="w-[58%]">Description</th>
          <th className="num w-14">Qty</th>
          <th className="w-14">Unit</th>
          <th>Remarks</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l, i) => (
          <tr key={l.id}>
            <td>{l.boqRef || i + 1}</td>
            <td className="whitespace-pre-line">{l.section ? <span className="block text-[0.6875rem] text-[var(--doc-soft)]">{l.section}</span> : null}{l.description}</td>
            <td className="num">{qty(l.qty)}</td>
            <td>{l.uom}</td>
            <td>{l.specToConfirm ? <strong>{l.remarks || "To confirm"}</strong> : l.remarks || ""}</td>
          </tr>
        ))}
      </tbody>
    </DocTable>
  );
}
