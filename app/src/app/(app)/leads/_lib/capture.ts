/** Leads module: input rules shared by the capture form and the enquiry webhook. Maintainer: Sirah Digital. */
import "server-only";
import { z } from "zod";
import type { DB } from "@/db";
import { leads } from "@/db/schema";
import { audit } from "@/lib/audit";
import { round2 } from "@/lib/format";
import { LEAD_INTERESTS, LEAD_SOURCES, LEAD_TYPES } from "@/lib/leads";
import { nextNumber } from "@/lib/sequence";
import { PHONE_MESSAGE, isValidPhone } from "@/lib/phone";
import { UserError, zMoney, zOptDate, zOptId, zOptText, zText } from "../../projects/_lib/forms";

const zEmail = z.preprocess((v) => (v === "" || v == null ? undefined : String(v).trim()), z.string().email("Enter a valid email").max(160).optional());

export const LeadInput = z.object({
  leadType: z.enum(LEAD_TYPES, { message: "Choose Introduction or Enquiry" }),
  leadOfId: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number({ message: "Choose whose lead this is (Lead of)" }).int().positive()),
  name: zText(200, "Name"),
  company: zOptText(200),
  phone: zOptText(30).refine((v) => v == null || isValidPhone(v), PHONE_MESSAGE),
  email: zEmail,
  city: zOptText(80),
  source: z.enum(LEAD_SOURCES, { message: "Choose where the enquiry came from" }),
  branch: zOptText(60),
  interest: z.enum(LEAD_INTERESTS, { message: "Choose product, service or project" }),
  requirement: zOptText(4000),
  estValue: zMoney,
  ownerId: zOptId,
  nextFollowUpDate: zOptDate,
  customerId: zOptId,
});
export type LeadData = z.infer<typeof LeadInput>;
type LeadFields = Omit<LeadData, "ownerId" | "customerId" | "nextFollowUpDate" | "leadOfId"> & { ownerId?: number; customerId?: number; nextFollowUpDate?: string; leadOfId?: number | null };

export function leadValues(d: LeadFields) {
  return {
    leadType: d.leadType, leadOfId: d.leadOfId ?? null, name: d.name, company: d.company ?? null, phone: d.phone ?? null, email: d.email ?? null, city: d.city ?? null,
    source: d.source, branch: d.source === "branch" ? d.branch ?? null : null, interest: d.interest, requirement: d.requirement ?? null,
    estValue: round2(d.estValue), ownerId: d.ownerId ?? null, nextFollowUpDate: d.nextFollowUpDate ?? null, customerId: d.customerId ?? null,
  };
}

export function requireContact(d: { phone?: string; email?: string }) {
  if (!d.phone && !d.email) throw new UserError("Add a phone number or an email so the team can call back");
}

/** What an outside system may send. Owner, Lead of, customer and follow-up date are the team's call, so they are not accepted. */
export const WebhookLeadInput = LeadInput.omit({ ownerId: true, customerId: true, nextFollowUpDate: true, leadOfId: true }).extend({
  source: z.enum(LEAD_SOURCES, { message: `source must be one of: ${LEAD_SOURCES.join(", ")}` }).default("website"),
  interest: z.enum(LEAD_INTERESTS, { message: `interest must be one of: ${LEAD_INTERESTS.join(", ")}` }).default("product"),
  // a website or phone-system lead is the customer contacting us first
  leadType: z.enum(LEAD_TYPES, { message: `leadType must be one of: ${LEAD_TYPES.join(", ")}` }).default("enquiry"),
});

/** Save an enquiry sent by another system (website form, phone system). No session: the audit actor is null. */
export async function captureLead(db: DB, raw: unknown, via: string): Promise<{ id: number; number: string }> {
  const d = WebhookLeadInput.parse(raw);
  requireContact(d);
  const created = await db.transaction(async (tx) => {
    const number = await nextNumber(tx as unknown as DB, "lead");
    const [row] = await tx.insert(leads).values({ ...leadValues(d), number, status: "new", createdBy: null }).returning({ id: leads.id });
    return { id: row.id, number };
  });
  await audit(db, null, "create", "lead", created.id, { number: created.number, leadType: d.leadType, source: d.source, via });
  return created;
}
