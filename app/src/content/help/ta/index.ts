/**
 * Tamil translations of the in-app help (screen intros, topic titles, summaries, steps and tips),
 * keyed by route and topic id. Loaded on demand only when a user picks Tamil. Any missing text falls
 * back to English (see ../i18n.ts). Maintainer: Sirah Digital.
 */
import { mergeTranslations, type HelpTranslations } from "../i18n";
import { taSellDeliver } from "./sell-deliver";
import { taBuyMoney } from "./buy-money";
import { taProjectsServiceAdmin } from "./projects-service-admin";
import { taRemindersSecurity } from "./v3-reminders-security";
import { taAdvisor } from "./v3-advisor";
import { taLeads } from "./v3-leads";
import { taTally } from "./v3-tally";
import { taNbc } from "./v3-nbc";

export const HELP_TA: HelpTranslations = mergeTranslations([taSellDeliver, taBuyMoney, taProjectsServiceAdmin, taRemindersSecurity, taAdvisor, taLeads, taTally, taNbc]);
