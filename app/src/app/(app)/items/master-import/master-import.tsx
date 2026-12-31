"use client";
/** v10 master BOQ import: step 1 upload and preview, step 2 apply (the previewed rows are posted back and checked again). */
import { useActionState, useState } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { Button, Field, Input, Table, Td, Th, buttonClass } from "@/components/ui";
import { Callout, SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { money } from "@/lib/format";
import { masterCategory } from "@/lib/master-boq";
import { applyMasterImportAction, previewMasterImport } from "./actions";
import type { MasterPreviewState } from "./types";

const INITIAL: MasterPreviewState = { status: "idle" };
const SHOW = 400;
/** a file download (route handler), not a page: a plain link */
const TEMPLATE_HREF = "/items/master-template";

export function MasterImport({ currentCount }: { currentCount: number }) {
  const [state, formAction, pending] = useActionState(previewMasterImport, INITIAL);
  const [all, setAll] = useState(false);
  return (
    <div className="space-y-6">
      <SectionCard title="1. Upload the master file" icon={FileSpreadsheet}
        description={currentCount ? `${currentCount} master items are in use now. Download them as the template, change prices or add rows, and upload it back.` : "No master items yet. The template lists the Master BOQ descriptions; fill in make, unit and both prices."}
        actions={<a href={TEMPLATE_HREF} download className={buttonClass("secondary", "sm")}><Download className="icon-sm" aria-hidden /> Download template</a>}>
        <form action={formAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Master BOQ Excel (.xlsx)" required hint="Sheets named PUMP, HYDRANT, SPRINKLER, FIRE ALARM, PA, CCTV, ACCESS CONTROL, EXTINGUISHER, SIGNAGES. The SUMMARY sheet is skipped.">
            <Input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
          </Field>
          <label className="flex items-start gap-2 self-center text-sm">
            <input type="checkbox" name="replace" defaultChecked className="mt-0.5 h-4 w-4 accent-brand-600" />
            <span><span className="font-medium text-ink">Replace the old list</span><span className="block text-ink-soft">Master items of these categories that are not in the file are archived (hidden from pickers). Nothing is deleted; old quotations, orders and invoices keep their items.</span></span>
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}><Upload className="icon-sm" aria-hidden /> {pending ? "Reading…" : "Preview import"}</Button>
          </div>
        </form>
        {state.status === "error" && <Callout tone="danger" className="mt-4">{state.message}</Callout>}
      </SectionCard>

      {state.status === "ready" && (
        <SectionCard title="2. Check and apply" description={`${state.fileName}: ${state.rows.length} items read`}>
          <div className="space-y-4">
            <ul className="grid gap-2 text-sm sm:grid-cols-4">
              <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.counts.create}</b>new items</li>
              <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.counts.update}</b>updated ({state.counts.priceChanges} new prices)</li>
              <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.replace ? state.counts.archive : 0}</b>old items archived</li>
              <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.sheets.filter((s) => s.category).length}</b>category sheets</li>
              {(state.counts.partNos > 0 || state.counts.partNoConflicts > 0) && (
                <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.counts.partNos}</b>part numbers updated</li>
              )}
              {state.counts.partNoConflicts > 0 && (
                <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.counts.partNoConflicts}</b>part-number conflicts</li>
              )}
            </ul>
            {state.codeConflicts.length > 0 && (
              <Callout tone="warning" title="These part numbers are already used">
                <p className="mb-2">Another item has the same part number, so these rows keep their current code. Fix the part number in Excel and preview again.</p>
                <ul className="list-disc space-y-1 pl-5">
                  {state.codeConflicts.map((c) => (
                    <li key={`${c.sheet}#${c.rowNo}`}>
                      {c.sheet} row {c.rowNo}: <b>{c.code}</b> is used by {c.usedBy}. {c.keptCode ? `Kept ${c.keptCode}.` : "New item gets the next free code."}
                    </li>
                  ))}
                </ul>
              </Callout>
            )}
            <Table>
              <thead><tr><Th>Sheet</Th><Th>Category</Th><Th>Items</Th><Th>Columns found</Th></tr></thead>
              <tbody>
                {state.sheets.map((s) => (
                  <tr key={s.name}><Td>{s.name}</Td><Td>{s.category ? masterCategory(s.category)?.label : "-"}</Td><Td>{s.items}</Td><Td className="text-ink-soft">{s.note ?? s.columns.join(", ")}</Td></tr>
                ))}
              </tbody>
            </Table>
            {state.warnings.length > 0 && (
              <Callout tone="warning" title="Check these">
                <ul className="list-disc space-y-1 pl-5">{state.warnings.slice(0, 30).map((w, i) => <li key={i}>{w}</li>)}</ul>
              </Callout>
            )}
            <Table tall>
              <thead><tr><Th>Category</Th><Th>Part no.</Th><Th>Description</Th><Th>Make</Th><Th>Unit</Th><Th className="text-right">Supplier price</Th><Th className="text-right">Customer price</Th><Th className="text-right">Erection</Th><Th>Change</Th></tr></thead>
              <tbody>
                {(all ? state.rows : state.rows.slice(0, SHOW)).map((r) => (
                  <tr key={`${r.sheet}#${r.rowNo}`}>
                    <Td className="whitespace-nowrap">{masterCategory(r.category)?.label}</Td>
                    <Td className="whitespace-nowrap">{r.code ?? ""}</Td>
                    <Td className="max-w-[28rem]"><span className="line-clamp-2" title={r.description}>{r.description}</span></Td>
                    <Td>{r.make ?? ""}</Td><Td>{r.uom}</Td>
                    <Td className="text-right">{money(r.supplierPrice)}</Td><Td className="text-right">{money(r.customerPrice)}</Td><Td className="text-right">{money(r.erectionRate)}</Td>
                    <Td>{r.action === "new" ? "New" : "Update"}{r.oldCode && <span className="block text-caption text-ink-soft">Part no. {r.oldCode} → {r.code}</span>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {!all && state.rows.length > SHOW && <Button type="button" variant="secondary" size="sm" onClick={() => setAll(true)}>Show all {state.rows.length} rows</Button>}
            {state.replace && state.archives.length > 0 && (
              <details className="text-sm"><summary className="cursor-pointer text-ink-soft">{state.counts.archive} items to archive</summary>
                <ul className="mt-2 list-disc pl-5">{state.archives.map((a) => <li key={a.id}>{a.code}: {a.name}</li>)}</ul>
              </details>
            )}
            {state.rows.length > 0 && (
              <form action={applyMasterImportAction} className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <input type="hidden" name="rows" value={JSON.stringify(state.rows.map(({ action: _a, oldCode: _o, ...r }) => { void _a; void _o; return r; }))} />
                {state.replace && <input type="hidden" name="replace" value="on" />}
                <SubmitButton pendingText="Importing…" confirm={state.replace && state.counts.archive ? `Import and archive ${state.counts.archive} old items?` : undefined}>Apply import</SubmitButton>
                <span className="text-caption text-ink-soft">To change the file, fix it in Excel and preview again.</span>
              </form>
            )}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
