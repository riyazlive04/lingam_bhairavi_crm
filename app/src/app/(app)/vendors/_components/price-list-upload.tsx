"use client";
/** v10 vendor price list upload: step 1 read and match (nothing saved), step 2 save the matched rates. */
import { useActionState, useState } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { Button, Field, Input, Table, Td, Th, buttonClass } from "@/components/ui";
import { Callout, SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { money } from "@/lib/format";
import type { PriceListPreviewState } from "../_lib/price-list-types";

const INITIAL: PriceListPreviewState = { status: "idle" };
const SHOW = 200;

export function PriceListUpload({ templateHref, preview, apply }: {
  templateHref: string;
  preview: (prev: PriceListPreviewState, fd: FormData) => Promise<PriceListPreviewState>;
  apply: (fd: FormData) => Promise<void>;
}) {
  const [state, formAction, pending] = useActionState(preview, INITIAL);
  const [all, setAll] = useState(false);
  return (
    <div className="space-y-4">
      <SectionCard title="Upload price list (Excel)" icon={FileSpreadsheet} dataHelp="vendor-pricelist"
        description="Columns: Item code (or Part No.), Description, Rate, Lead time days. Rows are matched by item code, else by an exact description."
        actions={<a href={templateHref} download data-help="vendor-pricelist-template" className={buttonClass("secondary", "sm")}><Download className="icon-sm" aria-hidden /> Template</a>}>
        <form action={formAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Price list (.xlsx or .csv)" required hint="The template lists this vendor's items now. Change rates or add rows, then upload it.">
            <Input type="file" name="file" data-help="vendor-pricelist-file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" required />
          </Field>
          <div className="self-end">
            <Button type="submit" disabled={pending} data-help="vendor-pricelist-preview"><Upload className="icon-sm" aria-hidden /> {pending ? "Reading…" : "Check file"}</Button>
          </div>
        </form>
        {state.status === "error" && <Callout tone="danger" className="mt-4">{state.message}</Callout>}
      </SectionCard>

      {state.status === "ready" && (
        <SectionCard title="Check and save" description={`${state.fileName}, sheet ${state.sheet}`}>
          <div className="space-y-4">
            <ul className="grid gap-2 text-sm sm:grid-cols-3">
              <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.matched.length}</b>matched</li>
              <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.unmatched.length}</b>not matched</li>
              <li className="rounded-lg border border-line p-3"><b className="block text-lg">{state.problems.length}</b>skipped</li>
            </ul>
            {state.duplicates > 0 && <Callout tone="warning">{state.duplicates} item{state.duplicates === 1 ? " is" : "s are"} in the file more than once. The later row is used.</Callout>}
            {state.unmatched.length > 0 && (
              <Callout tone="warning" title="Not matched (not saved)">
                <p className="mb-2">Add the item code from the item master, or add the item first, then upload again.</p>
                <ul className="list-disc space-y-1 pl-5">
                  {state.unmatched.slice(0, 50).map((u) => <li key={u.rowNo}>Row {u.rowNo}: {u.code ?? ""}{u.code && u.description ? " · " : ""}{u.description ?? ""}. {u.reason}</li>)}
                </ul>
                {state.unmatched.length > 50 && <p className="mt-1">and {state.unmatched.length - 50} more.</p>}
              </Callout>
            )}
            {state.problems.length > 0 && (
              <details className="text-sm"><summary className="cursor-pointer text-ink-soft">{state.problems.length} rows skipped</summary>
                <ul className="mt-2 list-disc pl-5">{state.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
              </details>
            )}
            {state.matched.length > 0 && (
              <>
                <Table tall>
                  <thead><tr><Th>Row</Th><Th>Item</Th><Th>Matched by</Th><Th className="text-right">Old rate</Th><Th className="text-right">New rate</Th><Th className="text-right">Lead time</Th></tr></thead>
                  <tbody>
                    {(all ? state.matched : state.matched.slice(0, SHOW)).map((m) => (
                      <tr key={m.itemId}>
                        <Td className="tabular-nums">{m.rowNo}</Td>
                        <Td className="max-w-[24rem]"><span className="font-mono text-caption text-ink-faint">{m.code}</span> <span className="line-clamp-2">{m.name}</span></Td>
                        <Td>{m.by === "code" ? "Code" : "Description"}</Td>
                        <Td className="text-right">{m.oldRate != null ? money(m.oldRate) : "-"}</Td>
                        <Td className="text-right font-medium">{money(m.rate)} <span className="text-caption text-ink-faint">/{m.uom}</span></Td>
                        <Td className="text-right">{m.leadTimeDays != null ? `${m.leadTimeDays} d` : "-"}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {!all && state.matched.length > SHOW && <Button type="button" variant="secondary" size="sm" onClick={() => setAll(true)}>Show all {state.matched.length} rows</Button>}
                <form action={apply} className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
                  <input type="hidden" name="rows" value={JSON.stringify(state.matched.map((m) => ({ itemId: m.itemId, rate: m.rate, leadTimeDays: m.leadTimeDays })))} />
                  <input type="hidden" name="fileName" value={state.fileName} />
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="useForQuotes" defaultChecked className="mt-0.5 h-4 w-4 accent-brand-600" />
                    <span>Also use these rates as the latest cost for new quotations</span>
                  </label>
                  <SubmitButton pendingText="Saving…" data-help="vendor-pricelist-save">Save {state.matched.length} rate{state.matched.length === 1 ? "" : "s"}</SubmitButton>
                </form>
              </>
            )}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
