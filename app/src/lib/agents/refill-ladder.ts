/**
 * Refill reminder ladder: pure rules and the customer email for the Refill & HPT Reminder Agent.
 * No database, no "server-only", so unit tests can import it. Maintainer: Sirah Digital.
 *
 * The admin sets up to 5 reminder days (for example 45, 30, 15 and 2 days before the due date; 0 = off).
 * Each day the agent asks `stageToSend` which reminder (if any) is due for one customer + kind + due date.
 * After the due date passes, one "expired" notice is sent (stage -1).
 */
import { fmtDate } from "@/lib/format";
import type { CompanyInfo } from "./types";

/** Stage number stored in refill_reminders for the one-time expired notice. */
export const EXPIRED_STAGE = -1;
/** Expired notices to customers are only emailed when the due date passed within this many days (avoids emailing about very old records on the first run). */
export const EXPIRED_EMAIL_MAX_DAYS = 60;
export const REMINDER_SLOTS = 5;

export type ReminderKind = "refill" | "hpt";

/** Reminder days from the agent params: positive values only, no duplicates, largest first. */
export function ladderFromParams(params: Record<string, number>): number[] {
  const out = new Set<number>();
  for (let i = 1; i <= REMINDER_SLOTS; i++) {
    const v = Math.floor(Number(params[`reminder${i}Days`] ?? 0));
    if (Number.isFinite(v) && v > 0) out.add(v);
  }
  return [...out].sort((a, b) => b - a);
}

/**
 * Which reminder stage to send today, or null when nothing is due.
 * - daysLeft < 0 (due date passed): the expired notice (-1), once.
 * - otherwise the latest applicable stage: the smallest ladder value that is >= daysLeft.
 *   It is skipped when that stage, or any later one (closer to the due date), was already sent.
 *   So a customer picked up late gets only the most recent reminder, never several at once.
 */
export function stageToSend(ladder: number[], daysLeft: number, sentStages: Iterable<number>): number | null {
  const sent = new Set(sentStages);
  if (daysLeft < 0) return sent.has(EXPIRED_STAGE) ? null : EXPIRED_STAGE;
  const applicable = ladder.filter((s) => s >= daysLeft);
  if (!applicable.length) return null;
  const stage = Math.min(...applicable);
  for (const s of sent) if (s >= 0 && s <= stage) return null;
  return stage;
}

/** Plain-English stage label for screens and emails. */
export function stageLabel(stage: number): string {
  if (stage === EXPIRED_STAGE) return "Expired notice";
  if (stage === 0) return "On the due date";
  return `${stage} day${stage === 1 ? "" : "s"} before`;
}

export const KIND_LABEL: Record<ReminderKind, string> = { refill: "Refill", hpt: "Pressure test (HPT)" };

export type ReminderUnit = { extType: string; qty: number; location: string | null };

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** "in 15 days", "today", "2 days ago" */
export function describeDaysLeft(daysLeft: number): string {
  if (daysLeft === 0) return "today";
  if (daysLeft === 1) return "tomorrow";
  if (daysLeft > 1) return `in ${daysLeft} days`;
  const late = -daysLeft;
  return `${late} day${late === 1 ? "" : "s"} ago`;
}

/** Friendly customer email for one reminder stage (refill or HPT). Plain HTML with inline styles. */
export function refillReminderEmail(opts: {
  customerName: string;
  contactPerson?: string | null;
  kind: ReminderKind;
  dueDate: string;
  daysLeft: number;
  stage: number;
  units: ReminderUnit[];
  company: CompanyInfo;
}): { subject: string; html: string; text: string } {
  const { company, kind, dueDate, daysLeft, units } = opts;
  const expired = opts.stage === EXPIRED_STAGE || daysLeft < 0;
  const total = units.reduce((s, u) => s + (Number(u.qty) || 1), 0);
  const what = kind === "refill" ? "refill" : "pressure test (HPT)";
  const extinguishers = `${total} fire extinguisher${total === 1 ? "" : "s"}`;
  const subject = expired
    ? `Overdue: ${extinguishers} ${what} was due on ${fmtDate(dueDate)} | ${company.name}`
    : `Reminder: ${extinguishers} ${what} due on ${fmtDate(dueDate)} | ${company.name}`;
  const greet = opts.contactPerson ? `Dear ${opts.contactPerson},` : "Dear Sir/Madam,";
  const intro = expired
    ? `Our records show that the ${what} of ${extinguishers} at ${opts.customerName} was due on ${fmtDate(dueDate)} (${describeDaysLeft(daysLeft)}) and has not been done yet. ` +
      "An extinguisher that is past its due date may not work in an emergency and may not pass a fire safety inspection."
    : `This is a friendly reminder that the ${what} of ${extinguishers} at ${opts.customerName} is due on ${fmtDate(dueDate)}, ${describeDaysLeft(daysLeft)}.`;
  const ask = expired
    ? "Please reply to this email or call us today so we can book the visit as soon as possible."
    : "Please reply to this email or call us to book a convenient date for our team to visit.";
  const contactBits = [company.phone && `Phone: ${company.phone}`, company.email && `Email: ${company.email}`].filter(Boolean) as string[];
  const cell = "padding:6px 8px;border-bottom:1px solid #e3e6eb";
  const rows = units
    .map((u) => `<tr><td style="${cell}">${esc(u.extType)}</td><td style="${cell};text-align:right">${Number(u.qty) || 1}</td><td style="${cell}">${esc(u.location || "-")}</td></tr>`)
    .join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#16191f;line-height:1.5">
<p>${esc(greet)}</p>
<p>${esc(intro)}</p>
<table style="border-collapse:collapse;width:100%;max-width:620px;font-size:13px">
<thead><tr style="background:#f1f3f6"><th style="padding:6px 8px;text-align:left">Extinguisher</th><th style="padding:6px 8px;text-align:right">Qty</th><th style="padding:6px 8px;text-align:left">Location</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<p style="margin-top:16px"><b>Due date:</b> ${esc(fmtDate(dueDate))} (${esc(describeDaysLeft(daysLeft))})</p>
<p>${esc(ask)}</p>
<p>Thank you,<br><b>${esc(company.name)}</b>${company.address ? `<br>${esc(company.address)}` : ""}${contactBits.length ? `<br>${esc(contactBits.join(" | "))}` : ""}</p>
<p style="color:#9aa3af;font-size:11px">This is an automatic reminder from ${esc(company.name)}. If the work is already booked or done, please ignore this email.</p>
</div>`;
  const text = [
    greet, "", intro, "",
    ...units.map((u) => `- ${Number(u.qty) || 1} x ${u.extType}${u.location ? `, ${u.location}` : ""}`),
    "", `Due date: ${fmtDate(dueDate)} (${describeDaysLeft(daysLeft)})`, "", ask, "", "Thank you,", company.name,
  ].join("\n");
  return { subject: subject.slice(0, 250), html, text };
}
