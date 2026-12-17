/**
 * Security checks (admin only): the daily rule-based security check, its findings, run history
 * and who receives the email report. Maintainer: Sirah Digital.
 */
import { desc } from "drizzle-orm";
import { History, Mail, Play, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import { getDb } from "@/db";
import { securityChecks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWrite, hrefIfReadable } from "@/lib/rbac";
import { fmtDateTime } from "@/lib/format";
import { loadCompany } from "@/lib/agents";
import { smtpConfigured } from "@/lib/email";
import { SECURITY_AGENT_KEY, loadSecurityRecipients } from "@/lib/agents/security";
import { loadAgentRules } from "@/lib/agents/engine";
import { problems, type FindingSeverity, type SecurityFinding } from "@/lib/agents/security-rules";
import { SubmitButton } from "@/components/submit-button";
import { Field, Flash, Textarea } from "@/components/ui";
import {
  Callout, ListPage, Metric, MetricStrip, ResponsiveTable, SectionCard, StatusPill, type Column, type StatusSemantic,
} from "@/components/patterns";
import { runSecurityCheckAction, saveSecurityDailySummaryAction, saveSecurityRecipientsAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Security checks" };

const SEVERITY: Record<FindingSeverity, { semantic: StatusSemantic; label: string }> = {
  ok: { semantic: "success", label: "OK" },
  warning: { semantic: "warning", label: "Check" },
  critical: { semantic: "danger", label: "Urgent" },
};
const STATUS_TEXT: Record<FindingSeverity, string> = { ok: "All clear", warning: "Needs a look", critical: "Urgent" };

const asFindings = (v: unknown): SecurityFinding[] => (Array.isArray(v) ? (v as SecurityFinding[]) : []);
const asSeverity = (s: string): FindingSeverity => (s === "critical" || s === "warning" ? s : "ok");

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("security");
  const sp = await searchParams;
  const db = await getDb();
  const admin = canWrite(user, "security");
  /** The report email card opens the outbox filtered to these reports, or the recipients box for people without the outbox. */
  const emailHref = hrefIfReadable(user, `/emails?agent=${SECURITY_AGENT_KEY}`) ?? "/security#recipients";
  const [history, company] = await Promise.all([
    db.select().from(securityChecks).orderBy(desc(securityChecks.ranAt), desc(securityChecks.id)).limit(30),
    loadCompany(db),
  ]);
  const [recipients, rules] = await Promise.all([loadSecurityRecipients(db, company), loadAgentRules(db)]);
  const dailySummary = (rules.find((r) => r.agent.key === SECURITY_AGENT_KEY)?.params as { dailySummary?: number } | undefined)?.dailySummary === 1;
  // With SMTP off the report is only written to the email log, so never claim it was sent.
  const sentWord = smtpConfigured() ? "Sent" : "Logged only";
  const latest = history[0];
  const findings = latest ? asFindings(latest.findings) : [];
  const bad = problems(findings);
  const good = findings.filter((f) => f.severity === "ok");
  const status = latest ? asSeverity(latest.status) : null;

  type Run = (typeof history)[number];
  const runCols: Column<Run>[] = [
    { key: "when", header: "Checked on", card: "title", nowrap: true, cell: (r) => <span className="font-medium text-ink">{fmtDateTime(r.ranAt)}</span> },
    { key: "status", header: "Result", card: "badge", cell: (r) => {
      const s = asSeverity(r.status);
      return <StatusPill semantic={SEVERITY[s].semantic} label={STATUS_TEXT[s]} />;
    } },
    { key: "problems", header: "Needs attention", align: "right", cell: (r) => problems(asFindings(r.findings)).length },
    { key: "emailed", header: "Email", nowrap: true, cell: (r) => (r.emailed ? sentWord : "-") },
    { key: "what", header: "Summary", priority: 3, className: "max-w-md whitespace-normal text-caption text-ink-soft",
      cell: (r) => problems(asFindings(r.findings)).map((f) => f.title).join("; ") || "Nothing wrong found" },
  ];

  const finding = (f: SecurityFinding) => (
    <li key={f.key} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-3">
      <StatusPill semantic={SEVERITY[f.severity].semantic} label={SEVERITY[f.severity].label} className="w-fit shrink-0" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{f.title}</p>
        <p className="text-caption text-ink-soft">{f.detail}</p>
      </div>
    </li>
  );

  return (
    <ListPage
      title="Security checks"
      subtitle={dailySummary
        ? "A check runs every morning and its summary is emailed to the people listed below, so everyone sees the same thing."
        : "A check runs every morning. If anything looks wrong, an email goes to the people listed below, so everyone sees the same thing."}
      primaryAction={admin && (
        <form action={runSecurityCheckAction}>
          <SubmitButton data-help="security-run" pendingText="Checking…"><Play className="icon-sm" aria-hidden /> Run check now</SubmitButton>
        </form>
      )}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {!latest && <Callout tone="info" title="No check has run yet">Click Run check now, or wait for the next run at 8:00 AM or 5:00 PM.</Callout>}
          {status === "critical" && <Callout tone="danger" title="Something needs attention today">Read the urgent items below and fix them first.</Callout>}
          {status === "warning" && <Callout tone="warning" title="A few things need a look">None of them is urgent, but please check them this week.</Callout>}
          {status === "ok" && <Callout tone="success" title="All clear">The last check found nothing wrong.</Callout>}
        </>
      }
      stats={latest && (
        <div data-help="security-status"><MetricStrip>
          <Metric href={"/security#findings"} label="Last result" value={STATUS_TEXT[status ?? "ok"]} icon={status === "critical" ? ShieldX : status === "warning" ? ShieldAlert : ShieldCheck}
            tone={status === "critical" ? "bad" : status === "warning" ? "warn" : "good"} hint={`Checked ${fmtDateTime(latest.ranAt)}`} />
          <Metric href={"/security#findings"} label="Needs attention" value={bad.length} tone={bad.length ? "warn" : "good"} hint={`Out of ${findings.length} checks`} />
          <Metric href={emailHref} label="Report email" value={latest.emailed ? sentWord : "Not sent"} icon={Mail}
            hint={latest.emailed && !smtpConfigured() ? "Email is not set up yet, so nothing left the system" : latest.emailed ? "For this result" : dailySummary ? "Sent after every daily check" : "Sent when something is wrong, and once a week"} />
        </MetricStrip></div>
      )}
      density={false}
    >
      <div className="space-y-4">
        {latest && (
          <SectionCard id="findings" dataHelp="security-findings" title="Latest findings" icon={ShieldCheck} count={findings.length} flush
            description="Urgent and check items first. Each one says what to do.">
            <ul className="divide-y divide-line">{[...bad, ...good].map(finding)}</ul>
          </SectionCard>
        )}

        <SectionCard id="recipients" dataHelp="security-recipients" title="Who gets the report" icon={Mail}
          description="Add Sirah Digital and your own team. Separate addresses with commas.">
          {admin ? (
            <form action={saveSecurityRecipientsAction} className="space-y-3">
              <Field label="Email addresses" hint={recipients.fromDefault
                ? (recipients.emails.length ? `Nobody added yet, so reports go to the company email (${recipients.emails[0]}).` : "Nobody added yet and there is no company email, so no report can be sent.")
                : `${recipients.emails.length} address${recipients.emails.length === 1 ? "" : "es"} will get the report.`}>
                <Textarea data-help="security-recipients-input" name="recipients" rows={2} maxLength={2000} defaultValue={recipients.fromDefault ? "" : recipients.emails.join(", ")}
                  placeholder="team@example.com, owner@example.com" />
              </Field>
              <SubmitButton data-help="security-recipients-save" size="sm" variant="secondary" pendingText="Saving…">Save recipients</SubmitButton>
            </form>
          ) : (
            <p className="text-sm text-ink-soft">{recipients.emails.join(", ") || "Nobody yet"}</p>
          )}
          <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between" data-help="security-daily-summary">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">Email a summary every day: {dailySummary ? "On" : "Off"}</p>
              <p className="text-caption text-ink-soft">{dailySummary
                ? "Everyone above gets the result of every morning check, even when all is clear."
                : "Emails go only when something needs attention, plus one all clear a week."}</p>
            </div>
            {admin && (
              <form action={saveSecurityDailySummaryAction}>
                <input type="hidden" name="dailySummary" value={dailySummary ? "0" : "1"} />
                <SubmitButton size="sm" variant="secondary" pendingText="Saving…">{dailySummary ? "Turn off daily summary" : "Turn on daily summary"}</SubmitButton>
              </form>
            )}
          </div>
        </SectionCard>

        <SectionCard dataHelp="security-history" title="Past checks" icon={History} count={history.length} flush={history.length > 0}
          description="The latest 30 results. A check that finds the same thing twice in a day is shown once."
          empty={history.length === 0 && "No checks yet."}>
          <ResponsiveTable flush rows={history} columns={runCols} rowKey={(r) => r.id} caption="Security check history" />
        </SectionCard>
      </div>
    </ListPage>
  );
}
