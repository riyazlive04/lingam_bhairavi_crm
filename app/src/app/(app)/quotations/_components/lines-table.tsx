/**
 * BOQ table in the client's quotation format: BOQ ref | Description | Qty | UOM | Supply (rate, amount) | Erection (rate, amount) | Remarks.
 * Screen mode: a bordered sheet from 640px and a stacked card list on phones, with MoneySummary for totals.
 * Print mode (QuotePrintBoq): the client's "Bill of quantities" format on the .pf-q print styles (header repeats per page).
 * v6: lump sum (whole quotation or chosen sections print one amount, lines keep quantities without rates) and
 * alternative options (their own block and subtotal, never in the grand total). Totals are always line-based.
 */
import { Fragment, type ReactNode } from "react";
import { MoneySummary } from "@/components/patterns";
import { cx } from "@/components/ui";
import { money, qty } from "@/lib/format";
import type { QuoteTotals } from "@/lib/pricing";
import { groupBySection, numberToIndianWords, splitSection } from "@/lib/quotations";
import { groupOptions, lumpSumView, type LumpSumSettings } from "@/lib/quote-options";
import { uomLabel } from "@/lib/units";

/** split BOQ cells: the column heads carry the ₹, so the figures fit their columns */
const nf2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n2 = (v: number) => nf2.format(Math.round(v * 100) / 100);

export type TableLine = {
  id: number; section: string | null; boqRef: string | null; description: string; qty: number; uom: string;
  supplyRate: number; erectionRate: number; remarks: string | null;
  /** HSN/SAC of the linked item (customer copy only) */
  hsn?: string | null;
  /** code of the linked item, printed as "Part No." (the same code in the BOQ, the order and stock) */
  itemCode?: string | null;
};

/** An alternative-option line (customer fields only). */
export type OptionTableLine = {
  id: number; optionGroup: string; replacesSection: string | null; boqRef: string | null; description: string; qty: number; uom: string;
  supplyRate: number; erectionRate: number; remarks: string | null;
};

const NO_LUMP: LumpSumSettings = { lumpSum: false, lumpSumSections: [] };

/** Print: the item code as a small line under the description. */
const PART_NO_STYLE = { display: "block", fontSize: "8pt", color: "#555" } as const;
function PrintPartNo({ code }: { code?: string | null }) {
  return code ? <span className="pno" style={PART_NO_STYLE}>Part No. {code}</span> : null;
}

export function QuoteLinesTable<T extends TableLine>({ lines, totals, discountPct, gstPct, print, renderMeta, lump, options, renderOptionActions }: {
  lines: T[]; totals: QuoteTotals; discountPct: number; gstPct: number; print?: boolean;
  /** internal extra under each description (e.g. cost source); never used on print / customer copies */
  renderMeta?: (line: T) => ReactNode;
  /** v6: lump-sum presentation (print only changes; the screen shows a note) */
  lump?: LumpSumSettings;
  /** v6: alternative options, shown apart with their own subtotal */
  options?: OptionTableLine[];
  /** screen only: buttons beside each option group (e.g. "Use this option") */
  renderOptionActions?: (group: string) => ReactNode;
}) {
  const groups = groupBySection(lines.filter((l) => l.qty > 0));
  const l = lump ?? NO_LUMP;
  const opts = options ?? [];
  return print
    ? <><PrintTable groups={groups} totals={totals} discountPct={discountPct} gstPct={gstPct} lump={l} intra />{opts.length > 0 && <PrintOptions options={opts} lump={l} />}</>
    : <ScreenTable groups={groups} totals={totals} discountPct={discountPct} gstPct={gstPct} renderMeta={renderMeta} lump={l} options={opts} renderOptionActions={renderOptionActions} />;
}

type Groups<T> = { section: string; lines: T[] }[];
const sectionSums = (ls: TableLine[]) => ({
  supply: ls.reduce((s, l) => s + l.qty * l.supplyRate, 0),
  erection: ls.reduce((s, l) => s + l.qty * l.erectionRate, 0),
});

// ---------------------------------------------------------------- print (client quotation format, .pf-q styles)

/** "Rupees X Only" to "X Rupees Only", as the client's quotation prints it. */
const wordsAfter = (w: string) => {
  const m = /^Rupees\s+(.+?)(?:\s+and\s+(.+?)\s+Paise)?\s+Only$/.exec(w);
  return m ? `${m[1]} Rupees${m[2] ? ` and ${m[2]} Paise` : ""} Only` : w;
};
const pctTxt = (r: number) => `${Number.isInteger(r) ? r : Number(r.toFixed(2))}%`;

/** Subtotal, discount, GST split (CGST + SGST or IGST) and the grand total, right aligned under the BOQ, with the amount in words beside them. */
function PrintTotals({ totals, discountPct, gstPct, intra, rows = [], subtotalLabel = "Subtotal", aside }: {
  totals: QuoteTotals; discountPct: number; gstPct: number; intra: boolean; rows?: [string, number][]; subtotalLabel?: string; aside?: ReactNode;
}) {
  const cgst = Math.round((totals.tax / 2) * 100) / 100;
  return (
    <div className="pf-keep tot-wrap">
      <table className="tots">
        <tbody>
          {rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{money(v)}</td></tr>)}
          <tr><td>{subtotalLabel}</td><td>{money(totals.gross)}</td></tr>
          {totals.discount > 0 && <tr><td>Less: Discount @ {pctTxt(discountPct)}</td><td>- {money(totals.discount)}</td></tr>}
          {totals.discount > 0 && <tr><td>Net taxable value</td><td>{money(totals.taxable)}</td></tr>}
          {intra ? (
            <>
              <tr><td>CGST @ {pctTxt(gstPct / 2)}</td><td>{money(cgst)}</td></tr>
              <tr><td>SGST @ {pctTxt(gstPct / 2)}</td><td>{money(Math.round((totals.tax - cgst) * 100) / 100)}</td></tr>
            </>
          ) : <tr><td>IGST @ {pctTxt(gstPct)}</td><td>{money(totals.tax)}</td></tr>}
          <tr className="grand"><td>Grand Total</td><td>{money(totals.grand)}</td></tr>
        </tbody>
      </table>
      <div className="tot-left">
        <div className="words"><b>Amount in Words:</b> {wordsAfter(numberToIndianWords(totals.grand))}</div>
        {aside}
      </div>
    </div>
  );
}

/**
 * BOQ on the customer copy in the client's "BILL OF QUANTITIES" format: Sl, Description, HSN/SAC, Qty, Unit,
 * Rate, Amount. When any line carries erection, Supply and Erection get their own rate and amount columns.
 * Sections print as heading rows with a section total; lump-sum sections print one amount.
 */
export function QuotePrintBoq<T extends TableLine>({ lines, totals, discountPct, gstPct, intra, lump, options, aside }: {
  lines: T[]; totals: QuoteTotals; discountPct: number; gstPct: number; intra: boolean; lump?: LumpSumSettings; options?: OptionTableLine[];
  /** printed left of the totals, under the amount in words (the bank details) */
  aside?: ReactNode;
}) {
  const groups = groupBySection(lines.filter((l) => l.qty > 0));
  const l = lump ?? NO_LUMP;
  const opts = options ?? [];
  return (
    <>
      <PrintTable groups={groups} totals={totals} discountPct={discountPct} gstPct={gstPct} lump={l} intra={intra} aside={aside} />
      {opts.length > 0 && <PrintOptions options={opts} lump={l} />}
    </>
  );
}

function PrintTable<T extends TableLine>({ groups, totals, discountPct, gstPct, lump, intra, aside }: { groups: Groups<T>; totals: QuoteTotals; discountPct: number; gstPct: number; lump: LumpSumSettings; intra: boolean; aside?: ReactNode }) {
  const view = lumpSumView(lump);
  if (view.whole) return <WholeLumpSumTable groups={groups} totals={totals} discountPct={discountPct} gstPct={gstPct} intra={intra} aside={aside} />;
  const split = groups.some((g) => g.lines.some((x) => x.erectionRate > 0));
  const cols = split ? 9 : 7;
  let n = 0;
  return (
    <>
      <table className={split ? "boq split" : "boq"}>
        <colgroup>
          <col style={{ width: "10mm" }} /><col /><col style={{ width: split ? "12mm" : "20mm" }} /><col style={{ width: split ? "9mm" : "13mm" }} /><col style={{ width: split ? "9mm" : "14mm" }} />
          {split
            ? <><col style={{ width: "18mm" }} /><col style={{ width: "21mm" }} /><col style={{ width: "16mm" }} /><col style={{ width: "20mm" }} /></>
            : <><col style={{ width: "27mm" }} /><col style={{ width: "29mm" }} /></>}
        </colgroup>
        <thead>
          {split ? (
            <>
              <tr>
                <th rowSpan={2}>Sl</th><th rowSpan={2}>Description</th><th rowSpan={2}>HSN/<wbr />SAC</th><th rowSpan={2} className="r">Qty</th><th rowSpan={2}>Unit</th>
                <th colSpan={2} className="c" style={{ paddingBottom: 0 }}>Supply (₹)</th><th colSpan={2} className="c" style={{ paddingBottom: 0 }}>Erection (₹)</th>
              </tr>
              <tr><th className="r">Rate</th><th className="r">Amount</th><th className="r">Rate</th><th className="r">Amount</th></tr>
            </>
          ) : (
            <tr><th>Sl</th><th>Description</th><th>HSN/SAC</th><th className="r">Qty</th><th>Unit</th><th className="r">Rate (₹)</th><th className="r">Amount (₹)</th></tr>
          )}
        </thead>
        <tbody>
          {groups.map((g) => {
            const { code, title } = splitSection(g.section);
            const s = sectionSums(g.lines);
            const lumpSec = !!g.section && view.isSection(g.section);
            return (
              <Fragment key={g.section || "_"}>
                {g.section && <tr className="sec"><td>{code}</td><td colSpan={cols - 1}>{title}</td></tr>}
                {g.lines.map((x) => {
                  n += 1;
                  const desc = (
                    <td className="desc">
                      <span className="pre">{x.description}</span>
                      <PrintPartNo code={x.itemCode} />
                      {x.remarks && <span className="rem pre">{x.remarks}</span>}
                    </td>
                  );
                  const head = (<><td>{x.boqRef || n}</td>{desc}<td>{x.hsn ?? ""}</td><td className="r tab">{qty(x.qty)}</td><td>{uomLabel(x.uom)}</td></>);
                  const cls = x.description.length + (x.remarks?.length ?? 0) > 500 ? "long" : undefined;
                  if (lumpSec) return <tr key={x.id} className={cls}>{head}<td colSpan={cols - 5} className="c soft">In lump sum</td></tr>;
                  // service lines (installation and commissioning) carry no supply: show a dash, like erection
                  const showSupply = !!x.supplyRate || !x.erectionRate;
                  return split ? (
                    <tr key={x.id} className={cls}>
                      {head}
                      <td className="r tab nw">{showSupply ? n2(x.supplyRate) : "-"}</td>
                      <td className="r tab nw">{showSupply ? n2(x.qty * x.supplyRate) : "-"}</td>
                      <td className="r tab nw">{x.erectionRate ? n2(x.erectionRate) : "-"}</td>
                      <td className="r tab nw">{x.erectionRate ? n2(x.qty * x.erectionRate) : "-"}</td>
                    </tr>
                  ) : (
                    <tr key={x.id} className={cls}>
                      {head}
                      <td className="r tab nw">{money(x.supplyRate)}</td>
                      <td className="r tab nw">{money(x.qty * x.supplyRate)}</td>
                    </tr>
                  );
                })}
                {lumpSec && (
                  <tr className="sect-tot">
                    <td colSpan={cols - 1} className="r">Lump sum: {title} (supply and erection)</td>
                    <td className="r tab nw">{money(s.supply + s.erection)}</td>
                  </tr>
                )}
                {!lumpSec && g.section && groups.length > 1 && (split ? (
                  <tr className="sect-tot">
                    <td colSpan={6} className="r">Total: {title}</td>
                    <td className="r tab nw">{n2(s.supply)}</td><td />
                    <td className="r tab nw">{n2(s.erection)}</td>
                  </tr>
                ) : (
                  <tr className="sect-tot">
                    <td colSpan={6} className="r">Total: {title}</td>
                    <td className="r tab nw">{money(s.supply)}</td>
                  </tr>
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <PrintTotals totals={totals} discountPct={discountPct} gstPct={gstPct} intra={intra}
        rows={split ? [["Total supply", totals.supply], ["Total erection", totals.erection]] : []} aside={aside} />
    </>
  );
}

/** Whole quotation as one lump sum: quantities and units only, then one price and the usual discount, GST and total. */
function WholeLumpSumTable<T extends TableLine>({ groups, totals, discountPct, gstPct, intra, aside }: { groups: Groups<T>; totals: QuoteTotals; discountPct: number; gstPct: number; intra: boolean; aside?: ReactNode }) {
  let n = 0;
  return (
    <>
      <table className="boq">
        <colgroup><col style={{ width: "9mm" }} /><col /><col style={{ width: "22mm" }} /><col style={{ width: "16mm" }} /><col style={{ width: "18mm" }} /></colgroup>
        <thead><tr><th>Sl</th><th>Description</th><th>HSN/SAC</th><th className="r">Qty</th><th>Unit</th></tr></thead>
        <tbody>
          {groups.map((g) => {
            const { code, title } = splitSection(g.section);
            return (
              <Fragment key={g.section || "_"}>
                {g.section && <tr className="sec"><td>{code}</td><td colSpan={4}>{title}</td></tr>}
                {g.lines.map((x) => {
                  n += 1;
                  return (
                    <tr key={x.id}>
                      <td>{x.boqRef || n}</td>
                      <td className="desc"><span className="pre">{x.description}</span><PrintPartNo code={x.itemCode} />{x.remarks && <span className="rem pre">{x.remarks}</span>}</td>
                      <td>{x.hsn ?? ""}</td>
                      <td className="r tab">{qty(x.qty)}</td>
                      <td>{uomLabel(x.uom)}</td>
                    </tr>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <PrintTotals totals={totals} discountPct={discountPct} gstPct={gstPct} intra={intra} subtotalLabel="Lump sum price (supply and erection)" aside={aside} />
    </>
  );
}

/** Alternative options on the customer copy: one block per option, its own subtotal, clearly outside the grand total. */
function PrintOptions({ options, lump }: { options: OptionTableLine[]; lump: LumpSumSettings }) {
  const view = lumpSumView(lump);
  const groups = groupOptions(options);
  if (!groups.length) return null;
  return (
    <div style={{ marginTop: "5mm" }}>
      <p className="sect" style={{ marginTop: 0 }}>ALTERNATIVE OPTIONS <span style={{ fontWeight: 400, color: "#555", letterSpacing: 0 }}>(not included in the grand total above)</span></p>
      <table className="boq">
        <colgroup>
          <col style={{ width: "11mm" }} /><col /><col style={{ width: "12mm" }} /><col style={{ width: "12mm" }} />
          <col style={{ width: "22mm" }} /><col style={{ width: "22mm" }} /><col style={{ width: "26mm" }} />
        </colgroup>
        <thead>
          <tr><th>Ref</th><th>Description</th><th className="r">Qty</th><th>Unit</th><th className="r">Supply rate</th><th className="r">Erection rate</th><th className="r">Amount (₹)</th></tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const lumpOpt = view.isSection(g.group);
            return (
              <Fragment key={g.group}>
                <tr className="sec">
                  <td colSpan={7}>{g.group}{g.replacesSection && <span style={{ fontWeight: 400 }}> (in place of {g.replacesSection})</span>}</td>
                </tr>
                {g.lines.map((x) => (
                  <tr key={x.id}>
                    <td>{x.boqRef}</td>
                    <td><span className="pre">{x.description}</span>{x.remarks && <span className="rem pre">{x.remarks}</span>}</td>
                    <td className="r tab">{qty(x.qty)}</td>
                    <td>{uomLabel(x.uom)}</td>
                    {lumpOpt ? <td colSpan={3} className="c soft">In lump sum</td> : (
                      <>
                        <td className="r tab nw">{money(x.supplyRate)}</td>
                        <td className="r tab nw">{x.erectionRate ? money(x.erectionRate) : "-"}</td>
                        <td className="r tab nw">{money(x.qty * (x.supplyRate + x.erectionRate))}</td>
                      </>
                    )}
                  </tr>
                ))}
                <tr className="sect-tot">
                  <td colSpan={6} className="r">{lumpOpt ? "Lump sum" : "Total"} for {g.group} (before discount and GST)</td>
                  <td className="r tab nw">{money(g.total)}</td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- screen

function ScreenTable<T extends TableLine>({ groups, totals, discountPct, gstPct, renderMeta, lump, options, renderOptionActions }: {
  groups: Groups<T>; totals: QuoteTotals; discountPct: number; gstPct: number; renderMeta?: (line: T) => ReactNode;
  lump: LumpSumSettings; options: OptionTableLine[]; renderOptionActions?: (group: string) => ReactNode;
}) {
  const view = lumpSumView(lump);
  const optionGroups = groupOptions(options);
  const cell = "border-b border-line px-2.5 py-2 align-top";
  const head = "border-b border-line bg-muted px-2.5 py-2 text-overline uppercase text-ink-soft";
  const num = "text-right tabular-nums whitespace-nowrap";
  const totalsBlock = (
    <MoneySummary
      rows={[{ label: "Supply total", value: totals.supply }, { label: "Erection total", value: totals.erection }]}
      discount={totals.discount}
      taxable={totals.discount > 0 ? totals.taxable : undefined}
      tax={totals.tax} taxLabel={`GST (${gstPct}%)`}
      total={totals.grand} totalLabel="Grand total"
      words={numberToIndianWords(totals.grand)}
      note={totals.discount > 0 ? `Discount of ${discountPct}% applied on the basic value.` : undefined}
    />
  );

  return (
    <div className="space-y-4">
      {/* 640px and wider: the BOQ sheet */}
      <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm sm:block">
        <table className="w-full min-w-[920px] border-separate border-spacing-0 text-sm">
          <caption className="sr-only">Bill of quantities</caption>
          <thead>
            <tr>
              <th scope="col" className={cx(head, "w-16 text-left")}>BOQ ref</th>
              <th scope="col" className={cx(head, "text-left")}>Description</th>
              <th scope="col" className={cx(head, "w-16 text-right")}>Qty</th>
              <th scope="col" className={cx(head, "w-14 text-left")}>UOM</th>
              <th scope="col" className={cx(head, "w-24 border-l text-right")}>Supply rate</th>
              <th scope="col" className={cx(head, "w-28 text-right")}>Supply amount</th>
              <th scope="col" className={cx(head, "w-24 border-l text-right")}>Erection rate</th>
              <th scope="col" className={cx(head, "w-28 text-right")}>Erection amount</th>
              <th scope="col" className={cx(head, "w-40 border-l text-left")}>Remarks</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const { code, title } = splitSection(g.section);
              const s = sectionSums(g.lines);
              return (
                <Fragment key={g.section || "_"}>
                  {g.section && (
                    <tr className="bg-surface-2">
                      <td className={cx(cell, "font-semibold text-ink")}>{code}</td>
                      <td colSpan={8} className={cx(cell, "font-semibold text-ink")}>
                        {title}
                        {groups.length > 1 && <span className="ml-3 text-caption font-normal text-ink-soft tabular-nums">Section total {money(s.supply + s.erection)}</span>}
                        {!view.whole && view.isSection(g.section) && <span className="ml-3 text-caption font-medium text-brand-700 dark:text-brand-300">Printed as a lump sum</span>}
                      </td>
                    </tr>
                  )}
                  {g.lines.map((l) => (
                    <tr key={l.id} className="hover:bg-muted/40">
                      <td className={cx(cell, "whitespace-nowrap text-ink-soft")}>{l.boqRef}</td>
                      <td className={cx(cell, "whitespace-pre-line text-ink")}>
                        {l.description}
                        {l.itemCode && <div className="text-caption text-ink-soft">Part No. {l.itemCode}</div>}
                        {renderMeta && <div className="mt-1 whitespace-normal">{renderMeta(l)}</div>}
                      </td>
                      <td className={cx(cell, num, "font-medium text-ink")}>{qty(l.qty)}</td>
                      <td className={cx(cell, "text-ink-soft")}>{uomLabel(l.uom)}</td>
                      <td className={cx(cell, num, "border-l border-line")}>{money(l.supplyRate)}</td>
                      <td className={cx(cell, num)}>{money(l.qty * l.supplyRate)}</td>
                      <td className={cx(cell, num, "border-l border-line")}>{l.erectionRate ? money(l.erectionRate) : "-"}</td>
                      <td className={cx(cell, num)}>{l.erectionRate ? money(l.qty * l.erectionRate) : "-"}</td>
                      <td className={cx(cell, "border-l border-line text-caption text-ink-soft")}>{l.remarks}</td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-surface-2 font-semibold text-ink">
              <td colSpan={5} className="px-2.5 py-2 text-right">Total supply and erection</td>
              <td className={cx("px-2.5 py-2", num)}>{money(totals.supply)}</td>
              <td />
              <td className={cx("px-2.5 py-2", num)}>{money(totals.erection)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Phones: one card per line, grouped by section */}
      <div className="space-y-3 sm:hidden">
        {groups.map((g) => (
          <section key={g.section || "_"} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            {g.section && <h3 className="border-b border-line bg-surface-2 px-4 py-2 text-sm font-semibold text-ink">{g.section}</h3>}
            <ul className="divide-y divide-line">
              {g.lines.map((l) => (
                <li key={l.id} className="px-4 py-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 whitespace-pre-line text-ink">{l.boqRef && <span className="mr-1.5 text-caption text-ink-faint">{l.boqRef}</span>}{l.description}</p>
                    <span className="shrink-0 font-semibold tabular-nums text-ink">{money(l.qty * (l.supplyRate + l.erectionRate))}</span>
                  </div>
                  <p className="mt-1 text-caption text-ink-soft tabular-nums">
                    {qty(l.qty)} {uomLabel(l.uom)} · supply {money(l.supplyRate)}{l.erectionRate ? ` · erection ${money(l.erectionRate)}` : ""}
                  </p>
                  {l.itemCode && <p className="mt-0.5 text-caption text-ink-soft">Part No. {l.itemCode}</p>}
                  {l.remarks && <p className="mt-0.5 text-caption text-ink-faint">{l.remarks}</p>}
                  {renderMeta && <div className="mt-1">{renderMeta(l)}</div>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {view.whole && (
        <p className="rounded-xl bg-muted px-4 py-2.5 text-sm text-ink">The customer copy shows this quotation as one lump-sum price: quantities without line rates or amounts.</p>
      )}

      {optionGroups.length > 0 && (
        <section className="space-y-2" aria-labelledby="quote-options-title">
          <h3 id="quote-options-title" className="text-subheading text-ink">Alternative options <span className="text-caption font-normal text-ink-soft">not included in the grand total</span></h3>
          {optionGroups.map((g) => (
            <div key={g.group} className="overflow-hidden rounded-2xl border border-dashed border-line-strong bg-surface shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2 px-4 py-2">
                <p className="text-sm font-semibold text-ink">
                  {g.group}{g.replacesSection && <span className="font-normal text-ink-soft"> · in place of {g.replacesSection}</span>}
                  <span className="ml-3 text-caption font-normal text-ink-soft tabular-nums">Option total {money(g.total)}</span>
                </p>
                {renderOptionActions?.(g.group)}
              </div>
              <ul className="divide-y divide-line">
                {g.lines.map((l, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 px-4 py-2 text-sm">
                    <p className="min-w-0 whitespace-pre-line text-ink">{l.boqRef && <span className="mr-1.5 text-caption text-ink-faint">{l.boqRef}</span>}{l.description}</p>
                    <span className="shrink-0 text-right tabular-nums text-ink-soft">
                      {qty(l.qty)} {uomLabel(l.uom)} · <span className="font-medium text-ink">{money(l.qty * (l.supplyRate + l.erectionRate))}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <div className="flex justify-end">
        <div className="w-full rounded-2xl border border-line bg-surface p-4 shadow-sm sm:max-w-sm sm:p-5">{totalsBlock}</div>
      </div>
    </div>
  );
}
