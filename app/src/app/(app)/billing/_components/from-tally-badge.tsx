/** Small "From Tally" marker for records brought in by the one-way Tally sync (source "tally"). Maintainer: Sirah Digital. */
import { Badge } from "@/components/ui";

export function FromTallyBadge({ source, className }: { source: string | null | undefined; className?: string }) {
  if (source !== "tally") return null;
  return <Badge tone="violet" className={className}>From Tally</Badge>;
}
