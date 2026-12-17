/**
 * Evening report email: the Owner's report for today, emailed to the admins who opt in.
 * Pure helpers (settings parsing, recipients, timing, the HTML). No database and no "server-only", so unit tests can
 * import it. Sending lives in ./evening-report-server.ts; the ops container calls /api/cron/evening-report.
 * Maintainer: Sirah Digital.
 */
import type { OwnerReport } from "@/lib/owner-report";
import { fmtDate, money0, moneyShort } from "@/lib/format";
import { parseRecipients } from "@/lib/agents/security-rules";

/** settings key: { enabled, recipients, time } */
export const EVENING_REPORT_KEY = "reports.evening";
/** settings key: { date } of the last day the report went out, so it is sent once a day */
export const EVENING_REPORT_SENT_KEY = "reports.evening.sent";

export const EVENING_DEFAULT_TIME = "19:30";
/** The ops container checks every 15 minutes in this window (deploy/ops/crontab), so the time must fall inside it. */
export const EVENING_EARLIEST = "17:00";
export const EVENING_LATEST = "23:45";

export type EveningSettings = {
  enabled: boolean;
  /** comma separated emails; blank means every active admin with a real email */
  recipients: string;
  /** "HH:MM", IST */
  time: string;
};

export const EVENING_DEFAULTS: EveningSettings = { enabled: false, recipients: "", time: EVENING_DEFAULT_TIME };

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** True for "HH:MM" inside the window the scheduler checks. */
export function validEveningTime(t: string): boolean {
  return TIME.test(t) && t >= EVENING_EARLIEST && t <= EVENING_LATEST;
}

/** Reads the stored value tolerantly: anything missing or wrong falls back to the defaults. */
export function parseEveningSettings(raw: unknown): EveningSettings {
  const v = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const time = typeof v.time === "string" && validEveningTime(v.time) ? v.time : EVENING_DEFAULT_TIME;
  return {
    enabled: v.enabled === true,
    recipients: typeof v.recipients === "string" ? v.recipients : "",
    time,
  };
}

/** Demo and placeholder accounts (name@lbe.local) can't receive email. */
export const isDeliverableEmail = (email: string | null | undefined) => {
  const e = String(email ?? "").trim().toLowerCase();
  return !!e && !e.endsWith(".local") && parseRecipients(e).valid.length === 1;
};

/**
 * Who gets the email: the typed list when there is one, else every active admin with a real email.
 * Addresses ending in .local are always dropped.
 */
export function eveningRecipients(settings: Pick<EveningSettings, "recipients">, admins: readonly { email: string | null; active?: boolean }[]): { emails: string[]; fromDefault: boolean } {
  const typed = parseRecipients(settings.recipients).valid.filter(isDeliverableEmail);
  if (typed.length) return { emails: typed, fromDefault: false };
  const emails: string[] = [];
  for (const a of admins) {
    if (a.active === false || !isDeliverableEmail(a.email)) continue;
    const e = a.email!.trim().toLowerCase();
    if (!emails.includes(e)) emails.push(e);
  }
  return { emails, fromDefault: true };
}

/** Today's IST date and time ("YYYY-MM-DD", "HH:MM") for a moment. */
export function istClock(now: Date): { date: string; time: string } {
  const ist = new Date(now.getTime() + 5.5 * 3600e3).toISOString();
  return { date: ist.slice(0, 10), time: ist.slice(11, 16) };
}

export type EveningDecision =
  | { send: true; date: string }
  | { send: false; date: string; reason: "off" | "not_yet" | "already_sent" | "no_recipients" | "no_smtp" };

/** Whether this check should send: switched on, the chosen time has passed today, not sent today, someone to send to, email set up. */
export function eveningDecision(opts: { settings: EveningSettings; now: Date; lastSentDate: string | null; recipients: number; smtp: boolean; force?: boolean }): EveningDecision {
  const { date, time } = istClock(opts.now);
  if (!opts.settings.enabled && !opts.force) return { send: false, date, reason: "off" };
  if (!opts.force && time < opts.settings.time) return { send: false, date, reason: "not_yet" };
  if (!opts.force && opts.lastSentDate === date) return { send: false, date, reason: "already_sent" };
  if (!opts.recipients) return { send: false, date, reason: "no_recipients" };
  if (!opts.smtp) return { send: false, date, reason: "no_smtp" };
  return { send: true, date };
}

export const EVENING_SKIP_NOTE: Record<Exclude<EveningDecision, { send: true }>["reason"], string> = {
  off: "The evening report is switched off",
  not_yet: "Not time yet",
  already_sent: "Already sent today",
  no_recipients: "Nobody to send to. Add an email or give an admin a real email address",
  no_smtp: "Email settings are not set up on the server, so nothing was sent",
};

// ---------------------------------------------------------------- email

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

const cell = "padding:6px 8px;border-bottom:1px solid #e3e6eb";
const tile = (label: string, value: string, hint?: string, tone?: "good" | "warn" | "bad") => {
  const colour = tone === "good" ? "#067647" : tone === "warn" ? "#b54708" : tone === "bad" ? "#b42318" : "#16191f";
  return `<td style="padding:10px 12px;border:1px solid #e3e6eb;vertical-align:top;width:25%">
<div style="font-size:12px;color:#667085">${esc(label)}</div>
<div style="font-size:18px;font-weight:bold;color:${colour}">${esc(value)}</div>
${hint ? `<div style="font-size:12px;color:#667085">${esc(hint)}</div>` : ""}
</td>`;
};
const tiles = (cells: string[]) => `<table style="border-collapse:collapse;width:100%;max-width:680px;margin:6px 0 4px"><tr>${cells.join("")}</tr></table>`;
const heading = (t: string) => `<h3 style="font-size:15px;margin:20px 0 6px">${esc(t)}</h3>`;
const list = (title: string, rows: { main: string; sub?: string | null; value?: number }[]) => rows.length
  ? `<table style="border-collapse:collapse;width:100%;max-width:680px;font-size:13px;margin-top:8px">
<thead><tr style="background:#f1f3f6"><th style="padding:6px 8px;text-align:left">${esc(title)}</th><th style="padding:6px 8px;text-align:right">Amount</th></tr></thead>
<tbody>${rows.map((r) => `<tr><td style="${cell}">${esc(r.main)}${r.sub ? `<br><span style="color:#667085;font-size:12px">${esc(r.sub)}</span>` : ""}</td><td style="${cell};text-align:right;white-space:nowrap">${r.value !== undefined ? esc(money0(r.value)) : ""}</td></tr>`).join("")}</tbody>
</table>`
  : "";

/** The day's Owner's report as an email (same figures and wording as the screen). */
export function eveningReportEmail(r: OwnerReport, opts: { companyName: string; date: string; appUrl?: string | null }): { subject: string; html: string } {
  const net = r.received.value - r.paidOut.value - r.expenses.value;
  const needs = r.quotes.awaitingApproval + r.visits.missed + r.leads.followOverdue;
  const day = fmtDate(opts.date);
  const base = opts.appUrl ? opts.appUrl.replace(/\/+$/, "") : null;
  const subject = `Today's report, ${day}: collected ${money0(r.received.value)}, invoiced ${money0(r.invoiced.value)} | ${opts.companyName}`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#16191f;line-height:1.5">
<p>Hello,</p>
<p>Here is what happened at ${esc(opts.companyName)} today, ${esc(day)}, and where the business stands now.</p>

${heading("Money")}
${tiles([
    tile("Invoiced", money0(r.invoiced.value), plural(r.invoiced.count, "invoice", "invoices")),
    tile("Collected", money0(r.received.value), plural(r.received.count, "receipt", "receipts"), r.received.value ? "good" : undefined),
    tile("Paid to vendors", money0(r.paidOut.value), `${plural(r.paidOut.count, "payment", "payments")}, bills booked ${moneyShort(r.bills.value)}`),
    tile("Expenses", money0(r.expenses.value), r.expenses.pending ? `${r.expenses.pending} waiting for approval` : plural(r.expenses.count, "entry", "entries"), r.expenses.pending ? "warn" : undefined),
  ])}
<p style="margin:4px 0">Cash in less cash out: <b style="color:${net < 0 ? "#b42318" : "#16191f"}">${esc(money0(net))}</b></p>

${heading("Sales")}
${tiles([
    tile("Quotes sent", String(r.quotes.sent), moneyShort(r.quotes.sentValue)),
    tile("Won", String(r.quotes.won), moneyShort(r.quotes.wonValue), r.quotes.won ? "good" : undefined),
    tile("Lost", String(r.quotes.lost), moneyShort(r.quotes.lostValue), r.quotes.lost ? "warn" : undefined),
    tile("Orders booked", String(r.orders.count), moneyShort(r.orders.value)),
  ])}
${list("Quotes won", r.quotes.wonList.map((q) => ({ main: `${q.number}, ${q.customer ?? "-"}`, sub: q.project, value: q.value })))}
${list("Orders booked", r.orders.list.map((o) => ({ main: `${o.number}, ${o.customer ?? "-"}`, sub: o.po ? `PO ${o.po}` : null, value: o.value })))}

${heading("Leads and site work")}
${tiles([
    tile("New leads", String(r.leads.created), r.leads.lost ? `${r.leads.lost} closed as lost` : `${r.leads.open} open in all`),
    tile("Site visits done", String(r.visits.done), `${r.visits.planned} planned today`),
    tile("Site surveys", String(r.surveys)),
    tile("Deliveries", String(r.deliveries), "Challans dated today"),
  ])}
${r.leads.list.length ? `<table style="border-collapse:collapse;width:100%;max-width:680px;font-size:13px;margin-top:8px">
<thead><tr style="background:#f1f3f6"><th style="padding:6px 8px;text-align:left">New leads</th><th style="padding:6px 8px;text-align:left">Source</th></tr></thead>
<tbody>${r.leads.list.map((l) => `<tr><td style="${cell}">${esc(`${l.number}, ${l.name}${l.company ? `, ${l.company}` : ""}`)}</td><td style="${cell}">${esc(l.source ?? "")}</td></tr>`).join("")}</tbody>
</table>` : ""}

${heading("Where the business stands now")}
${tiles([
    tile("To collect", moneyShort(r.position.receivable), `Overdue ${moneyShort(r.position.receivableOverdue)}, over 90 days ${moneyShort(r.position.receivableOver90)}`, r.position.receivableOverdue ? "bad" : "good"),
    tile("To pay", moneyShort(r.position.payable), `Overdue ${moneyShort(r.position.payableOverdue)}`, r.position.payableOverdue ? "warn" : undefined),
    tile("Open quotes", moneyShort(r.position.pipeline), `${r.position.pipelineCount} sent or in negotiation`),
    tile("Needs you", String(needs), `${r.quotes.awaitingApproval} quote approvals, ${r.leads.followOverdue} late follow-ups, ${r.visits.missed} missed visits`, needs ? "warn" : "good"),
  ])}
${list("Largest amounts to collect", r.position.topDebtors.map((d) => ({ main: d.name, sub: d.overdue ? `Overdue ${money0(d.overdue)}` : "Not overdue", value: d.netDue })))}

<p style="margin-top:20px">${base ? `Open the full report in the CRM: <a href="${esc(base)}/reports/owner">${esc(base)}/reports/owner</a>` : "Open Reports, then Owner's report in the CRM for the full view."}</p>
<p style="color:#667085;font-size:12px">Quotes count on the day they were sent, won or lost; orders, invoices, payments and expenses on their own dates.</p>
<p>Sirah Digital</p>
<p style="color:#9aa3af;font-size:11px">This email goes to the people chosen under Settings, Evening report email. An admin can change the list or switch it off there.</p>
</div>`;
  return { subject: subject.slice(0, 250), html };
}
