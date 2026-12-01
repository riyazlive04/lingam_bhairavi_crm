/**
 * Tally sync: connection, sync now, run history with per-record errors, reconciliation, settings and setup guide.
 * Maintainer: Sirah Digital.
 */
import Link from "next/link";
import { eq } from "drizzle-orm";
import { BookOpen, Cable, History, PlugZap, RefreshCw, Scale, Settings2 } from "lucide-react";
import { getDb } from "@/db";
import { customers, tallyLinks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { customerOutstanding } from "@/lib/billing";
import { fmtDate, fmtDateTime, money, round2 } from "@/lib/format";
import { loadTallyConfig, maskSecret } from "@/lib/tally/config";
import { ENTITY_LABEL, entityHref, recentRuns, type SyncCounts, type SyncRecordError } from "@/lib/tally/sync";
import { SubmitButton } from "@/components/submit-button";
import { Field, Flash, Input, PageHeader, Select } from "@/components/ui";
import {
  Callout, FormFooter, FormSection, KeyValueGrid, Metric, MetricStrip, ResponsiveTable, SectionCard, StatusPill, Tabs, activeTab, type Column,
} from "@/components/patterns";
import { saveTallySettingsAction, syncTallyNowAction, testTallyConnectionAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tally sync" };

const TABS = ["overview", "settings", "connect"] as const;
const triggerLabel = (t: string) => (t === "cron" ? "Daily" : "Run by hand");

function Check({ name, label, checked, hint, help }: { name: string; label: string; checked: boolean; hint?: string; help?: string }) {
  return (
    <label className="flex min-h-9 items-start gap-2.5 text-sm text-ink" data-help={help}>
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-0.5 h-4 w-4 accent-brand-600" />
      <span>{label}{hint && <span className="block text-caption text-ink-soft">{hint}</span>}</span>
    </label>
  );
}

type ReconRow = { key: string; customerId: number | null; name: string; crm: number | null; tally: number | null; diff: number };

export default async function TallyPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; tab?: string }> }) {
  const user = await requireUser("integrations");
  const sp = await searchParams;
  const tab = activeTab(sp.tab, TABS);
  const write = canWrite(user.role, "integrations");
  const db = await getDb();
  const [cfg, runs] = await Promise.all([loadTallyConfig(db), recentRuns(db, 20)]);
  const last = runs[0];
  const lastCounts = (last?.counts ?? {}) as Partial<SyncCounts>;
  const balRun = runs.find((r) => (r.counts as Partial<SyncCounts>)?.balances);
  const balances = (balRun?.counts as Partial<SyncCounts> | undefined)?.balances ?? null;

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

  const pushedTotal = (c: Partial<SyncCounts>) => Object.values(c.pushed ?? {}).reduce((s, n) => s + Number(n || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tally sync"
        subtitle="Sends invoices, bills, receipts, payments and returns to Tally, and brings back receipts the accounts team entered in Tally."
        actions={write && cfg.enabled ? (
          <form action={syncTallyNowAction}>
            <SubmitButton data-help="tally-sync-now" pendingText="Syncing…"><RefreshCw className="icon-sm" aria-hidden /> Sync now</SubmitButton>
          </form>
        ) : null}
      />
      <Flash ok={sp.ok} err={sp.err} />
      {cfg.mode === "demo" && (
        <Callout tone="info" title="Demo mode: a practice Tally is used">
          Everything is checked the way Tally checks it, but nothing reaches your real books. Switch to live mode in Settings once your IT person has opened the Tally connection.
        </Callout>
      )}
      {!cfg.enabled && (
        <Callout tone="warning" title="Tally sync is turned off">
          {write ? "Turn it on in Settings. The daily sync runs at 8:00 AM only while it is on." : "Ask the admin or accounts team to turn it on."}
        </Callout>
      )}

      <Tabs basePath="/integrations/tally" params={{}} active={tab} items={[
        { id: "overview", label: "Overview", alert: last?.status === "partial" || last?.status === "error" },
        { id: "settings", label: "Settings" },
        { id: "connect", label: "How to connect" },
      ]} />

      {tab === "overview" && (
        <>
          <div data-help="tally-metrics"><MetricStrip>
            <Metric label="Last sync" value={<span className="text-base leading-8">{last ? fmtDateTime(last.startedAt) : "Never"}</span>} hint={last ? triggerLabel(last.trigger) : "Daily at 08:00 IST"} />
            <Metric label="Sent in last run" value={pushedTotal(lastCounts)} hint={`${lastCounts.skipped ?? 0} unchanged`} />
            <Metric label="Receipts from Tally" value={lastCounts.pulled?.applied ?? 0} hint={lastCounts.pulled?.amount ? money(lastCounts.pulled.amount) : "In the last run"} />
            <Metric label="Balance differences" value={balances ? diffs : "-"} tone={balances ? (diffs ? "warn" : "good") : "default"} hint={balances ? "Customers that differ" : "After the first sync"} />
          </MetricStrip></div>

          <SectionCard title="Connection" icon={Cable} dataHelp="tally-connection"
            actions={<StatusPill semantic={cfg.enabled ? "success" : "neutral"} label={cfg.enabled ? "On" : "Off"} />}>
            <KeyValueGrid columns={3} items={[
              { label: "Mode", value: cfg.mode === "demo" ? "Demo (practice Tally)" : "Live" },
              { label: "Tally address", value: cfg.mode === "demo" ? "Built in" : (cfg.url || "Not set") },
              { label: "Company in Tally", value: cfg.company || "Not set" },
              { label: "Sync documents from", value: fmtDate(cfg.startDate) },
              { label: "Invoice style", value: cfg.invoiceMode === "item" ? "Item invoice (stock items)" : "Accounting invoice (items in narration)" },
              { label: "Last run", value: last ? <span className="inline-flex flex-wrap items-center gap-2"><StatusPill status={last.status} /> {fmtDateTime(last.startedAt)}</span> : "Never" },
            ]} />
            {last?.summary && <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-caption text-ink-soft">{last.summary}</p>}
            {write && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                <form action={testTallyConnectionAction}>
                  <SubmitButton data-help="tally-test" variant="secondary" size="sm" pendingText="Testing…"><PlugZap className="icon-xs" aria-hidden /> Test connection</SubmitButton>
                </form>
              </div>
            )}
          </SectionCard>

          <SectionCard title="Run history" icon={History} count={runs.length} dataHelp="tally-history" flush={runs.length > 0}
            description="The latest 20 runs. Open a run to see each record that failed."
            empty={runs.length === 0 && "No runs yet. Use Sync now, or wait for the daily sync at 8:00 AM."}>
            <ul className="divide-y divide-line">
              {runs.map((r, i) => {
                const c = (r.counts ?? {}) as Partial<SyncCounts>;
                const errs = (Array.isArray(r.errors) ? r.errors : []) as SyncRecordError[];
                const nErr = errs.filter((e) => e.level !== "warning").length;
                const nWarn = errs.length - nErr;
                return (
                  <li key={r.id} className="px-4 py-3 sm:px-5" data-help={i === 0 ? "tally-run" : undefined}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium text-ink">{fmtDateTime(r.startedAt)}</span>
                      <StatusPill status={r.status} />
                      <StatusPill semantic={r.trigger === "cron" ? "progress" : "neutral"} label={triggerLabel(r.trigger)} noDot />
                      <span className="text-caption text-ink-soft">
                        {pushedTotal(c)} sent · {c.skipped ?? 0} unchanged · {c.pulled?.applied ?? 0} receipts in · {nErr} errors{nWarn ? ` · ${nWarn} notes` : ""}
                      </span>
                    </div>
                    {r.summary && <p className="mt-1 text-sm text-ink-soft">{r.summary}</p>}
                    {errs.length > 0 && (
                      <details className="mt-2 rounded-lg border border-line" open={i === 0 && nErr > 0} data-help={i === 0 ? "tally-run-errors" : undefined}>
                        <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-ink">Show {errs.length} record{errs.length === 1 ? "" : "s"} that need a look</summary>
                        <ul className="divide-y divide-line border-t border-line">
                          {errs.map((e, k) => {
                            const href = entityHref(e.entityType, e.entityId);
                            return (
                              <li key={k} className="flex flex-col gap-1 px-3 py-2 text-sm sm:flex-row sm:items-start sm:gap-3">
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
                A difference usually means a receipt, credit note or opening balance is in one system only, or a sale dated before the sync start date.
              </p>
            )}
          </SectionCard>
        </>
      )}

      {tab === "settings" && (write ? (
        <form action={saveTallySettingsAction} className="space-y-4" data-help="tally-settings">
          <FormSection title="Connection" description="Where the CRM finds Tally.">
            <div className="sm:col-span-2"><Check name="enabled" label="Turn on Tally sync" checked={cfg.enabled} hint="Runs every morning at 8:00 AM and whenever you press Sync now." help="tally-enabled" /></div>
            <Field label="Mode" required>
              <Select name="mode" defaultValue={cfg.mode} data-help="tally-mode">
                <option value="demo">Demo (practice Tally, nothing reaches your books)</option>
                <option value="live">Live (your Tally)</option>
              </Select>
            </Field>
            <Field label="Tally address" hint="For live mode, for example http://203.0.113.10:9000 or https://tally.yourdomain.in">
              <Input name="url" defaultValue={cfg.url} placeholder="http://tally.example.com:9000" inputMode="url" data-help="tally-url" />
            </Field>
            <Field label="Company name in Tally" hint="Exactly as shown in Tally's company list">
              <Input name="company" defaultValue={cfg.company} maxLength={200} />
            </Field>
            <Field label="Sync documents dated on or after" required>
              <Input name="startDate" type="date" required defaultValue={cfg.startDate} />
            </Field>
            <Field label="Invoice style in Tally" hint="Use accounting invoice unless you keep stock in Tally">
              <Select name="invoiceMode" defaultValue={cfg.invoiceMode}>
                <option value="accounting">Accounting invoice (items listed in the narration)</option>
                <option value="item">Item invoice (stock items with quantity)</option>
              </Select>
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

          <FormSection title="Ledger names" description="Type each name exactly as it is in your Tally. The ledgers must already exist there.">
            {([
              ["sales", "Sales ledger"], ["purchase", "Purchase ledger"],
              ["cgstOutput", "Output CGST"], ["sgstOutput", "Output SGST"], ["igstOutput", "Output IGST"],
              ["cgstInput", "Input CGST"], ["sgstInput", "Input SGST"], ["igstInput", "Input IGST"],
              ["roundOff", "Round off"], ["cash", "Cash"], ["bank", "Bank"],
            ] as const).map(([k, label], i) => (
              <Field key={k} label={label} required>
                <Input name={`ledger_${k}`} defaultValue={cfg.ledgers[k]} required maxLength={120} data-help={i === 0 ? "tally-ledgers" : undefined} />
              </Field>
            ))}
          </FormSection>

          <FormSection title="Voucher types" description="Change only if your Tally uses renamed voucher types." columns={3}>
            {([
              ["sales", "Sales"], ["purchase", "Purchase"], ["receipt", "Receipt"], ["payment", "Payment"], ["creditNote", "Credit note"], ["debitNote", "Debit note"],
            ] as const).map(([k, label]) => (
              <Field key={k} label={label} required><Input name={`vtype_${k}`} defaultValue={cfg.voucherTypes[k]} required maxLength={120} /></Field>
            ))}
          </FormSection>

          <FormSection title="What to sync" description="Sent from the CRM to Tally, masters first, then vouchers.">
            <div className="grid gap-1 sm:col-span-2 sm:grid-cols-2" data-help="tally-what">
              <Check name="push_customers" label="Customers (Sundry Debtors)" checked={cfg.push.customers} />
              <Check name="push_vendors" label="Vendors (Sundry Creditors)" checked={cfg.push.vendors} />
              <Check name="push_stockItems" label="Stock items with HSN and GST" checked={cfg.push.stockItems} hint="Only with item invoices" />
              <Check name="push_sales" label="Sales invoices" checked={cfg.push.sales} />
              <Check name="push_purchases" label="Posted purchase bills" checked={cfg.push.purchases} />
              <Check name="push_receipts" label="Receipts and advances" checked={cfg.push.receipts} />
              <Check name="push_payments" label="Payments to vendors" checked={cfg.push.payments} />
              <Check name="push_creditNotes" label="Credit notes (customer returns)" checked={cfg.push.creditNotes} />
              <Check name="push_debitNotes" label="Debit notes (returns to vendor)" checked={cfg.push.debitNotes} />
              <Check name="pullReceipts" label="Bring back receipts entered in Tally" checked={cfg.pullReceipts} hint="Marks CRM invoices paid when the invoice number is in the bill reference or narration" />
            </div>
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
    <SectionCard title="How to connect your Tally" icon={BookOpen} dataHelp="tally-guide" description="For your IT person. It takes about 30 minutes.">
      <div className="space-y-5 text-sm text-ink-soft">
        <section className="space-y-2">
          <h3 className={h3}>1. Turn on Tally&apos;s HTTP server</h3>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Open TallyPrime on the computer or cloud server that holds your books.</li>
            <li>Press F1 (Help), choose Settings, then Connectivity.</li>
            <li>Set &quot;TallyPrime acts as&quot; to Both (or Server), and the port to 9000.</li>
            <li>Restart TallyPrime and keep your company open. Tally answers only while it is running with the company loaded.</li>
            <li>On Tally ERP 9: Gateway of Tally, F12 Configure, Advanced Configuration, &quot;Tally is acting as&quot; Both, port 9000.</li>
          </ol>
        </section>
        <section className="space-y-2">
          <h3 className={h3}>2. Make it reachable, safely</h3>
          <p>Tally&apos;s server has no password of its own, so never open port 9000 to the whole internet. Pick one:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><span className="font-medium text-ink">Reverse proxy (recommended):</span> put nginx or Caddy in front of Tally with HTTPS, and require a password or a secret header. Enter the same details under Settings.</li>
            <li><span className="font-medium text-ink">Firewall allow list:</span> allow port 9000 only from the CRM server&apos;s outgoing IP addresses. Ask us for the current list.</li>
            <li>If your Tally Cloud provider offers a VPN or a private link, that works too. Tell us the details.</li>
          </ul>
        </section>
        <section className="space-y-2">
          <h3 className={h3}>3. Check the ledgers in Tally</h3>
          <p>These ledgers must exist before the first sync: sales, purchase, Output and Input CGST, SGST and IGST (with GST duty type set), round off, cash and bank. Customers and vendors are created by the CRM if they are missing. Turn on &quot;Maintain balances bill-by-bill&quot; for Sundry Debtors and Sundry Creditors.</p>
        </section>
        <section className="space-y-2">
          <h3 className={h3}>4. Test, then switch to live</h3>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Under Settings, choose Live, enter the address and the company name exactly as in Tally, and save.</li>
            <li>On Overview, press Test connection. It should list your company.</li>
            <li>Set &quot;Sync documents dated on or after&quot; to the day you start, so older documents already in Tally are not sent twice.</li>
            <li>Press Sync now and check the run history. Fix any record marked Error and sync again.</li>
          </ol>
        </section>
        <section className="space-y-2">
          <h3 className={h3}>What we need from you</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>Tally edition and release (TallyPrime 4, 5 or ERP 9) and who hosts it.</li>
            <li>The address and port we can reach, and how it is protected.</li>
            <li>The company name as shown in Tally.</li>
            <li>Your ledger names for sales, purchase, GST, round off, cash and bank, and whether you use separate ledgers per GST rate.</li>
            <li>Whether you keep stock in Tally (item invoices) or only accounts.</li>
            <li>Whether Tally numbers vouchers automatically, so the CRM invoice numbers can be kept.</li>
          </ul>
        </section>
      </div>
    </SectionCard>
  );
}
