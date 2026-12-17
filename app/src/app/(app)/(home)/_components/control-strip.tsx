/**
 * v5 owner / operations control strip on Home (Quotation Reference Pack, "Management dashboard"): conversion,
 * average discount, pending approvals, losses waiting for verification, follow-ups due or overdue, and conversion
 * by salesperson. Loads its own data. Quoted margin only for roles that may see buying cost.
 */
import { Gauge, PhoneCall, Percent, ShieldCheck, Stamp, Target } from "lucide-react";
import type { DB } from "@/db";
import type { Role } from "@/lib/constants";
import { controlMetrics, type SalespersonRow } from "@/lib/control-metrics";
import { moneyShort, pct, todayIST } from "@/lib/format";
import { canSeeBuyingCost, canSeeSellingValues, hrefIfReadable, type Who } from "@/lib/rbac";
import { CardLink } from "@/components/ui";
import { Metric, MetricStrip, ResponsiveTable, SectionCard, type Column } from "@/components/patterns";

/** Who sees the strip: the owner and operations. */
export const showControlStrip = (role: Role) => role === "admin" || role === "operations";

export async function ControlStrip({ db, role, user }: { db: DB; role: Role; user: Who }) {
  const to = (href: string) => hrefIfReadable(user, href);
  if (!showControlStrip(role)) return null;
  const showCost = canSeeBuyingCost(role);
  const showValue = canSeeSellingValues(role);
  const m = await controlMetrics(db, { today: todayIST(), showCost });
  const fuLate = m.followUpsOverdue + m.slotsOverdue;
  const fuDue = m.followUpsDue + m.slotsDue;

  const cols: Column<SalespersonRow>[] = [
    { key: "name", header: "Salesperson", card: "title", cell: (r) => <span className="font-medium text-ink">{r.name}</span> },
    { key: "leads", header: "Leads won / lost", label: "Leads", align: "right", cell: (r) => `${r.leadsWon} / ${r.leadsLost}` },
    { key: "quotes", header: "Quotes won / lost", label: "Quotes", align: "right", cell: (r) => `${r.quotesWon} / ${r.quotesLost}` },
    { key: "conv", header: "Conversion", align: "right", card: "badge", cell: (r) => (r.conversion == null ? <span className="text-ink-faint">No closes</span> : pct(r.conversion, 0)) },
    ...(showValue ? [{ key: "open", header: "Open value", label: "Open value", align: "right" as const, cell: (r: SalespersonRow) => (r.openValue ? moneyShort(r.openValue) : "-") }] : []),
  ];

  return (
    <section aria-labelledby="kpi-control" data-help="home-group-control" className="space-y-3">
      <h2 id="kpi-control" className="text-overline uppercase text-ink-soft">Control (last 90 days)</h2>
      <MetricStrip className="lg:grid-cols-5">
        <Metric label="Conversion" icon={Target} value={m.conversion == null ? "-" : pct(m.conversion, 0)}
          hint={`${m.won} won · ${m.lost} lost${showValue ? ` · ${moneyShort(m.openValue)} open` : ""}`} href={to("/quotations?status=won")} />
        <Metric label="Average discount" icon={Percent} value={m.avgDiscount == null ? "-" : pct(m.avgDiscount, 1)}
          hint={m.sent ? `${m.discounted} of ${m.sent} sent quotes discounted` : "No quotes sent"}
          tone={m.avgDiscount != null && m.avgDiscount > 4 ? "warn" : "default"} href={to("/quotations?status=sent")} />
        <Metric label="Pending approvals" icon={Stamp} value={m.pendingApprovals} tone={m.pendingApprovals ? "warn" : "good"} href={to("/quotations?approval=pending")}
          hint={`${m.quoteApprovals} quotes · ${m.discountRequests} discount requests`} />
        <Metric label="Lost, not verified" icon={ShieldCheck} value={m.lostVerification.pending} tone={m.lostVerification.pending ? "warn" : "good"} href={to("/leads/lost-review")}
          hint={m.lostVerification.exception ? `${m.lostVerification.exception} exceptions to review` : m.lostVerification.oldestDays != null ? `Oldest ${m.lostVerification.oldestDays} days` : "Nothing waiting"} />
        <Metric label="Follow-ups late" icon={PhoneCall} value={fuLate} tone={fuLate ? "bad" : fuDue ? "warn" : "good"} href={to("/follow-ups?bucket=overdue")}
          hint={`${fuDue} due today · ${m.slotsOverdue} coordinator calls late`} />
      </MetricStrip>
      {(m.bySalesperson.length > 0 || m.quotedMargin != null) && (
        <SectionCard title="Conversion by salesperson" icon={Gauge} flush
          description={showCost && m.quotedMargin != null ? `Quoted margin on quotations won: ${pct(m.quotedMargin, 1)}` : "Leads and quotations closed in the last 90 days"}
          actions={to("/leads?tab=pipeline") && <CardLink href="/leads?tab=pipeline">Pipeline</CardLink>}
          empty={m.bySalesperson.length === 0 && "No closed leads or quotations in the last 90 days."}>
          <ResponsiveTable flush rows={m.bySalesperson} columns={cols} rowKey={(r) => r.userId} caption="Conversion by salesperson" />
        </SectionCard>
      )}
    </section>
  );
}
