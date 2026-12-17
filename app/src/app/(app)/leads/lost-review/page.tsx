/** v5: lost leads and quotations waiting for an independent check (coordinator, operations, owner). */
import { lostCategoryLabel } from "@/lib/lost-reasons";
import Link from "@/components/link";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ShieldCheck } from "lucide-react";
import { getDb } from "@/db";
import { customers, leads, quotations, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canVerifyLost, canSeeSellingValues } from "@/lib/rbac";
import { daysBetween, fmtDate, fmtDateTime, money0, todayIST } from "@/lib/format";
import { istDate, telLink } from "@/lib/quotations";
import { Flash } from "@/components/ui";
import { ListPage, Metric, MetricStrip, SectionCard, StatusPill, Tabs, activeTab } from "@/components/patterns";
import { lostVerificationCounts } from "@/lib/control-metrics";
import { LostVerificationBadge, LostVerifyForm } from "../_components/lost-verification";

export const metadata = { title: "Lost verification" };

type Row = {
  kind: "lead" | "quotation"; id: number; number: string; name: string; phone: string | null; reason: string | null; category?: string | null; value: number;
  closedAt: Date | null; owner: string | null; status: string; note: string | null; verifiedBy: string | null; verifiedAt: Date | null;
};

export default async function LostReviewPage({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  const user = await requireUser("leads");
  if (!canVerifyLost(user.role)) redirect("/forbidden"); // sales never verifies (enforced again in verifyLost)
  const sp = await searchParams;
  const tab = activeTab(sp.tab, ["pending", "done"] as const);
  const db = await getDb();
  const today = todayIST();
  const showValue = canSeeSellingValues(user.role);
  const statuses = tab === "pending" ? ["pending"] : ["verified", "exception"];
  const owner = alias(users, "owner");
  const verifier = alias(users, "verifier");

  const [leadRows, quoteRows, counts] = await Promise.all([
    db.select({
      id: leads.id, number: leads.number, name: leads.name, company: leads.company, phone: leads.phone, reason: leads.lostReason, category: leads.lostCategory, value: leads.estValue,
      closedAt: leads.closedAt, owner: owner.name, status: leads.lostVerificationStatus, note: leads.lostVerificationNote, verifiedBy: verifier.name, verifiedAt: leads.lostVerifiedAt,
    }).from(leads).leftJoin(owner, eq(owner.id, leads.ownerId)).leftJoin(verifier, eq(verifier.id, leads.lostVerifiedBy))
      .where(and(eq(leads.status, "lost"), inArray(leads.lostVerificationStatus, statuses))).orderBy(desc(leads.closedAt)).limit(200),
    db.select({
      id: quotations.id, number: quotations.number, name: customers.name, phone: customers.phone, reason: quotations.lostReason, category: quotations.lostCategory, value: quotations.grandTotal,
      closedAt: quotations.closedAt, owner: owner.name, status: quotations.lostVerificationStatus, note: quotations.lostVerificationNote, verifiedBy: verifier.name, verifiedAt: quotations.lostVerifiedAt,
    }).from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId))
      .leftJoin(owner, eq(owner.id, quotations.preparedBy)).leftJoin(verifier, eq(verifier.id, quotations.lostVerifiedBy))
      .where(and(eq(quotations.status, "lost"), inArray(quotations.lostVerificationStatus, statuses))).orderBy(desc(quotations.closedAt)).limit(200),
    lostVerificationCounts(db),
  ]);
  const rows: Row[] = [
    ...quoteRows.map((r) => ({ ...r, kind: "quotation" as const, status: r.status ?? "", value: Number(r.value) || 0 })),
    ...leadRows.map((r) => ({ ...r, kind: "lead" as const, name: r.company ? `${r.name}, ${r.company}` : r.name, status: r.status ?? "", value: Number(r.value) || 0 })),
  ];
  // waiting: oldest loss first; checked: latest decision first
  if (tab === "done") rows.sort((a, b) => (b.verifiedAt?.getTime() ?? 0) - (a.verifiedAt?.getTime() ?? 0));
  else rows.sort((a, b) => (a.closedAt?.getTime() ?? 0) - (b.closedAt?.getTime() ?? 0));
  const back = tab === "pending" ? "/leads/lost-review" : "/leads/lost-review?tab=done";

  return (
    <ListPage
      title="Lost verification"
      subtitle="Every lead or quotation marked lost is checked with the customer by someone other than the salesperson."
      back={{ href: "/leads", label: "Leads" }}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      density={false}
      tabs={<Tabs label="Lost verification" basePath="/leads/lost-review" active={tab} items={[
        { id: "pending", label: "Waiting for a call", count: counts.pending },
        { id: "done", label: "Checked" },
      ]} />}
      stats={
        <MetricStrip className="lg:grid-cols-3">
          <Metric href={"/leads/lost-review"} label="Waiting for a call" value={counts.pending} tone={counts.pending ? "warn" : "good"} hint={counts.oldestDays != null ? `Oldest ${counts.oldestDays} days` : "Nothing waiting"} />
          <Metric href={"/leads/lost-review?tab=done"} label="Verified (90 days)" value={counts.verified} tone="good" />
          <Metric label="Exceptions (90 days)" value={counts.exception} tone={counts.exception ? "bad" : "default"} hint="The owner reviews these" href="/leads/lost-review?tab=done" />
        </MetricStrip>
      }
      isEmpty={rows.length === 0}
      empty={<SectionCard title={tab === "pending" ? "Nothing to verify" : "Nothing checked yet"} icon={ShieldCheck}>
        <p className="text-sm text-ink-soft">{tab === "pending" ? "When sales marks a lead or quotation lost, it appears here for your call." : "Verified losses and exceptions appear here."}</p>
      </SectionCard>}
    >
      <SectionCard title={tab === "pending" ? "Waiting for a call" : "Checked"} count={rows.length} flush>
        <ul className="divide-y divide-line">
          {rows.map((r) => {
            const href = r.kind === "lead" ? `/leads/${r.id}` : `/quotations/${r.id}`;
            const on = r.closedAt ? istDate(r.closedAt) : null;
            const tel = telLink(r.phone);
            return (
              <li key={`${r.kind}-${r.id}`} className="space-y-3 p-4 sm:px-5">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill semantic="neutral" label={r.kind === "lead" ? "Lead" : "Quotation"} noDot />
                      <Link href={href} className="font-semibold text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link>
                      <LostVerificationBadge status={r.status} />
                    </div>
                    <p className="mt-0.5 text-sm text-ink">{r.name}{tel && <> · <a href={tel} className="text-brand-700 hover:underline dark:text-brand-300">{r.phone}</a></>}</p>
                    <p className="text-caption text-ink-soft">Lost reason: {lostCategoryLabel(r.category)}{r.reason ? `: ${r.reason}` : ""}</p>
                  </div>
                  <div className="shrink-0 text-caption text-ink-soft sm:text-right">
                    {showValue && r.value > 0 && <p className="text-sm font-semibold tabular-nums text-ink">{money0(r.value)}</p>}
                    {on && <p>Lost {fmtDate(on)}{tab === "pending" ? ` · ${daysBetween(on, today)} days ago` : ""}</p>}
                    {r.owner && <p>By {r.owner}</p>}
                  </div>
                </div>
                {tab === "pending"
                  ? <LostVerifyForm entity={r.kind} id={r.id} back={back} idPrefix={`lv-${r.kind}-${r.id}`} />
                  : (
                    <div className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
                      {r.note && <p className="whitespace-pre-line text-ink">{r.note}</p>}
                      <p className="text-caption text-ink-soft">{r.verifiedBy ?? "Someone"}{r.verifiedAt ? `, ${fmtDateTime(r.verifiedAt)}` : ""}</p>
                    </div>
                  )}
              </li>
            );
          })}
        </ul>
      </SectionCard>
    </ListPage>
  );
}

