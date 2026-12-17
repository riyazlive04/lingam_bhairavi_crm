"use client";
/**
 * Screen controls for the layout drawing sheet: paper size, rotation and the title block fields, then the sheet
 * itself. Nothing here prints except the sheet. Every change is written to the page address, so the printed copy
 * can be reprinted the same way from the same link. Maintainer: Sirah Digital.
 */
import { useEffect, useState } from "react";
import Link from "@/components/link";
import { ArrowLeft, Printer, RotateCcw, RotateCw } from "lucide-react";
import { Field, Input, Textarea, buttonClass, cx } from "@/components/ui";
import { PRINT_FIELD_MAX, layoutPrintQuery, printNotes, rotateBy, type LayoutPrint } from "@/lib/layout-sheet";
import { LayoutSheet, type LayoutSheetProps } from "./layout-sheet";

type Props = Omit<LayoutSheetProps, "print" | "notes"> & {
  initial: LayoutPrint;
  /** standard notes from Settings > Documents */
  standardNotes: string[];
  backHref: string;
  backLabel: string;
};

/** The page size and the zero page margin (no browser header or footer) for this sheet only. */
const pageCss = (paper: LayoutPrint["paper"]) =>
  `@media print { @page { size: ${paper === "a4" ? "A4" : "A3"} landscape; margin: 0; } #main { padding: 0 !important; } }`;

export function LayoutPrintEditor({ initial, standardNotes, backHref, backLabel, ...sheet }: Props) {
  const [p, setP] = useState<LayoutPrint>(initial);
  const set = <K extends keyof LayoutPrint>(k: K, v: LayoutPrint[K]) => setP((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${layoutPrintQuery(p)}`);
    if (p.dwg.trim()) document.title = p.dwg.trim();
  }, [p]);

  const text = (k: "title" | "dwg" | "scale" | "rev" | "drawn" | "checked" | "approved", label: string) => (
    <Field label={label}>
      <Input value={p[k]} maxLength={PRINT_FIELD_MAX[k]} onChange={(e) => set(k, e.target.value)} data-help={`layout-${k}`} />
    </Field>
  );
  const seg = (on: boolean) => cx("px-3 py-1.5 text-sm font-medium", on ? "bg-brand-600 text-white" : "bg-surface text-ink hover:bg-muted");

  return (
    <>
      <style>{pageCss(p.paper)}</style>
      <div className="no-print mx-auto mb-4 max-w-5xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href={backHref} className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-ink-soft hover:text-brand-700 dark:hover:text-brand-300">
            <ArrowLeft className="icon-sm" aria-hidden /> {backLabel}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Paper size" data-help="layout-paper" className="inline-flex overflow-hidden rounded-md border border-line">
              <button type="button" className={seg(p.paper === "a3")} aria-pressed={p.paper === "a3"} onClick={() => set("paper", "a3")}>A3</button>
              <button type="button" className={seg(p.paper === "a4")} aria-pressed={p.paper === "a4"} onClick={() => set("paper", "a4")}>A4</button>
            </div>
            <span data-help="layout-rotate" className="inline-flex items-center gap-1">
              <button type="button" className={buttonClass("secondary", "md")} onClick={() => set("rotate", rotateBy(p.rotate, -90))} aria-label="Turn the drawing left">
                <RotateCcw className="icon-sm" aria-hidden />
              </button>
              <button type="button" className={buttonClass("secondary", "md")} onClick={() => set("rotate", rotateBy(p.rotate, 90))} aria-label="Turn the drawing right">
                <RotateCw className="icon-sm" aria-hidden />
              </button>
              <span className="min-w-[4.5rem] text-caption text-ink-soft">{p.rotate ? `Turned ${p.rotate}°` : "Not turned"}</span>
            </span>
            <button type="button" onClick={() => window.print()} className={buttonClass("primary", "md")} data-help="layout-print">
              <Printer className="icon-sm" aria-hidden /> Print or save PDF
            </button>
          </div>
        </div>
        <details className="rounded-xl border border-line bg-surface p-4" data-help="layout-fields">
          <summary className="cursor-pointer text-sm font-semibold text-ink">Title block for this print</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {text("title", "Drawing title")}
            {text("dwg", "Drawing number")}
            {text("scale", "Scale")}
            {text("rev", "Revision")}
            <Field label="Date"><Input type="date" value={p.date} onChange={(e) => e.target.value && set("date", e.target.value)} /></Field>
            {text("drawn", "Drawn by")}
            {text("checked", "Checked by")}
            {text("approved", "Approved by")}
            <Field label="Notes for this print" hint="One per line. Printed after the standard notes from Settings > Documents." className="sm:col-span-2 lg:col-span-4">
              <Textarea rows={3} value={p.notes} maxLength={PRINT_FIELD_MAX.notes} onChange={(e) => set("notes", e.target.value)} data-help="layout-notes" />
            </Field>
          </div>
          <p className="mt-3 text-caption text-ink-soft">These fields are kept in this page&apos;s address, so a saved link prints the same sheet again.</p>
        </details>
      </div>
      <div className="ls-scroll">
        <LayoutSheet {...sheet} print={p} notes={[...standardNotes, ...printNotes(p.notes)]} />
      </div>
    </>
  );
}
