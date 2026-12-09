/**
 * Tells the owner a site survey is waiting for approval (2 Dec 2026 meeting: the team fills the survey,
 * sends it, the owner reviews it). One bell alert per survey for admins, plus an email to each active admin.
 * The alert is closed when the survey is approved. Maintainer: Sirah Digital.
 */
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { alerts, customers, users } from "@/db/schema";
import { flushOutbox, queueEmail } from "@/lib/email";

/** agent column of the alert and the outbox: not a scheduled agent, so the daily run never auto-closes it */
export const SURVEY_ALERT_AGENT = "site_survey";
export const surveyAlertKey = (surveyId: number) => `svy:approve:${surveyId}`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type SurveyLike = { id: number; number: string; projectName: string; customerId: number | null; groupCode: string | null; subdivision: string | null };

export async function notifySurveyAwaitingApproval(db: DB, s: SurveyLike, sentBy: string): Promise<{ alert: boolean; emails: number }> {
  const [cust] = s.customerId ? await db.select({ name: customers.name }).from(customers).where(eq(customers.id, s.customerId)) : [];
  const where = [cust?.name, s.projectName].filter(Boolean).join(" · ");
  const occupancy = s.subdivision ?? s.groupCode;
  const title = `Site survey ${s.number} waiting for your approval`.slice(0, 200);
  const message = `${where}${occupancy ? ` (occupancy ${occupancy})` : ""}. Sent by ${sentBy}. Check the recommended systems and approve as is, or change and approve.`;
  const link = `/site-surveys/${s.id}`;
  const content = { severity: "warning", title, message, link, entityType: "site_survey", entityId: s.id, assignedRole: "admin" as const };

  await db.insert(alerts)
    .values({ agent: SURVEY_ALERT_AGENT, dedupeKey: surveyAlertKey(s.id), status: "open", ...content })
    .onConflictDoUpdate({ target: alerts.dedupeKey, set: { ...content, status: "open", snoozedUntil: null, resolvedAt: null } });

  const admins = await db.select({ email: users.email }).from(users).where(and(eq(users.role, "admin"), eq(users.active, true)));
  const appUrl = process.env.APP_URL ?? null;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#16191f;line-height:1.5">
<p>Hello,</p>
<p>${esc(sentBy)} has sent site survey <b>${esc(s.number)}</b> for your approval.</p>
<p>${esc(where)}${occupancy ? ` (occupancy ${esc(occupancy)})` : ""}</p>
<p>${appUrl ? `<a href="${esc(appUrl)}${link}">Open the survey</a> to check the recommended systems and approve it.` : "Open it under Site survey &amp; NBC in the CRM to check the recommended systems and approve it."}</p>
<p>Sirah Digital</p>
</div>`;
  let emails = 0;
  for (const a of admins.slice(0, 10)) {
    if (!a.email) continue;
    await queueEmail(db, { to: a.email, subject: title, html, agent: SURVEY_ALERT_AGENT, entityType: "site_survey", entityId: s.id });
    emails++;
  }
  if (emails) {
    try { await flushOutbox(db, 5); } catch { /* the daily run retries queued emails */ }
  }
  return { alert: true, emails };
}

/** Closes the "waiting for approval" alert (survey approved). */
export async function closeSurveyApprovalAlert(db: DB, surveyId: number) {
  await db.update(alerts).set({ status: "done", resolvedAt: new Date(), snoozedUntil: null })
    .where(and(eq(alerts.dedupeKey, surveyAlertKey(surveyId)), inArray(alerts.status, ["open", "snoozed"])));
}
