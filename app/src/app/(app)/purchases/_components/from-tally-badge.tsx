/**
 * "From Tally" marker for bills, debit notes and credit notes brought in by the one-way Tally sync (source "tally").
 * Such records are read-only in the CRM. Used by the purchases and returns pages. Maintainer: Sirah Digital.
 */
import { Badge } from "@/components/ui";

export function FromTallyBadge({ source, className }: { source?: string | null; className?: string }) {
  if (source !== "tally") return null;
  return (
    <span title="Brought in from Tally. Change it in Tally; the CRM copy updates on the next sync" className={className}>
      <Badge tone="blue">From Tally</Badge>
    </span>
  );
}
