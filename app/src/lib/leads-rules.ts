/**
 * Leads: pure rules and labels (no database, no "server-only"), shared by pages, the lead agent and tests.
 * Maintainer: Sirah Digital.
 * Dates are 'YYYY-MM-DD' strings (IST calendar days).
 */
import { addDays, daysBetween } from "@/lib/format";

// ---------------------------------------------------------------- vocab
export const LEAD_STATUSES = ["new", "contacted", "quoted", "negotiation", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const OPEN_LEAD_STATUSES = ["new", "contacted", "quoted", "negotiation"] as const;
export const CLOSED_LEAD_STATUSES = ["won", "lost"] as const;

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  new: "New", contacted: "Contacted", quoted: "Quoted", negotiation: "Negotiation", won: "Won", lost: "Lost",
};
/** Colour meaning for StatusPill (lead statuses are not all in the shared vocabulary). */
export const LEAD_STATUS_SEMANTIC: Record<LeadStatus, "neutral" | "info" | "progress" | "warning" | "success" | "danger"> = {
  new: "info", contacted: "progress", quoted: "info", negotiation: "warning", won: "success", lost: "danger",
};

export const LEAD_SOURCES = ["walk_in", "phone", "google", "website", "referral", "existing_client", "branch", "cold_call", "other"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const LEAD_SOURCE_LABEL: Record<LeadSource, string> = {
  walk_in: "Walk-in",
  phone: "Phone call",
  google: "Google search",
  website: "Website",
  referral: "Referral",
  existing_client: "Existing client",
  branch: "Branch enquiry",
  cold_call: "Cold call",
  other: "Other",
};

export const LEAD_INTERESTS = ["product", "service", "project"] as const;
export type LeadInterest = (typeof LEAD_INTERESTS)[number];
export const LEAD_INTEREST_LABEL: Record<LeadInterest, string> = {
  product: "Product",
  service: "Service",
  project: "Project",
};
export const LEAD_INTEREST_HINT: Record<LeadInterest, string> = {
  product: "Buy items, e.g. 5 ABC extinguishers",
  service: "Refill, AMC, repair or testing",
  project: "Supply and install a system",
};

/** Ways an activity can be logged by a person. "status" rows are written by the system. */
/** v9: how the lead started. Introduction: we approached them (a new lead). Enquiry: they contacted us first. */
export const LEAD_TYPES = ["introduction", "enquiry"] as const;
export type LeadType = (typeof LEAD_TYPES)[number];
export const LEAD_TYPE_LABEL: Record<LeadType, string> = { introduction: "Introduction", enquiry: "Enquiry" };
export const LEAD_TYPE_HINT: Record<LeadType, string> = {
  introduction: "We introduced ourselves first: a new lead",
  enquiry: "They contacted us first with an enquiry",
};
export function leadTypeLabel(t: string | null | undefined): string {
  return t && t in LEAD_TYPE_LABEL ? LEAD_TYPE_LABEL[t as LeadType] : "Not set";
}

export const LEAD_ACTIVITY_MODES = ["call", "whatsapp", "visit", "email", "meeting", "note"] as const;
export type LeadActivityMode = (typeof LEAD_ACTIVITY_MODES)[number];
export const LEAD_ACTIVITY_LABEL: Record<string, string> = {
  call: "Call", whatsapp: "WhatsApp", visit: "Visit", email: "Email", meeting: "Meeting", note: "Note", status: "Status change",
};

export const LEAD_OUTCOMES = ["interested", "call_back", "not_reachable", "not_interested"] as const;
export type LeadOutcome = (typeof LEAD_OUTCOMES)[number];
export const LEAD_OUTCOME_LABEL: Record<LeadOutcome, string> = {
  interested: "Interested",
  call_back: "Asked to call back",
  not_reachable: "Not reachable",
  not_interested: "Not interested",
};

/** Branches offered when the source is "branch". Free text is allowed too. */
export const DEFAULT_BRANCHES = ["Chennai"] as const;

export function leadSourceLabel(s: string | null | undefined): string {
  return (s && LEAD_SOURCE_LABEL[s as LeadSource]) || "Other";
}
export function leadStatusLabel(s: string): string {
  return LEAD_STATUS_LABEL[s as LeadStatus] ?? s;
}
export function isOpenLead(status: string): boolean {
  return (OPEN_LEAD_STATUSES as readonly string[]).includes(status);
}

/** Notes text for an activity: the outcome (if any) goes first so it reads well in the timeline. */
export function composeActivityNote(outcome: string | null | undefined, notes: string | null | undefined): string | null {
  const o = outcome && LEAD_OUTCOME_LABEL[outcome as LeadOutcome];
  const n = notes?.trim();
  if (o && n) return `${o}. ${n}`;
  return o || n || null;
}

// ---------------------------------------------------------------- status sync with the quotation
/**
 * What a lead's status should become, given its linked quotation's status. Returns null for "no change".
 * - sent → quoted, negotiation → negotiation, won → won, lost → lost
 * - draft and expired change nothing (a draft is "quoted" already when it was created from the lead)
 * - a lead that is already won or lost is never moved back to quoted or negotiation
 */
export function leadStatusFromQuote(quoteStatus: string, leadStatus: string): LeadStatus | null {
  let target: LeadStatus | null = null;
  if (quoteStatus === "sent") target = "quoted";
  else if (quoteStatus === "negotiation") target = "negotiation";
  else if (quoteStatus === "won") target = "won";
  else if (quoteStatus === "lost") target = "lost";
  if (!target || target === leadStatus) return null;
  if ((leadStatus === "won" || leadStatus === "lost") && (target === "quoted" || target === "negotiation")) return null;
  return target;
}

/** Status after a quotation is created from the lead: new and contacted move to quoted, anything else stays. */
export function leadStatusAfterQuoteCreated(leadStatus: string): LeadStatus {
  return leadStatus === "new" || leadStatus === "contacted" ? "quoted" : (leadStatus as LeadStatus);
}

/** Status after a person logs an activity: a new lead becomes contacted. */
export function leadStatusAfterActivity(leadStatus: string, mode: string): LeadStatus {
  return leadStatus === "new" && mode !== "note" ? "contacted" : (leadStatus as LeadStatus);
}

// ---------------------------------------------------------------- numbers
/** Won divided by closed (won + lost), as a percentage. Null when nothing has closed. */
export function conversionRate(won: number, lost: number): number | null {
  const closed = won + lost;
  return closed > 0 ? (won / closed) * 100 : null;
}

export type SourceStat = { source: LeadSource; leads: number; won: number; lost: number; open: number; value: number; conversion: number | null };

/** Per source: leads, won, lost, open, estimated value of open leads, conversion. Sorted by leads, then won. */
export function statsBySource(rows: { source: string; status: string; estValue: number }[]): SourceStat[] {
  const map = new Map<LeadSource, SourceStat>();
  for (const r of rows) {
    const src = (LEAD_SOURCES as readonly string[]).includes(r.source) ? (r.source as LeadSource) : "other";
    const s = map.get(src) ?? { source: src, leads: 0, won: 0, lost: 0, open: 0, value: 0, conversion: null };
    s.leads++;
    if (r.status === "won") s.won++;
    else if (r.status === "lost") s.lost++;
    else { s.open++; s.value += Number(r.estValue) || 0; }
    map.set(src, s);
  }
  return [...map.values()]
    .map((s) => ({ ...s, conversion: conversionRate(s.won, s.lost) }))
    .sort((a, b) => b.leads - a.leads || b.won - a.won || a.source.localeCompare(b.source));
}

export type StageSummary = { status: LeadStatus; count: number; value: number };

/** Count and estimated value per stage, in pipeline order. */
export function pipelineSummary(rows: { status: string; estValue: number }[]): StageSummary[] {
  return LEAD_STATUSES.map((status) => {
    const list = rows.filter((r) => r.status === status);
    return { status, count: list.length, value: list.reduce((s, r) => s + (Number(r.estValue) || 0), 0) };
  });
}

// ---------------------------------------------------------------- follow-up rules
export type FollowUpState = "none" | "overdue" | "today" | "soon" | "later" | "closed";

/** Where a lead's next follow-up stands. Closed leads never need a follow-up. "soon" = within 7 days. */
export function followUpState(status: string, nextDate: string | null | undefined, today: string): FollowUpState {
  if (!isOpenLead(status)) return "closed";
  if (!nextDate) return "none";
  if (nextDate < today) return "overdue";
  if (nextDate === today) return "today";
  return nextDate <= addDays(today, 7) ? "soon" : "later";
}

/** True when the follow-up is due today or overdue (what the "Follow-up due" filter and the agent use). */
export function isFollowUpDue(status: string, nextDate: string | null | undefined, today: string): boolean {
  const s = followUpState(status, nextDate, today);
  return s === "overdue" || s === "today";
}

/** A new lead nobody has contacted, older than `hours`. */
export function isUncontacted(lead: { status: string; createdAt: Date | string }, activities: number, now: Date, hours: number): boolean {
  if (lead.status !== "new" || activities > 0) return false;
  const created = typeof lead.createdAt === "string" ? new Date(lead.createdAt) : lead.createdAt;
  return now.getTime() - created.getTime() > hours * 3600_000;
}

/** A quoted or negotiating lead with no activity for more than `days` (counted from the last activity, else creation). */
export function isQuotedIdle(status: string, lastActivity: string | null | undefined, createdOn: string, today: string, days: number): boolean {
  if (status !== "quoted" && status !== "negotiation") return false;
  const since = lastActivity && lastActivity > createdOn ? lastActivity : createdOn;
  return daysBetween(since, today) > days;
}

// ---------------------------------------------------------------- matching
/** Last 10 digits of a phone number (Indian mobile), or null when too short to compare. */
export function phoneKey(phone: string | null | undefined): string | null {
  const d = (phone ?? "").split(/[,/;]/)[0].replace(/\D/g, "");
  return d.length >= 8 ? d.slice(-10) : null;
}
export function emailKey(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  return e.includes("@") ? e : null;
}

/** Customers whose phone or email matches the enquiry. */
export function matchCustomers<T extends { phone: string | null; email: string | null }>(list: T[], phone: string | null | undefined, email: string | null | undefined): T[] {
  const p = phoneKey(phone), e = emailKey(email);
  if (!p && !e) return [];
  return list.filter((c) => (p != null && phoneKey(c.phone) === p) || (e != null && emailKey(c.email) === e));
}
