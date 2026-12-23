import { count, desc } from "drizzle-orm";
import { deployEnvironment } from "@/lib/deploy-env";
import { Database, Settings2 } from "lucide-react";
import { getDb, isDemoDatabase } from "@/db";
import { agentRuns, customers, emailOutbox, items, projects, quotations, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hrefIfReadable } from "@/lib/rbac";
import { smtpConfigured } from "@/lib/email";
import { aiReviewConfigured } from "@/lib/ai-review";
import { fmtDateTime } from "@/lib/format";
import { docReaderStatus } from "@/lib/doc-reader";
import { canWrite } from "@/lib/rbac";
import { Field, Flash, Input, Select } from "@/components/ui";
import { Callout, FormFooter, FormSection, KeyValueGrid, Metric, MetricStrip, SectionCard, StatusPill, statusLabel } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { SettingsForm } from "../_components/settings-form";
import { saveDocReader, testDocReader } from "../doc-reader-actions";
import { saveGstLookup, testGstLookup } from "../gst-lookup-actions";
import { gstLookupStatus } from "@/lib/gst-lookup";
import { GST_PROVIDERS, GST_PROVIDER_KEYS } from "@/lib/gst-lookup-core";

export const metadata = { title: "System" };

function Check({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return <StatusPill semantic={ok ? "success" : "warning"} label={ok ? yes : no} />;
}

export default async function SystemPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("settings");
  const sp = await searchParams;
  const db = await getDb();
  const demo = isDemoDatabase();
  const smtp = smtpConfigured();
  // booleans only; never render secret values
  const cron = !!process.env.CRON_SECRET;
  const authSecret = !!process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32;
  const leadHook = !!process.env.LEADS_WEBHOOK_SECRET;
  const ai = aiReviewConfigured();
  const reader = await docReaderStatus(db);
  const readerOn = reader.enabled && reader.keyReadable;
  const gst = await gstLookupStatus(db);
  const canEdit = canWrite(user, "settings");

  const cnt = (rows: { n: number }[]) => Number(rows[0]?.n ?? 0);
  const [nUsers, nCustomers, nItems, nQuotes, nProjects, nEmails, lastRun] = await Promise.all([
    db.select({ n: count() }).from(users).then(cnt),
    db.select({ n: count() }).from(customers).then(cnt),
    db.select({ n: count() }).from(items).then(cnt),
    db.select({ n: count() }).from(quotations).then(cnt),
    db.select({ n: count() }).from(projects).then(cnt),
    db.select({ n: count() }).from(emailOutbox).then(cnt),
    db.select({ startedAt: agentRuns.startedAt, status: agentRuns.status, trigger: agentRuns.trigger }).from(agentRuns).orderBy(desc(agentRuns.startedAt)).limit(1),
  ]);

  return (
    <>
      <div className="space-y-4">
        <Flash ok={sp.ok} err={sp.err} />
        <div data-help="system-config"><SectionCard title="Configuration" icon={Settings2} description="Secrets live in the hosting environment variables and are never shown here.">
          <KeyValueGrid
            items={[
              {
                label: "Database",
                value: <Check ok={!demo} yes="Postgres (production)" no="Embedded demo database" />,
                hint: demo ? "Set DATABASE_URL to use the production database." : undefined,
              },
              { label: "Email (Office 365 SMTP)", value: <Check ok={smtp} yes="Configured, emails are sent" no="Not configured, emails are only logged" /> },
              { label: "Automation cron secret", value: <Check ok={cron} yes="Set" no="Not set, so scheduled agents cannot run" /> },
              { label: "Session signing secret", value: <Check ok={authSecret} yes="Set" no="Using the development default. Set AUTH_SECRET" /> },
              { label: "Enquiry webhook secret", value: <Check ok={leadHook} yes="Set, the website can send leads" no="Not set, so the website cannot send leads. Set LEADS_WEBHOOK_SECRET" /> },
              { label: "AI survey review", value: <Check ok={ai} yes="Configured" no="Not configured. Set ANTHROPIC_API_KEY" /> },
              {
                label: "Document reading (scans and photos)",
                value: <Check ok={readerOn} yes="On, scans and photos can be read" no={reader.hasKey && !reader.enabled ? "Switched off" : "Not set up. Text PDFs still work"} />,
              },
              {
                label: "GST lookup (name and address from a GSTIN)",
                value: <Check ok={gst.ready} yes={`On, using ${GST_PROVIDERS[gst.provider].label}`} no={gst.hasKey && !gst.enabled ? "Switched off" : "Not set up. The state and PAN are still filled from the GSTIN"} />,
              },
              { label: "Environment", value: deployEnvironment() },
              {
                label: "Last agent run",
                value: lastRun[0]
                  ? <span className="inline-flex flex-wrap items-center gap-2">{fmtDateTime(lastRun[0].startedAt)} · {lastRun[0].trigger} <StatusPill status={lastRun[0].status} label={statusLabel(lastRun[0].status)} /></span>
                  : "Never",
              },
            ]}
          />
        </SectionCard></div>
        {canEdit && <DocReaderCard status={reader} />}
        {canEdit && <GstLookupCard status={gst} />}
        <div data-help="system-data"><SectionCard title="Data" icon={Database} description="Record counts in this database.">
          <MetricStrip className="lg:grid-cols-3">
            <Metric label="Users" value={nUsers} href={hrefIfReadable(user, "/settings/users")} />
            <Metric label="Customers" value={nCustomers} href={hrefIfReadable(user, "/customers")} />
            <Metric label="Items" value={nItems} href={hrefIfReadable(user, "/items")} />
            <Metric label="Quotations" value={nQuotes} href={hrefIfReadable(user, "/quotations")} />
            <Metric label="Projects" value={nProjects} href={hrefIfReadable(user, "/projects")} />
            <Metric label="Emails in outbox" value={nEmails} href={hrefIfReadable(user, "/emails")} />
          </MetricStrip>
        </SectionCard></div>
      </div>
    </>
  );
}

type GstStatus = Awaited<ReturnType<typeof gstLookupStatus>>;

/** Admin card: the GST lookup service that fills a customer's or supplier's name and address from the GSTIN. */
function GstLookupCard({ status }: { status: GstStatus }) {
  const keyHint = !status.hasKey ? "No key saved yet."
    : status.keyReadable ? `Saved key ends in ${status.hint.replace(/^\W+/, "")}. Leave blank to keep it, or type a new key to replace it.`
    : "A key is saved but cannot be read any more (the server's secret changed). Type the key again.";
  const lnk = "font-medium text-brand-700 underline-offset-2 hover:underline dark:text-brand-300";
  return (
    <SettingsForm action={saveGstLookup} id="gst-lookup" data-help="system-gst-lookup" className="scroll-mt-24 space-y-4">
      <FormSection title="GST lookup (name and address from a GSTIN)"
        description="When someone types a GSTIN on a customer or supplier, the legal name, trade name, address and status are fetched from the GST records, like Tally does.">
        <Callout tone="info" title="How it works" className="sm:col-span-2">
          <p>The GSTIN is sent from this server to the service you pick; the key stays on the server. Each GSTIN is looked up once and kept for 30 days, so the same GSTIN again costs nothing. Without a key the state and PAN are still filled from the GSTIN, and saving never waits for the lookup.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {GST_PROVIDER_KEYS.map((k) => (
              <li key={k}>
                <span className="font-medium">{GST_PROVIDERS[k].label}</span>: {GST_PROVIDERS[k].price}{" "}
                <a href={GST_PROVIDERS[k].signupUrl} target="_blank" rel="noopener noreferrer" className={lnk}>Sign up</a>{" "}
                <a href={GST_PROVIDERS[k].pricingUrl} target="_blank" rel="noopener noreferrer" className={lnk}>Prices</a>
              </li>
            ))}
          </ul>
        </Callout>
        <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2" data-help="system-gst-lookup-enabled">
          <input type="checkbox" name="enabled" defaultChecked={status.enabled} className="icon-sm accent-brand-600" /> Look up GSTIN details
        </label>
        <Field label="Service">
          <Select name="provider" defaultValue={status.provider} data-help="system-gst-lookup-provider">
            {GST_PROVIDER_KEYS.map((k) => <option key={k} value={k}>{GST_PROVIDERS[k].label}</option>)}
          </Select>
        </Field>
        <Field label="API key" hint={`${keyHint} ${GST_PROVIDERS[status.provider].keyHint}.`}>
          <Input data-help="system-gst-lookup-key" name="apiKey" type="password" autoComplete="off" spellCheck={false} maxLength={200}
            placeholder={status.keyReadable ? status.hint : "Paste the API key"} className="font-mono" />
        </Field>
        {status.hasKey && (
          <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" name="removeKey" className="icon-sm accent-brand-600" /> Remove the saved key
          </label>
        )}
      </FormSection>
      <FormFooter note={status.updatedAt ? `Last changed ${fmtDateTime(status.updatedAt)}.` : undefined}>
        <SubmitButton variant="secondary" formAction={testGstLookup} formNoValidate pendingText="Testing…" data-help="system-gst-lookup-test"
          title="Checks the key typed above, or the saved key. gstinapi.in checks it free; other services look up the company's own GSTIN once">Test key</SubmitButton>
        <SubmitButton data-help="system-gst-lookup-save" pendingText="Saving…">Save</SubmitButton>
      </FormFooter>
    </SettingsForm>
  );
}

type ReaderStatus = Awaited<ReturnType<typeof docReaderStatus>>;

/** Admin card: the Google Gemini key that reads scanned PDFs and photos (BOQ import and other imports). */
function DocReaderCard({ status }: { status: ReaderStatus }) {
  const keyHint = !status.hasKey ? "No key saved yet."
    : status.keyReadable ? `Saved key ends in ${status.hint.replace(/^\W+/, "")}. Leave blank to keep it, or type a new key to replace it.`
    : "A key is saved but cannot be read any more (the server's secret changed). Type the key again.";
  return (
    <SettingsForm action={saveDocReader} id="doc-reader" data-help="system-doc-reader" className="scroll-mt-24 space-y-4">
      <FormSection title="Document reading (scans and photos)"
        description="Reads BOQs and registers from scanned PDFs and phone photos. PDFs exported from Excel or AutoCAD are read without this.">
        <Callout tone="info" title="How it works" className="sm:col-span-2">
          Scans and photos are sent to Google (Gemini) to be read, and nothing is saved until the person checks the rows and confirms.
          The cost is per page, charged by Google to the Google account that owns the key (see Google&apos;s Gemini API pricing).
          Create a key at aistudio.google.com, under Get API key.
        </Callout>
        <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2" data-help="system-doc-reader-enabled">
          <input type="checkbox" name="enabled" defaultChecked={status.enabled} className="icon-sm accent-brand-600" /> Read scans and photos
        </label>
        <Field label="API key" hint={keyHint}>
          <Input data-help="system-doc-reader-key" name="apiKey" type="password" autoComplete="off" spellCheck={false} maxLength={200}
            placeholder={status.keyReadable ? status.hint : "Paste the Gemini API key"} className="font-mono" />
        </Field>
        <Field label="Model" hint="gemini-2.5-flash is quick and low cost. Change it only if Google retires it.">
          <Input data-help="system-doc-reader-model" name="model" maxLength={80} defaultValue={status.model} spellCheck={false} className="font-mono" />
        </Field>
        {status.hasKey && (
          <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" name="removeKey" className="icon-sm accent-brand-600" /> Remove the saved key
          </label>
        )}
      </FormSection>
      <FormFooter note={status.updatedAt ? `Last changed ${fmtDateTime(status.updatedAt)}.` : undefined}>
        <SubmitButton variant="secondary" formAction={testDocReader} formNoValidate pendingText="Testing…" data-help="system-doc-reader-test"
          title="Checks the key typed above, or the saved key, with Google. Reads no document and costs nothing">Test key</SubmitButton>
        <SubmitButton data-help="system-doc-reader-save" pendingText="Saving…">Save</SubmitButton>
      </FormFooter>
    </SettingsForm>
  );
}
