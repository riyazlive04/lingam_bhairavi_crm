/**
 * Tally sync (one-way, Tally → CRM, decided 16 Dec 2026): connection, preview, sync now, run history with per-record
 * notes, links to the differences and unlinked invoices to review, reconciliation, settings and the setup guide.
 * The CRM only reads from Tally; nothing on this page can write into Tally.
 * Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { eq } from "drizzle-orm";
import {
  BookOpen, Cable, Clock3, Eye, GitCompareArrows, History, PlugZap, RefreshCw, RotateCcw, Scale, Settings2, ShieldCheck, Unlink,
} from "lucide-react";
import { getDb } from "@/db";
import { customers, tallyLinks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { customerOutstanding } from "@/lib/billing";
import { fmtDate, fmtDateTime, money, round2 } from "@/lib/format";
import { PULL_KEYS, loadTallyConfig, maskSecret, type PullKey } from "@/lib/tally/config";
import { openDiffCount, unlinkedInvoiceCount } from "@/lib/tally/pull/review";
import { loadPullState } from "@/lib/tally/pull/state";
import { PULL_DOC_LABEL, type PullCounts, type PullDocKey } from "@/lib/tally/pull/types";
import { ENTITY_LABEL, entityHref, latestPreview, recentRuns, type PlannedRecord, type SyncCounts, type SyncRecordError } from "@/lib/tally/sync";
import { SubmitButton } from "@/components/submit-button";
import { Field, Flash, Input, PageHeader, Select } from "@/components/ui";
import {
  Callout, ConfirmButton, FormFooter, FormSection, KeyValueGrid, Metric, MetricStrip, ResponsiveTable, SectionCard, StatusPill, Tabs, activeTab,
  type Column, type StatusSemantic,
} from "@/components/patterns";
import { previewTallySyncAction, readEverythingAgainAction, saveTallySettingsAction, syncTallyNowAction, testTallyConnectionAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tally sync" };

const TABS = ["overview", "settings", "connect"] as const;
const DIFFERENCES_HREF = "/integrations/tally/differences";
const UNLINKED_HREF = "/integrations/tally/unlinked";

const triggerLabel = (t: string) => (t === "cron" ? "Daily full check" : t === "schedule" ? "Every 30 minutes" : t === "preview" ? "Preview" : "Run by hand");
const scopeLabel = (s: unknown) => (s === "full" ? "Full check" : s === "changes" ? "Changes since last run" : null);

/** The 9 "Bring in from Tally" switches, in the order the sync runs them. */
const PULL_SWITCHES: Record<PullKey, { label: string; hint: string }> = {
  parties: { label: "Customers and vendors", hint: "Sundry Debtors and Sundry Creditors. New ones are added; differences are listed for review." },
  items: { label: "Stock items", hint: "Name, HSN, unit and GST rate. New items are added; differences are listed for review." },
  salesInvoices: { label: "Sales invoices", hint: "Made in Tally. Edits and cancellations in Tally update the CRM copy." },
  receipts: { label: "Receipts", hint: "Marks a CRM invoice paid when its number is in the bill reference or narration." },
  purchases: { label: "Purchase bills", hint: "Vendor bills entered in Tally." },
  payments: { label: "Vendor payments", hint: "Payments to vendors entered in Tally." },
  creditNotes: { label: "Credit notes", hint: "Customer returns and rate corrections made in Tally." },
  debitNotes: { label: "Debit notes", hint: "Returns to vendors made in Tally." },
  stock: { label: "Stock levels", hint: "Closing stock of each item in Tally sets the CRM stock on hand." },
};

/** Preview pill per planned action. create / alter only appear in previews from the old sending era. */
const PLAN_PILL: Record<PlannedRecord["action"], { s: StatusSemantic; l: string }> = {
  pull_create: { s: "progress", l: "Would add" },
  pull_update: { s: "warning", l: "Would change" },
  pull_cancel: { s: "danger", l: "Would cancel" },
  flag: { s: "info", l: "Would list for review" },
  apply_receipt: { s: "success", l: "Receipt from Tally" },
  create: { s: "neutral", l: "Old sending plan" },
  alter: { s: "neutral", l: "Old sending plan" },
};

const DOC_ORDER: PullDocKey[] = ["customers", "vendors", "items", "salesInvoices", "creditNotes", "purchases", "debitNotes", "payments", "stock"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const docTotal = (c: Partial<SyncCounts>, f: keyof PullCounts) => Object.values(c.pulledDocs ?? {}).reduce((s, n) => s + Number(n?.[f] ?? 0), 0);
/** records a run added, changed or cancelled in the CRM (receipts not included) */
const changedTotal = (c: Partial<SyncCounts>) => docTotal(c, "created") + docTotal(c, "updated") + docTotal(c, "cancelled");
/** old push-era runs only */
const pushedTotal = (c: Partial<SyncCounts>) => Object.values(c.pushed ?? {}).reduce((s, n) => s + Number(n || 0), 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One line per document type: "Sales invoices: 3 new, 1 changed, 12 unchanged". */
function docLines(c: Partial<SyncCounts>, preview: boolean): { key: PullDocKey; label: string; text: string }[] {
  const out: { key: PullDocKey; label: string; text: string }[] = [];
  for (const key of DOC_ORDER) {
    const n = c.pulledDocs?.[key];
    if (!n) continue;
    const bits = [
      n.created ? `${n.created} ${preview ? "to add" : "new"}` : "",
      n.updated ? `${n.updated} ${preview ? "to change" : "changed"}` : "",
      n.cancelled ? `${n.cancelled} ${preview ? "to cancel" : "cancelled"}` : "",
      n.unchanged ? `${n.unchanged} unchanged` : "",
      n.flagged ? `${n.flagged} flagged for review` : "",
      n.unlinked ? `${n.unlinked} not linked to an order` : "",
      n.failed ? `${n.failed} failed` : "",
    ].filter(Boolean);
    if (!bits.length && !n.read) continue;
    out.push({ key, label: cap(PULL_DOC_LABEL[key]), text: bits.length ? bits.join(", ") : `${n.read} read` });
  }
  return out;
}

function DocCounts({ c, preview = false, receipts = true }: { c: Partial<SyncCounts>; preview?: boolean; receipts?: boolean }) {
  const rows = docLines(c, preview);
  const p = c.pulled;
  const rc = receipts && p && (p.receipts || p.applied || p.unmatched || p.alreadyIn)
    ? [
      p.applied ? `${p.applied} ${preview ? "to apply" : "applied"}${p.amount ? ` (${money(p.amount)})` : ""}` : "",
      p.alreadyIn ? `${p.alreadyIn} already in` : "",
      p.unmatched ? `${p.unmatched} not matched` : "",
    ].filter(Boolean).join(", ") || `${p.receipts} read`
    : null;
  if (!rows.length && !rc) return null;
  return (
    <ul className="mt-1.5 grid gap-x-6 gap-y-0.5 text-caption text-ink-soft sm:grid-cols-2">
      {rows.map((r) => <li key={r.key}><span className="font-medium text-ink">{r.label}:</span> {r.text}</li>)}
      {rc && <li><span className="font-medium text-ink">Receipts:</span> {rc}</li>}
    </ul>
  );
}

function Check({ name, label, checked, hint, help, asSwitch }: { name: string; label: string; checked: boolean; hint?: string; help?: string; asSwitch?: boolean }) {
  return (
    <label className="flex min-h-9 items-start gap-2.5 text-sm text-ink" data-help={help}>
      <input type="checkbox" name={name} defaultChecked={checked} role={asSwitch ? "switch" : undefined} className="mt-0.5 h-4 w-4 accent-brand-600" />
      <span>{label}{hint && <span className="block text-caption text-ink-soft">{hint}</span>}</span>
    </label>
  );
}

function RecordNotes({ errs, inset }: { errs: SyncRecordError[]; inset: string }) {
  return (
    <ul className="divide-y divide-line border-t border-line">
      {errs.map((e, k) => {
        const href = entityHref(e.entityType, e.entityId);
        return (
          <li key={k} className={`flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-start sm:gap-3 ${inset}`}>
            <span className="shrink-0"><StatusPill semantic={e.level === "warning" ? "warning" : "danger"} label={e.level === "warning" ? "Note" : "Error"} /></span>
            <span className="min-w-0">
              <span className="font-medium text-ink">{ENTITY_LABEL[e.entityType] ?? e.entityType}: </span>
              {href ? <Link href={href} className="text-brand-700 hover:underline dark:text-brand-300">{e.label}</Link> : <span className="text-ink">{e.label}</span>}
              <span className="block text-ink-soft">{e.message}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

type ReconRow = { key: string; customerId: number | null; name: string; crm: number | null; tally: number | null; diff: number };

export default async function TallyPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; tab?: string }> }) {
  const user = await requireUser("integrations");
  const sp = await searchParams;
  const tab = activeTab(sp.tab, TABS);
  const write = canWrite(user.role, "integrations");
  const admin = user.role === "admin";
  const db = await getDb();
  const [cfg, runs, preview, diffCount, unlinkedCount, pullState] = await Promise.all([
    loadTallyConfig(db), recentRuns(db, 20), latestPreview(db), openDiffCount(db), unlinkedInvoiceCount(db), loadPullState(db),
  ]);
  const pv = (preview?.counts ?? {}) as Partial<SyncCounts>;
  const pvPlan = (Array.isArray(pv.plan) ? pv.plan : []) as PlannedRecord[];
  const pvErrors = (Array.isArray(preview?.errors) ? preview.errors : []) as SyncRecordError[];
  const pvScope = scopeLabel(pv.scope);
  const pvHasCounts = docLines(pv, true).length > 0 || !!pv.pulled?.receipts;
  const last = runs[0];
  const lastScheduled = runs.find((r) => r.trigger === "schedule");
  // a preview is out of date once a real run has happened after it
  const pvStale = !!preview && !!last && new Date(last.startedAt) > new Date(preview.startedAt);
  const lastCounts = (last?.counts ?? {}) as Partial<SyncCounts>;
  const balRun = runs.find((r) => (r.counts as Partial<SyncCounts>)?.balances);
  const balances = (balRun?.counts as Partial<SyncCounts> | undefined)?.balances ?? null;
  const pulledKinds = PULL_KEYS.filter((k) => cfg.pull[k]);

  // ---------------------------------------------------------- reconciliation: CRM outstanding now vs Tally balance at the last sync
  let recon: ReconRow[] = [];
  if (tab === "overview" && balances) {
    const [outs, links, custs] = await Promise.all([
      customerOutstanding(db),
      db.select({ id: tallyLinks.entityId, name: tallyLinks.tallyName }).from(tallyLinks).where(eq(tallyLinks.entityType, "customer")),
      db.select({ id: customers.id, name: customers.name }).from(customers),
    ]);
    const ledgerOf = new Map<number, string>(custs.map((c) => [c.id, c.name]));
    for (const l of links) if (l.name) ledgerOf.set(l.id, l.name);
    const byLedger = new Map(custs.map((c) => [(ledgerOf.get(c.id) ?? c.name).trim().toLowerCase(), c]));
    const tallyBy = new Map(balances.rows.map((b) => [b.ledger.trim().toLowerCase(), b]));
    const seen = new Set<string>();
    for (const o of outs) {
      const key = (ledgerOf.get(o.partyId) ?? o.name).trim().toLowerCase();
      const t = tallyBy.get(key);
      seen.add(key);
      const tallyDue = t ? round2(-t.closing) : null;
      recon.push({ key, customerId: o.partyId, name: o.name, crm: o.netDue, tally: tallyDue, diff: round2(o.netDue - (tallyDue ?? 0)) });
    }
    for (const [key, t] of tallyBy) {
      if (seen.has(key) || Math.abs(t.closing) < 0.005) continue;
      const c = byLedger.get(key);
      recon.push({ key, customerId: c?.id ?? null, name: c?.name ?? t.ledger, crm: c ? 0 : null, tally: round2(-t.closing), diff: round2(0 + t.closing) });
    }
    recon = recon.filter((r) => Math.abs(r.crm ?? 0) > 0.005 || Math.abs(r.tally ?? 0) > 0.005)
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.name.localeCompare(b.name));
  }
  const diffs = recon.filter((r) => Math.abs(r.diff) >= 1).length;

  const reconCols: Column<ReconRow>[] = [
    { key: "name", header: "Customer", card: "title", cell: (r) => r.customerId
      ? <Link href={`/customers/${r.customerId}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{r.name}</Link>
      : <span className="font-medium text-ink">{r.name}</span> },
    { key: "crm", header: "CRM outstanding", align: "right", nowrap: true, cell: (r) => (r.crm == null ? <span className="text-ink-faint">Not in CRM</span> : money(r.crm)) },
    { key: "tally", header: "Tally balance", align: "right", nowrap: true, cell: (r) => (r.tally == null ? <span className="text-ink-faint">Not in Tally</span> : money(r.tally)) },
    { key: "diff", header: "Difference", align: "right", card: "amount", nowrap: true,
      cell: (r) => <span className={Math.abs(r.diff) >= 1 ? "font-semibold text-danger" : "text-ink-soft"}>{money(r.diff)}</span> },
    { key: "state", header: "Check", card: "badge", cell: (r) => (Math.abs(r.diff) >= 1 ? <StatusPill semantic="danger" label="Differs" /> : <StatusPill semantic="success" label="Matches" />) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tally sync"
        subtitle="Brings customers, vendors, stock items, invoices, bills, receipts, payments, returns and stock levels in from Tally every 30 minutes."
        actions={write ? (
          <div className="flex flex-wrap gap-2">
            <form action={previewTallySyncAction}>
              <SubmitButton data-help="tally-preview" variant="secondary" pendingText="Checking…"><Eye className="icon-sm" aria-hidden /> Preview sync</SubmitButton>
            </form>
            {cfg.enabled && (
              <form action={syncTallyNowAction}>
                <SubmitButton data-help="tally-sync-now" pendingText="Syncing…"><RefreshCw className="icon-sm" aria-hidden /> Sync now</SubmitButton>
              </form>
            )}
          </div>
        ) : null}
      />
      <Flash ok={sp.ok} err={sp.err} />
      <div data-help="tally-one-way">
        <Callout tone="info" icon={ShieldCheck} title="One-way sync: the CRM reads from Tally and never writes into it.">
          Invoices, bills, receipts, payments and returns are made in Tally. The CRM reads them every 30 minutes from 9 AM to 8 PM,
          does a full check every morning at 8 AM, and reads again whenever you press Sync now. Records that came from Tally are read-only in the CRM.
        </Callout>
      </div>
      {cfg.mode === "demo" && (
        <Callout tone="info" title="Demo mode: a practice Tally is used">
          The CRM reads sample data from a built-in practice Tally, so you can try everything. Your real books are not involved. Switch to live mode in Settings once your IT person has opened the Tally connection.
        </Callout>
      )}
      {!cfg.enabled && (
        <Callout tone="warning" title="Tally sync is turned off">
          {write ? "Turn it on in Settings. The 30-minute and daily runs happen only while it is on." : "Ask the admin or accounts team to turn it on."}
        </Callout>
      )}

      <Tabs basePath="/integrations/tally" params={{}} active={tab} items={[
        { id: "overview", label: "Overview", alert: last?.status === "partial" || last?.status === "error" || diffCount > 0 },
        { id: "settings", label: "Settings" },
        { id: "connect", label: "How to connect" },
      ]} />

      {tab === "overview" && (
        <>
          <div data-help="tally-metrics"><MetricStrip>
            <Metric label="Last sync" value={<span className="text-base leading-8">{last ? fmtDateTime(last.startedAt) : "Never"}</span>} hint={last ? triggerLabel(last.trigger) : "Every 30 minutes, 9 AM to 8 PM"} />
            <Metric label="Changes in last run" value={changedTotal(lastCounts)} hint={`${docTotal(lastCounts, "unchanged")} unchanged`} />
            <Metric label="Receipts from Tally" value={lastCounts.pulled?.applied ?? 0} hint={lastCounts.pulled?.amount ? money(lastCounts.pulled.amount) : "In the last run"} />
            <Metric label="Balance differences" value={balances ? diffs : "-"} tone={balances ? (diffs ? "warn" : "good") : "default"} hint={balances ? "Customers that differ" : "After the first sync"} />
          </MetricStrip></div>

          <div className="grid gap-3 sm:grid-cols-2" data-help="tally-review">
            <Metric label="Differences to review" value={diffCount} icon={GitCompareArrows} href={DIFFERENCES_HREF}
              tone={diffCount ? "warn" : "good"} hint={diffCount ? "Tally and the CRM disagree on a name, GSTIN, address or similar. Choose which to keep" : "Tally and the CRM agree"} />
            <Metric label="Invoices not linked to an order" value={unlinkedCount} icon={Unlink} href={UNLINKED_HREF}
              tone={unlinkedCount ? "warn" : "good"} hint={unlinkedCount ? "Made in Tally. Link each one to its CRM order" : "Every invoice from Tally is linked"} />
          </div>

          <SectionCard title="Connection" icon={Cable} dataHelp="tally-connection"
            actions={<StatusPill semantic={cfg.enabled ? "success" : "neutral"} label={cfg.enabled ? "On" : "Off"} />}>
            <KeyValueGrid columns={3} items={[
              { label: "Mode", value: cfg.mode === "demo" ? "Demo (practice Tally)" : "Live" },
              { label: "Tally address", value: cfg.mode === "demo" ? "Built in" : (cfg.url || "Not set") },
              { label: "Company in Tally", value: cfg.company || "Not set" },
              { label: "Reads documents dated from", value: fmtDate(cfg.startDate) },
              { label: "Brings in", value: pulledKinds.length === PULL_KEYS.length ? "Everything (all 9 kinds)" : pulledKinds.length ? `${pulledKinds.length} of 9 kinds` : "Nothing (all switched off)",
                hint: pulledKinds.length && pulledKinds.length < PULL_KEYS.length ? pulledKinds.map((k) => PULL_SWITCHES[k].label).join(", ") : undefined },
              { label: "Last full check", value: pullState.lastFullAt ? fmtDateTime(pullState.lastFullAt) : "Not yet. The next run reads everything" },
              { label: "Last run", value: last ? <span className="inline-flex flex-wrap items-center gap-2"><StatusPill status={last.status} /> {fmtDateTime(last.startedAt)}</span> : "Never" },
            ]} />
            {lastScheduled && (
              <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-soft" data-help="tally-schedule">
                <Clock3 className="icon-xs" aria-hidden /> Last 30-minute run: {fmtDateTime(lastScheduled.startedAt)} <StatusPill status={lastScheduled.status} />
              </p>
            )}
            {last?.summary && <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-caption text-ink-soft">{last.summary}</p>}
            {write && (
              <div className="mt-4 flex flex-wrap items-start gap-2 border-t border-line pt-3">
                <form action={testTallyConnectionAction}>
                  <SubmitButton data-help="tally-test" variant="secondary" size="sm" pendingText="Testing…"><PlugZap className="icon-xs" aria-hidden /> Test connection</SubmitButton>
                </form>
                {admin && (
                  <form action={readEverythingAgainAction}>
                    <ConfirmButton data-help="tally-read-all" variant="ghost" size="sm" pendingText="Resetting…" confirmLabel="Yes, read everything again"
                      confirm="Read everything from Tally again on the next sync? Nothing is deleted. Every document from the start date is checked again, including vouchers deleted in Tally.">
                      <RotateCcw className="icon-xs" aria-hidden /> Read everything again
                    </ConfirmButton>
                  </form>
                )}
              </div>
            )}
          </SectionCard>

          {preview && (
            <div id="tally-preview" className="scroll-mt-20">
              <SectionCard title="Preview: what Sync now would bring in" icon={Eye} dataHelp="tally-preview-result" flush={pvPlan.length > 0 || pvErrors.length > 0 || pvHasCounts}
                count={pv.planTotal ?? pvPlan.length}
                description={`Checked ${fmtDateTime(preview.startedAt)}. Nothing in the CRM was changed, and nothing is ever written into Tally.`}
                actions={<span className="flex flex-wrap items-center justify-end gap-1.5">{pvScope && <StatusPill semantic="neutral" label={pvScope} noDot />}<StatusPill status={preview.status} /></span>}
                empty={pvPlan.length === 0 && pvErrors.length === 0 && !pvHasCounts && (preview.summary ?? "Nothing new in Tally.")}>
                {pvStale && (
                  <div className="px-4 pt-3 sm:px-5">
                    <Callout tone="warning" title="A sync has run since this preview">Press Preview sync again to see what is left.</Callout>
                  </div>
                )}
                {(preview.summary || pvHasCounts) && (
                  <div className="px-4 py-3 sm:px-5">
                    {preview.summary && <p className="text-sm text-ink-soft">{preview.summary}</p>}
                    <DocCounts c={pv} preview />
                  </div>
                )}
                {pvPlan.length > 0 && (
                  <ul className="divide-y divide-line border-t border-line">
                    {pvPlan.map((p, k) => {
                      const href = entityHref(p.entityType, p.entityId);
                      const pill = PLAN_PILL[p.action] ?? { s: "neutral" as const, l: p.action };
                      return (
                        <li key={k} className="flex flex-col gap-1 px-4 py-2 text-sm sm:flex-row sm:items-start sm:gap-3 sm:px-5">
                          <span className="shrink-0"><StatusPill semantic={pill.s} label={pill.l} noDot /></span>
                          <span className="min-w-0">
                            <span className="font-medium text-ink">{ENTITY_LABEL[p.entityType] ?? p.entityType}: </span>
                            {href ? <Link href={href} className="text-brand-700 hover:underline dark:text-brand-300">{p.label}</Link> : <span className="text-ink">{p.label}</span>}
                            {p.amount != null && <span className="text-ink"> · {money(p.amount)}</span>}
                            {p.detail && <span className="block text-ink-soft">{p.detail}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {(pv.planTotal ?? 0) > pvPlan.length && (
                  <p className="border-t border-line px-4 py-2 text-caption text-ink-soft sm:px-5">Showing the first {pvPlan.length} of {pv.planTotal}.</p>
                )}
                {pvErrors.length > 0 && (
                  <details className="border-t border-line" open>
                    <summary className="cursor-pointer px-4 py-2 text-sm font-medium text-ink sm:px-5">{plural(pvErrors.length, "record")} would need a look</summary>
                    <RecordNotes errs={pvErrors} inset="px-4 sm:px-5" />
                  </details>
                )}
              </SectionCard>
            </div>
          )}

          <SectionCard title="Run history" icon={History} count={runs.length} dataHelp="tally-history" flush={runs.length > 0}
            description="The latest 20 runs. Open a run's list to see each record that needs a look."
            empty={runs.length === 0 && "No runs yet. Use Sync now, or wait for the next 30-minute run."}>
            <ul className="divide-y divide-line">
              {runs.map((r, i) => {
                const c = (r.counts ?? {}) as Partial<SyncCounts>;
                const errs = (Array.isArray(r.errors) ? r.errors : []) as SyncRecordError[];
                const nErr = errs.filter((e) => e.level !== "warning").length;
                const nWarn = errs.length - nErr;
                const scope = scopeLabel(c.scope);
                const sent = pushedTotal(c);
                return (
                  <li key={r.id} className="px-4 py-3 sm:px-5" data-help={i === 0 ? "tally-run" : undefined}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium text-ink">{fmtDateTime(r.startedAt)}</span>
                      <StatusPill status={r.status} />
                      <StatusPill semantic={r.trigger === "cron" ? "progress" : r.trigger === "schedule" ? "info" : "neutral"} label={triggerLabel(r.trigger)} noDot />
                      {scope && <StatusPill semantic="neutral" label={scope} noDot />}
                      <span className="text-caption text-ink-soft">
                        {changedTotal(c)} changes from Tally · {docTotal(c, "unchanged")} unchanged · {c.pulled?.applied ?? 0} receipts in · {plural(nErr, "error")}{nWarn ? ` · ${plural(nWarn, "note")}` : ""}
                        {sent ? ` · ${sent} sent to Tally (before one-way sync)` : ""}
                      </span>
                    </div>
                    {r.summary && <p className="mt-1 text-sm text-ink-soft">{r.summary}</p>}
                    <DocCounts c={c} />
                    {errs.length > 0 && (
                      <details className="mt-2 rounded-lg border border-line" open={i === 0 && nErr > 0} data-help={i === 0 ? "tally-run-errors" : undefined}>
                        <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-ink">Show {plural(errs.length, "record")} that need a look</summary>
                        <RecordNotes errs={errs} inset="px-3" />
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>

          <SectionCard title="Reconciliation" icon={Scale} dataHelp="tally-recon" flush={recon.length > 0}
            description={balances ? `CRM outstanding today against each customer's Tally balance at ${fmtDateTime(balances.asOf)}. Differences of ₹1 or more are marked.` : undefined}
            empty={!balances ? "No Tally balances yet. They are read at the end of every sync." : recon.length === 0 && "Nothing is outstanding in the CRM or in Tally."}>
            <ResponsiveTable flush rows={recon} columns={reconCols} rowKey={(r) => r.key} caption="CRM outstanding against Tally balance"
              rowClassName={(r) => (Math.abs(r.diff) >= 1 ? "bg-danger-soft/40" : undefined)} />
            {recon.length > 0 && (
              <p className="border-t border-line px-4 py-3 text-caption text-ink-soft sm:px-5">
                A difference usually means a receipt or credit note entered in the CRM by hand, an opening balance in Tally, or a document dated before the start date.
              </p>
            )}
          </SectionCard>
        </>
      )}

      {tab === "settings" && (write ? (
        <form action={saveTallySettingsAction} className="space-y-4" data-help="tally-settings">
          <FormSection title="Connection" description="Where the CRM finds Tally. The CRM only reads from it.">
            <div className="sm:col-span-2"><Check name="enabled" label="Turn on Tally sync" checked={cfg.enabled} hint="Reads from Tally every 30 minutes from 9 AM to 8 PM, does a full check every morning at 8 AM, and reads whenever you press Sync now." help="tally-enabled" /></div>
            <Field label="Mode" required>
              <Select name="mode" defaultValue={cfg.mode} data-help="tally-mode">
                <option value="demo">Demo (practice Tally with sample data)</option>
                <option value="live">Live (your Tally)</option>
              </Select>
            </Field>
            <Field label="Tally address" hint="For live mode, for example http://203.0.113.10:9000 or https://tally.yourdomain.in">
              <Input name="url" defaultValue={cfg.url} placeholder="http://tally.example.com:9000" inputMode="url" data-help="tally-url" />
            </Field>
            <Field label="Company name in Tally" hint="Exactly as shown in Tally's company list">
              <Input name="company" defaultValue={cfg.company} maxLength={200} />
            </Field>
            <Field label="Read documents dated on or after" required hint="Older documents in Tally are not brought in">
              <Input name="startDate" type="date" required defaultValue={cfg.startDate} />
            </Field>
            <Field label="Login to the Tally server" hint="Only if your IT person put a proxy with a password in front of Tally">
              <Select name="auth_type" defaultValue={cfg.auth.type}>
                <option value="none">None (address is protected by an IP allow list)</option>
                <option value="basic">User name and password</option>
                <option value="header">Shared secret header</option>
              </Select>
            </Field>
            <Field label="Proxy user name"><Input name="auth_username" defaultValue={cfg.auth.username} autoComplete="off" /></Field>
            <Field label="Proxy password" hint={<>Saved: {maskSecret(cfg.auth.password)}. Leave blank to keep it.</>}>
              <Input name="auth_password" type="password" autoComplete="new-password" />
            </Field>
            <Field label="Secret header name" hint="For example X-Tally-Key"><Input name="auth_headerName" defaultValue={cfg.auth.headerName} autoComplete="off" /></Field>
            <Field label="Secret header value" hint={<>Saved: {maskSecret(cfg.auth.headerValue)}. Leave blank to keep it.</>}>
              <Input name="auth_headerValue" type="password" autoComplete="new-password" />
            </Field>
            <div className="flex flex-wrap gap-x-6 sm:col-span-2">
              <Check name="clear_password" label="Remove the saved password" checked={false} />
              <Check name="clear_headerValue" label="Remove the saved secret" checked={false} />
            </div>
          </FormSection>

          <FormSection title="Bring in from Tally"
            description="What the CRM reads from Tally. In live mode, each kind that is on is made in Tally only: the CRM shows it read-only and does not let anyone enter it by hand.">
            <div className="grid gap-1 sm:col-span-2 sm:grid-cols-2" data-help="tally-what">
              {PULL_KEYS.map((k) => (
                <Check key={k} name={`pull_${k}`} label={PULL_SWITCHES[k].label} hint={PULL_SWITCHES[k].hint} checked={cfg.pull[k]} asSwitch />
              ))}
            </div>
            <p className="text-caption text-ink-soft sm:col-span-2">
              Ledger names, voucher types and the invoice style are no longer asked for, because the CRM does not send anything to Tally. Values saved earlier are kept as they are.
            </p>
          </FormSection>

          <FormFooter cancelHref="/integrations/tally">
            <SubmitButton data-help="tally-save"><Settings2 className="icon-sm" aria-hidden /> Save settings</SubmitButton>
          </FormFooter>
        </form>
      ) : (
        <Callout tone="info" title="Only admin and accounts can change these settings" />
      ))}

      {tab === "connect" && <ConnectGuide />}
    </div>
  );
}

function ConnectGuide() {
  const h3 = "text-subheading text-ink";
  return (
    <SectionCard title="How to connect your Tally" icon={BookOpen} dataHelp="tally-guide" description="For your IT person. It takes about 30 minutes. The CRM only reads from Tally; it never writes into your books.">
      <div className="space-y-5 text-sm text-ink-soft">
        <section className="space-y-2">
          <h3 className={h3}>1. Turn on Tally&apos;s connection (connection string)</h3>
          <p>It is off by default. Do this on the computer or cloud server that holds your books.</p>
          <p className="font-medium text-ink">TallyPrime</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Press F1 (Help), then Settings, Connectivity, Client/Server configuration.</li>
            <li>Set &quot;TallyPrime acts as&quot; to Both.</li>
            <li>Set &quot;Enable ODBC&quot; to Yes and the port to 9000. Save.</li>
            <li>Close and reopen TallyPrime, and open the company.</li>
          </ol>
          <p className="font-medium text-ink">Tally.ERP 9</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>From Gateway of Tally press F12 (Configure), then Advanced Configuration.</li>
            <li>Set &quot;Tally.ERP 9 is acting as&quot; to Both, &quot;Enable ODBC Server&quot; to Yes and the port to 9000. Accept.</li>
            <li>Close and reopen Tally, and open the company.</li>
          </ol>
          <p><span className="font-medium text-ink">Check it works:</span> on that same computer, open a web browser at http://localhost:9000. It should say &quot;TallyPrime Server is Running&quot;. Tally must stay open with the company loaded while the CRM reads (every 30 minutes from 9 AM to 8 PM, and at 8 AM for the daily full check).</p>
        </section>
        <section className="space-y-2">
          <h3 className={h3}>2. Let the CRM reach Tally, safely</h3>
          <p>Tally&apos;s connection has no password of its own: anyone who can reach port 9000 can read and change your books. The CRM itself only reads, but never open port 9000 directly to the internet.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><span className="font-medium text-ink">Secure gateway (required):</span> ask your cloud host or IT person to put a reverse proxy (nginx or Caddy) in front of Tally that answers on https and lets a request through only with a user name and password, or a secret header we agree on. Enter the same details under Settings.</li>
            <li><span className="font-medium text-ink">Extra lock (recommended):</span> the proxy can also refuse any request that contains &quot;Import&quot;, so nothing can ever be written into Tally through it.</li>
            <li><span className="font-medium text-ink">IP allow list:</span> not enough on its own. The CRM runs on cloud servers whose address changes, so always use the password or secret header as well.</li>
            <li>If your Tally Cloud provider offers a VPN or a private link, tell us the details and we will check it with you.</li>
          </ul>
        </section>
        <section className="space-y-2">
          <h3 className={h3}>3. Keep Tally tidy for a clean read</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>Keep customers under Sundry Debtors and vendors under Sundry Creditors, with their GSTIN and state.</li>
            <li>Make every invoice, bill, receipt, payment, credit note and debit note in Tally. Do not enter them in the CRM as well.</li>
            <li>When you record a receipt, pick the invoice under bill-wise details (Agst Ref), or write the invoice number in the narration, so the right CRM invoice is marked paid.</li>
            <li>Where you can, type the CRM order number in the invoice&apos;s order or reference field. Invoices the CRM cannot match to an order are listed under Invoices not linked to an order.</li>
            <li>If a customer&apos;s name, GSTIN, address or phone differs between Tally and the CRM, the CRM does not overwrite anything: it lists the difference under Differences to review for you to decide.</li>
          </ul>
        </section>
        <section className="space-y-2">
          <h3 className={h3}>4. Test, then switch to live</h3>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Under Settings, choose Live, enter the address and the company name exactly as in Tally, and save.</li>
            <li>On Overview, press Test connection. It should list your company.</li>
            <li>Set &quot;Read documents dated on or after&quot; to the day you want to start from. Older documents are not brought in.</li>
            <li>Press Preview sync to see what would come in. Nothing changes in the CRM, and nothing is written into Tally.</li>
            <li>Press Sync now and check the run history. Then open Differences to review and Invoices not linked to an order and clear them.</li>
          </ol>
        </section>
        <section className="space-y-2">
          <h3 className={h3}>What we need from you (9 details)</h3>
          <ol className="list-decimal space-y-1 pl-5">
            <li><span className="font-medium text-ink">Tally version:</span> TallyPrime (which release, for example 4.1 or 5.0) or Tally.ERP 9 (which release). TallyPrime: Help (F1), About.</li>
            <li><span className="font-medium text-ink">Where Tally runs:</span> the cloud host company, and the name and phone number of the person who manages it.</li>
            <li><span className="font-medium text-ink">Company name exactly as Tally shows it,</span> and the date to start reading from (for example 1 April 2026).</li>
            <li><span className="font-medium text-ink">GST and round off ledger names</span> (Output and Input CGST, SGST and IGST), so tax on each invoice and bill is read correctly.</li>
            <li><span className="font-medium text-ink">Voucher type names</span> if you renamed them or use more than one type for sales or purchases.</li>
            <li><span className="font-medium text-ink">Accounts only, or stock too:</span> whether your sales and purchase vouchers list items with quantity, and if so the units you use (Nos, Mtr, Set and so on).</li>
            <li><span className="font-medium text-ink">Your customer and supplier list</span> from Tally (Sundry Debtors and Sundry Creditors, exported to Excel), so we can match names with the CRM before the first sync.</li>
            <li><span className="font-medium text-ink">Connection details</span> after steps 1 and 2: the address the CRM should call (for example https://tally.yourhost.in) and how it is protected. Send the password or secret separately, by phone or a different message.</li>
            <li><span className="font-medium text-ink">Who reviews:</span> the person in accounts who will check Differences to review and Invoices not linked to an order each day.</li>
          </ol>
        </section>
      </div>
    </SectionCard>
  );
}
