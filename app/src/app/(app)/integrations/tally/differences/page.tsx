/**
 * Differences to review: customers, vendors and stock items whose Tally copy differs from the CRM copy.
 * The one-way sync never overwrites a filled CRM field; it lists the difference here and the owner chooses
 * "Use Tally" or "Keep CRM". Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { ArrowLeftRight, Boxes, Building2, CheckCircle2, Truck } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { fmtDateTime } from "@/lib/format";
import { DIFF_ENTITY_LABEL, listOpenDiffs, type DiffEntity, type DiffGroup } from "@/lib/tally/pull/diffs";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, Flash, LinkButton } from "@/components/ui";
import { Callout, ListPage, Metric, MetricStrip, SectionCard, StatusPill } from "@/components/patterns";
import { SelectAll } from "@/app/(app)/expenses/_components/select-all";
import { applyTallySelectedAction, applyTallyValueAction, keepCrmValueAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Differences to review" };

const ICON: Record<DiffEntity, typeof Building2> = { customer: Building2, vendor: Truck, item: Boxes };

function Value({ label, value, tone }: { label: string; value: string | null; tone: "crm" | "tally" }) {
  return (
    <div className={tone === "tally"
      ? "min-w-0 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 dark:border-brand-800 dark:bg-brand-950/40"
      : "min-w-0 rounded-lg border border-line bg-surface-2 px-3 py-2"}>
      <p className="text-caption text-ink-soft">{label}</p>
      <p className="mt-0.5 whitespace-pre-line break-words text-sm text-ink">{value ?? <span className="text-ink-faint">Blank</span>}</p>
    </div>
  );
}

function RecordTitle({ g }: { g: DiffGroup }) {
  return g.href
    ? <Link href={g.href} className="text-brand-700 hover:underline dark:text-brand-300">{g.recordName}</Link>
    : <span>{g.recordName}</span>;
}

export default async function TallyDifferencesPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("integrations");
  const sp = await searchParams;
  const write = canWrite(user.role, "integrations");
  const db = await getDb();
  const groups = await listOpenDiffs(db);
  const total = groups.reduce((s, g) => s + g.rows.length, 0);
  const recordsOf = (t: DiffEntity) => groups.filter((g) => g.entityType === t).length;

  return (
    <ListPage
      title="Differences to review"
      subtitle="Customers, vendors and stock items where Tally and the CRM do not agree. Nothing changes until you choose."
      back={{ href: "/integrations/tally", label: "Tally sync" }}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          <Callout tone="info" title="How this works">
            Every sync brings customers, vendors and stock items in from Tally. Blank CRM fields are filled in from Tally
            automatically. When both have a value and they differ, the CRM value is kept and the difference is listed here.
            <strong className="font-medium text-ink"> Use Tally</strong> copies the Tally value into the CRM.
            <strong className="font-medium text-ink"> Keep CRM</strong> leaves the CRM as it is; the same Tally value is not
            listed again, a new one is. The CRM never changes Tally: to correct Tally, edit the ledger or stock item there.
          </Callout>
        </>
      }
      stats={total > 0 ? (
        <MetricStrip>
          <Metric label="Differences" value={total} tone="warn" hint="Waiting for a choice" />
          <Metric label="Customers" value={recordsOf("customer")} hint="With a difference" />
          <Metric label="Vendors" value={recordsOf("vendor")} hint="With a difference" />
          <Metric label="Stock items" value={recordsOf("item")} hint="With a difference" />
        </MetricStrip>
      ) : undefined}
      isEmpty={total === 0}
      empty={
        <EmptyState icon={CheckCircle2} title="Nothing to review"
          action={<LinkButton href="/integrations/tally" variant="secondary">Back to Tally sync</LinkButton>}>
          The CRM copies of your customers, vendors and stock items match Tally. New differences appear here after a sync.
        </EmptyState>
      }
      density={false}
      resultSummary={`${total} ${total === 1 ? "difference" : "differences"} in ${groups.length} ${groups.length === 1 ? "record" : "records"}`}
    >
      <form className="space-y-3">
        {write && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-2.5 sm:px-5">
            <label className="flex min-h-9 items-center gap-2 text-sm font-medium text-ink-soft">
              <SelectAll label="Select every difference" /> Select all
            </label>
            <SubmitButton size="sm" variant="secondary" formAction={applyTallySelectedAction} pendingText="Copying…" className="ml-auto"
              confirm="Copy the Tally value into the CRM for every ticked difference?" data-opt-remove-checked="">
              <ArrowLeftRight className="icon-sm" aria-hidden /> Use Tally for selected
            </SubmitButton>
          </div>
        )}
        {groups.map((g) => (
          <SectionCard
            key={g.key}
            icon={ICON[g.entityType]}
            title={<RecordTitle g={g} />}
            count={g.rows.length}
            description={[
              DIFF_ENTITY_LABEL[g.entityType],
              g.tallyName && g.tallyName.trim().toLowerCase() !== g.recordName.trim().toLowerCase() ? `called “${g.tallyName}” in Tally` : null,
              g.exists ? null : "no longer in the CRM",
            ].filter(Boolean).join(" · ")}
            flush
          >
            <ul className="divide-y divide-line">
              {g.rows.map((r) => (
                <li key={r.id} data-opt-row="" className="px-4 py-3 sm:px-5">
                  <div className="flex gap-3">
                    {write && g.exists && (
                      <label className="-m-1.5 grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted">
                        <input type="checkbox" name="ids" value={r.id} aria-label={`Select: ${r.label} of ${g.recordName}`} className="h-4 w-4 accent-brand-600" />
                      </label>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-ink">{r.label}</p>
                        {r.matchesNow && <StatusPill semantic="success" label="Matches now" />}
                      </div>
                      <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                        <Value label="In the CRM" value={r.crmValue} tone="crm" />
                        <Value label="In Tally" value={r.tallyValue} tone="tally" />
                      </div>
                      {r.matchesNow && (
                        <p className="mt-1.5 text-caption text-ink-soft">The CRM was changed by hand and now agrees with Tally. The next sync clears this line.</p>
                      )}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {write && g.exists && (
                          <>
                            <SubmitButton size="sm" formAction={applyTallyValueAction.bind(null, r.id)} pendingText="Copying…" data-opt-remove="">
                              Use Tally
                            </SubmitButton>
                            <SubmitButton size="sm" variant="ghost" formAction={keepCrmValueAction.bind(null, r.id)} pendingText="Saving…" data-opt-remove="">
                              Keep CRM
                            </SubmitButton>
                          </>
                        )}
                        <span className="ml-auto text-caption text-ink-faint">First seen {fmtDateTime(r.firstSeenAt)}</span>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </SectionCard>
        ))}
      </form>
    </ListPage>
  );
}
