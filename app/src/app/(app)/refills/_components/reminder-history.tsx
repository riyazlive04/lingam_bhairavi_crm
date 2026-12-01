/**
 * Table of customer refill / HPT reminders sent by the Refill & HPT Reminder Agent (server-safe).
 * Maintainer: Sirah Digital.
 */
import Link from "next/link";
import { fmtDate, fmtDateTime } from "@/lib/format";
import type { ReminderHistoryRow } from "@/lib/refills";
import { EXPIRED_STAGE, KIND_LABEL, stageLabel } from "@/lib/agents/refill-ladder";
import { ResponsiveTable, StatusPill, type Column, type StatusSemantic } from "@/components/patterns";

const EMAIL_PILL: Record<string, { semantic: StatusSemantic; label: string }> = {
  sent: { semantic: "success", label: "Emailed" },
  logged: { semantic: "progress", label: "Saved, not sent" },
  queued: { semantic: "warning", label: "Sending" },
  failed: { semantic: "danger", label: "Email failed" },
};

export function ReminderHistoryTable({ rows, showCustomer = true, flush = true, caption = "Refill reminders sent" }: {
  rows: ReminderHistoryRow[]; showCustomer?: boolean; flush?: boolean; caption?: string;
}) {
  const cols: Column<ReminderHistoryRow>[] = [
    { key: "when", header: "Sent on", card: "subtitle", nowrap: true, cell: (r) => fmtDateTime(r.sentAt) },
    ...(showCustomer
      ? [{ key: "customer", header: "Customer", card: "title", cell: (r: ReminderHistoryRow) => (
        <Link href={`/refills?customerId=${r.customerId}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{r.customerName}</Link>
      ) } satisfies Column<ReminderHistoryRow>]
      : []),
    { key: "stage", header: "Reminder", card: showCustomer ? undefined : "title", nowrap: true,
      cell: (r) => <StatusPill semantic={r.stage === EXPIRED_STAGE ? "danger" : "info"} label={stageLabel(r.stage)} noDot /> },
    { key: "kind", header: "For", nowrap: true, cell: (r) => KIND_LABEL[r.kind] },
    { key: "due", header: "Due date", nowrap: true, cell: (r) => fmtDate(r.dueDate) },
    { key: "units", header: "Units", align: "right", cell: (r) => r.units },
    { key: "email", header: "Email", card: "badge", cell: (r) => {
      if (!r.emailStatus) return <StatusPill semantic="neutral" label="Not emailed" />;
      const p = EMAIL_PILL[r.emailStatus] ?? { semantic: "neutral" as const, label: r.emailStatus };
      return <StatusPill semantic={p.semantic} label={p.label} />;
    } },
    { key: "to", header: "Sent to", priority: 3, className: "text-ink-soft", cell: (r) => r.emailTo ?? "-" },
  ];
  return <ResponsiveTable flush={flush} rows={rows} columns={cols} rowKey={(r) => r.id} caption={caption} />;
}
