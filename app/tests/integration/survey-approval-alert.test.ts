import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { alerts, emailOutbox, siteSurveys, users } from "@/db/schema";
import {
  SURVEY_ALERT_AGENT, closeSurveyApprovalAlert, notifySurveyAwaitingApproval, surveyAlertKey,
} from "@/app/(app)/site-surveys/_lib/approval-alert";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let survey: typeof siteSurveys.$inferSelect;

beforeAll(async () => {
  t = await freshSeededDb();
  const [s] = await t.db.insert(siteSurveys).values({ number: "SS/TEST/9", projectName: "Warehouse block B", groupCode: "G", subdivision: "G-2" }).returning();
  survey = s;
});
afterAll(async () => { await t?.close(); });

const alertRow = async () => (await t.db.select().from(alerts).where(eq(alerts.dedupeKey, surveyAlertKey(survey.id))))[0];

describe("survey sent for approval tells the owner", () => {
  it("raises one open admin alert linking to the survey, and emails each active admin", async () => {
    const r = await notifySurveyAwaitingApproval(t.db, survey, "Arun (Site engineer)");
    const a = await alertRow();
    expect(a).toMatchObject({
      agent: SURVEY_ALERT_AGENT, status: "open", assignedRole: "admin", link: `/site-surveys/${survey.id}`,
      entityType: "site_survey", entityId: survey.id,
    });
    expect(a.title).toBe("Site survey SS/TEST/9 waiting for your approval");
    expect(a.message).toContain("Warehouse block B");
    expect(a.message).toContain("Arun (Site engineer)");

    const admins = await t.db.select().from(users).where(and(eq(users.role, "admin"), eq(users.active, true)));
    const mails = await t.db.select().from(emailOutbox).where(and(eq(emailOutbox.agent, SURVEY_ALERT_AGENT), eq(emailOutbox.entityId, survey.id)));
    expect(r.emails).toBe(admins.length);
    expect(mails.map((m) => m.to).sort()).toEqual(admins.map((u) => u.email).sort());
    expect(mails[0].subject).toBe(a.title);
  });

  it("sending again keeps a single alert and reopens it if it was closed", async () => {
    await closeSurveyApprovalAlert(t.db, survey.id);
    expect((await alertRow()).status).toBe("done");
    await notifySurveyAwaitingApproval(t.db, survey, "Arun");
    const rows = await t.db.select().from(alerts).where(eq(alerts.dedupeKey, surveyAlertKey(survey.id)));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("open");
    expect(rows[0].resolvedAt).toBeNull();
  });

  it("approval closes the alert", async () => {
    await closeSurveyApprovalAlert(t.db, survey.id);
    const a = await alertRow();
    expect(a.status).toBe("done");
    expect(a.resolvedAt).not.toBeNull();
  });
});
