/** "Refill tracker" card on the invoice page: what the invoice's extinguisher lines did to the customer's register. */
import Link from "@/components/link";
import { FireExtinguisher } from "lucide-react";
import { SectionCard, StatusPill } from "@/components/patterns";
import { fmtDate } from "@/lib/format";
import type { InvoiceRefillUnit } from "@/lib/refill-invoice";

const lnk = "text-brand-700 hover:underline dark:text-brand-300";
const units = (n: number) => `${n} unit${n === 1 ? "" : "s"}`;
const earliest = (list: InvoiceRefillUnit[]) => list.map((u) => u.nextDueDate).sort()[0];

export function RefillTrackerCard({ units: list, hasExtLines, cancelled, fromTally, walkIn, customerEmail, customerId, openRefills }: {
  units: InvoiceRefillUnit[];
  hasExtLines: boolean;
  cancelled: boolean;
  fromTally: boolean;
  walkIn: boolean;
  /** the customer has an e-mail and automatic reminders on */
  customerEmail: boolean;
  customerId: number;
  openRefills: boolean;
}) {
  const refilled = list.filter((u) => u.kind === "refilled");
  const added = list.filter((u) => u.kind === "added");
  const supplied = list.filter((u) => u.kind === "supplied");
  const sum = (l: InvoiceRefillUnit[]) => l.reduce((s, u) => s + u.qty, 0);
  const summary: string[] = [];
  if (refilled.length) summary.push(`${units(sum(refilled))} refilled, next due ${fmtDate(earliest(refilled))}`);
  if (added.length) summary.push(`${units(sum(added))} added and refilled (they were not in the tracker yet), next due ${fmtDate(earliest(added))}`);
  if (supplied.length) summary.push(`${sum(supplied) === 1 ? "1 new unit" : `${sum(supplied)} new units`} added, first refill due ${fmtDate(earliest(supplied))}`);

  return (
    <SectionCard title="Refill tracker" icon={FireExtinguisher} dataHelp="inv-refill-tracker"
      actions={openRefills ? <Link href={`/refills?customerId=${customerId}`} className={`text-sm font-medium ${lnk}`}>All units</Link> : undefined}>
      {list.length === 0 ? (
        <p className="text-sm text-ink-soft">
          {cancelled
            ? "This invoice is cancelled, so its refills and new extinguishers were taken off the refill tracker."
            : fromTally
              ? "This invoice came from Tally, so it did not change the refill tracker. Add the units from the Refill tracker if they need reminders."
              : hasExtLines
                ? "The refill tracker was not updated for this invoice. Add or refill the units from the Refill tracker."
                : null}
        </p>
      ) : (
        <div className="space-y-3 text-sm">
          <ul className="space-y-1 font-medium text-ink">{summary.map((t) => <li key={t}>{t}</li>)}</ul>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {list.map((u, i) => (
              <li key={`${u.assetId}-${i}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
                <span className="min-w-0">
                  {openRefills ? <Link href={`/refills/${u.assetId}`} className={lnk}>{u.qty} × {u.extType}</Link> : <>{u.qty} × {u.extType}</>}
                  {u.location && <span className="block text-caption text-ink-soft">{u.location}</span>}
                </span>
                <span className="flex items-center gap-2 text-caption text-ink-soft">
                  {u.status === "retired" ? <StatusPill status="retired" /> : <>Due {fmtDate(u.nextDueDate)}</>}
                </span>
              </li>
            ))}
          </ul>
          {!cancelled && (
            <p className="text-caption text-ink-soft">
              {walkIn
                ? "Walk-in buyer: reminder e-mails cannot go to them. Sales gets an alert before the due date to call them (name and phone are on the unit)."
                : customerEmail
                  ? "The customer is e-mailed before the due date (45, 30, 15 and 2 days by default, set in Automation) with this invoice number. Sales gets an alert to call, and Home shows refills due in 10 days."
                  : "The customer has no e-mail or automatic reminders are off, so only sales gets an alert before the due date. Home shows refills due in 10 days."}
            </p>
          )}
        </div>
      )}
    </SectionCard>
  );
}
