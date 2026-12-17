/** Fitting progress per order line, with the engineer's update form (v6). No prices. Server component. */
import Link from "@/components/link";
import { HardHat } from "lucide-react";
import { Callout, ProgressBar, SectionCard } from "@/components/patterns";
import { Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { fmtDate, qty } from "@/lib/format";
import type { FittingRow } from "../_lib/fitting";
import { saveFitting } from "../fitting-actions";

const link = "font-medium text-brand-700 hover:underline dark:text-brand-300";

export function FittingCard({ projectId, lines, overall, canEdit, canOpenOrders, today }: {
  projectId: number; lines: FittingRow[]; overall: number; canEdit: boolean; canOpenOrders: boolean; today: string;
}) {
  const over = lines.filter((l) => l.warning);
  return (
    <div data-help="project-fitting" className="space-y-4">
      {over.length > 0 && (
        <Callout tone="warning" title={`${over.length} line${over.length === 1 ? "" : "s"} fitted over the ordered quantity`}>
          Check the quantity, or raise an additional quote for the extra work.
        </Callout>
      )}
      <SectionCard title="Fitting at site" icon={HardHat} count={lines.length}
        description="Quantity fitted to date on each order line. The engineer updates it after each day's work."
        empty={lines.length === 0 && "No order lines yet. Fitting starts once the won quotation has an order on this project."}>
        {lines.length > 0 && (
          <div className="space-y-4">
            <ProgressBar value={overall} label="Overall fitting progress" caption={`Overall ${overall}% (average of the lines)`} />
            <form action={saveFitting} className="space-y-3">
              <input type="hidden" name="projectId" value={projectId} />
              {canEdit && (
                <Field label="Fitting date" className="max-w-48">
                  <Input name="date" type="date" max={today} defaultValue={today} required />
                </Field>
              )}
              <ul className="divide-y divide-line rounded-xl border border-line">
                {lines.map((l) => (
                  <li key={l.lineId} className="grid gap-2 p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-ink">{l.description}</p>
                      <p className="text-caption text-ink-soft">
                        {canOpenOrders ? <Link href={`/orders/${l.orderId}`} className={link}>{l.orderNumber}</Link> : l.orderNumber}
                        {" · "}Ordered {qty(l.qty)} {l.uom} · Fitted {qty(l.fittedQty)} {l.uom}
                        {l.lastDate && <> · last {fmtDate(l.lastDate)}{l.lastBy ? ` by ${l.lastBy}` : ""}{l.lastRemarks ? `: ${l.lastRemarks}` : ""}</>}
                      </p>
                      <ProgressBar value={l.pct} label={`${l.description} fitted`} size="sm" />
                      {l.warning && <p className="text-caption text-warning">{l.warning}</p>}
                    </div>
                    {canEdit && (
                      <div className="flex gap-2 sm:w-80">
                        <Input name={`fit_${l.lineId}`} type="number" min={0} step="any" inputMode="decimal" defaultValue={l.fittedQty}
                          aria-label={`Fitted to date: ${l.description}`} className="w-28" />
                        <Input name={`remarks_${l.lineId}`} maxLength={500} placeholder="Remarks" aria-label={`Remarks: ${l.description}`} className="flex-1" />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {canEdit && (
                <div className="flex justify-end">
                  <SubmitButton pendingText="Saving…" data-help="project-fitting-save">Save fitting</SubmitButton>
                </div>
              )}
            </form>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
