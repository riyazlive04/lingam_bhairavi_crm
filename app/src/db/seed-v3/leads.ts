/**
 * v3 demo leads (meeting 30 Nov 2026, topic 9: enquiry to closure). Maintainer: Sirah Digital.
 * 16 leads across every source and status: walk-ins, phone, Google, website, referral, existing clients,
 * the Chennai branch and cold calls, with call and visit history. A few are linked to the demo customers and
 * quotations so the journey card shows quotation, project and payment.
 * Idempotent: skips when any lead exists.
 */
import { guessLostCategory } from "@/lib/lost-reasons";
import { and, count, desc, eq } from "drizzle-orm";
import type { DB } from "../index";
import { customers, leadActivities, leads, projects, quotations, users } from "../schema";
import { addDays, todayIST } from "@/lib/format";
import { nextNumber } from "../../lib/sequence";

type Act = { daysAgo: number; mode: "call" | "whatsapp" | "visit" | "email" | "meeting" | "note" | "status"; notes: string; next?: number | null; by?: "sales" | "admin" };
type DemoLead = {
  name: string; company?: string; phone?: string; email?: string; city: string;
  source: "walk_in" | "phone" | "google" | "website" | "referral" | "existing_client" | "branch" | "cold_call" | "other";
  branch?: string; interest: "product" | "service" | "project"; requirement: string; estValue: number;
  status: "new" | "contacted" | "quoted" | "negotiation" | "won" | "lost";
  /** days ago the lead was captured (fractions allowed: 0.1 = about 2 hours ago) */
  createdDaysAgo: number;
  /** next follow-up, days from today (negative = overdue), null = none. Same for Act.next. */
  next?: number | null;
  owner?: "sales" | "admin" | null;
  lostReason?: string; closedDaysAgo?: number;
  /** demo customer to link (by exact name) */
  customer?: string;
  /** demo quotation to link (customer name + project name from seed.ts) */
  quote?: { customer: string; project: string };
  acts?: Act[];
};

const DEMO: DemoLead[] = [
  {
    name: "Karthikeyan R", company: "Sri Lakshmi Hardware Stores", phone: "+91 9842011457", city: "Hosur", source: "walk_in", interest: "product",
    requirement: "5 ABC 6 kg extinguishers for the shop and godown\nWants wall brackets and fixing.", estValue: 12500, status: "new", createdDaysAgo: 0.1, next: 1, owner: "sales",
  },
  {
    name: "Revathi S", company: "Hotel Saravana Residency", phone: "+91 9884412763", email: "fm@saravanaresidency.example.com", city: "Chennai", source: "branch", branch: "Chennai",
    interest: "service", requirement: "Refill of 18 CO2 and ABC extinguishers, due this month\nChennai branch note: client called, please call back.", estValue: 9000,
    status: "new", createdDaysAgo: 2, next: 1, owner: "sales",
  },
  {
    name: "Venkatesh M", company: "Annai Cold Storage", phone: "+91 9787120934", city: "Shoolagiri", source: "phone", interest: "service",
    requirement: "Hydro pressure testing of 30 cylinders before the fire NOC renewal", estValue: 15000, status: "new", createdDaysAgo: 0.2, next: 0, owner: "admin",
  },
  {
    name: "Arvind Menon", company: "Hosur IT Park, Tower 2", phone: "+91 9900345120", email: "arvind.menon@hosuritpark.example.com", city: "Hosur", source: "cold_call", interest: "project",
    requirement: "Fire alarm check and extinguisher audit for 3 floors\nOur team handed out cards at the reception.", estValue: 150000,
    status: "contacted", createdDaysAgo: 6, next: -1, owner: "sales",
    acts: [
      { daysAgo: 6, mode: "visit", notes: "Interested. Met the facility executive, left our card and brochure.", next: -3 },
      { daysAgo: 3, mode: "call", notes: "Asked to call back. Facility head on leave till Monday.", next: -1 },
    ],
  },
  {
    name: "Sundar Rajan", company: "Sri Kalyana Mahal (wedding hall)", phone: "+91 9443367812", city: "Krishnagiri", source: "google", interest: "project",
    requirement: "Hydrant, hose reel and extinguishers for an 800 seat wedding hall\nNeeds the fire NOC before the Thai season.", estValue: 450000,
    status: "contacted", createdDaysAgo: 4, next: 2, owner: "sales",
    acts: [
      { daysAgo: 4, mode: "call", notes: "Interested. Found us on Google. Hall is 2 floors, 1,200 sq m. Will share the approved plan on WhatsApp.", next: -1 },
      { daysAgo: 1, mode: "whatsapp", notes: "Plan received. Site visit planned this week.", next: 2 },
    ],
  },
  {
    name: "Priya Natarajan", company: "Little Flower Matriculation School", phone: "+91 9791204456", email: "office@littleflowerhosur.example.com", city: "Hosur", source: "referral",
    interest: "project", requirement: "Fire alarm for the new school block, 24 classrooms and a lab", estValue: 320000, status: "contacted", createdDaysAgo: 9, next: 3, owner: "admin",
    acts: [{ daysAgo: 8, mode: "meeting", notes: "Interested. Referred by Velan Hospital. Correspondent wants a site survey first.", next: 3, by: "admin" }],
  },
  {
    name: "Joseph Antony", company: "St. Mary's Church Hall", phone: "+91 9965023418", city: "Hosur", source: "other", interest: "product",
    requirement: "Extinguishers for the church hall and kitchen", estValue: 8000, status: "contacted", createdDaysAgo: 3, next: 0, owner: "sales",
    acts: [{ daysAgo: 2, mode: "call", notes: "Asked to call back after the parish meeting.", next: 0 }],
  },
  {
    name: "Ganesh Babu", company: "Anna Nagar Apartments Welfare Association", phone: "+91 9841178820", city: "Chennai", source: "branch", branch: "Chennai", interest: "service",
    requirement: "Refill of 40 extinguishers and new fire exit signage", estValue: 30000, status: "contacted", createdDaysAgo: 12, next: 5, owner: "sales",
    acts: [{ daysAgo: 10, mode: "email", notes: "Sent the refill rate card. Association meets on the first Sunday.", next: 5 }],
  },
  {
    name: "S. Palanisamy", company: "Kumaran Knit Exports", phone: "+91 9443158890", email: "projects@kumaranknit.example.com", city: "Tiruppur", source: "phone", interest: "project",
    requirement: "Sprinkler and hydrant for a new knitting unit\n2 floors, 40,000 sq ft. Buyer audit in March.", estValue: 1850000, status: "negotiation", createdDaysAgo: 40, next: 1, owner: "admin",
    acts: [
      { daysAgo: 38, mode: "call", notes: "Interested. Needs the system before the buyer audit.", next: -34, by: "admin" },
      { daysAgo: 32, mode: "visit", notes: "Site visit done with the engineer. Pump room location fixed.", next: -25, by: "admin" },
      { daysAgo: 6, mode: "meeting", notes: "Interested. Client wants ₹18.5 L brought down to ₹17.9 L. Checking margin on pipes.", next: 1, by: "admin" },
    ],
  },
  {
    name: "Dr. A. Kumaresan", company: "Velan Multispeciality Hospital", phone: "+91 9944781230", email: "admin@velanhospital.example.com", city: "Hosur", source: "existing_client",
    interest: "project", requirement: "Fire alarm upgrade for the OT and ICU block", estValue: 380000, status: "quoted", createdDaysAgo: 24, next: -3, owner: "sales",
    customer: "Velan Multispeciality Hospital", quote: { customer: "Velan Multispeciality Hospital", project: "Fire Alarm Upgrade, OT & ICU Block" },
    acts: [{ daysAgo: 23, mode: "visit", notes: "Interested. Walked the OT and ICU block with the administrator.", next: -21 }],
  },
  {
    name: "M. Rajasekar", company: "Green Valley Apartments Owners Association", phone: "+91 9790345678", email: "secretary@greenvalleyhosur.example.com", city: "Hosur", source: "website",
    interest: "service", requirement: "Annual extinguisher refilling for all 6 blocks", estValue: 42000, status: "quoted", createdDaysAgo: 14, next: 2, owner: "sales",
    customer: "Green Valley Apartments Owners Association", quote: { customer: "Green Valley Apartments Owners Association", project: "Annual Extinguisher Refilling" },
    acts: [{ daysAgo: 13, mode: "call", notes: "Interested. Website form. Secretary wants the price per cylinder.", next: -11 }],
  },
  {
    name: "R. Saravanan", company: "Sri Murugan Auto Components Pvt Ltd", phone: "+91 9443012345", city: "Hosur", source: "existing_client", interest: "project",
    requirement: "Networked fire alarm for the admin block and plant", estValue: 1100000, status: "negotiation", createdDaysAgo: 38, next: -1, owner: "sales",
    customer: "Sri Murugan Auto Components Pvt Ltd", quote: { customer: "Sri Murugan Auto Components Pvt Ltd", project: "Networked Fire Alarm, Admin & Plant" },
    acts: [{ daysAgo: 36, mode: "meeting", notes: "Interested. Existing refill client asked for a fire alarm proposal.", next: -34 }],
  },
  {
    name: "Deepa Raghunath", company: "Sunrise Tech Parks Pvt Ltd", phone: "+91 9886523410", city: "Bengaluru", source: "cold_call", interest: "project",
    requirement: "Fire alarm for Tower B, 8 loops", estValue: 2400000, status: "won", createdDaysAgo: 75, closedDaysAgo: 60, next: null, owner: "admin",
    customer: "Sunrise Tech Parks Pvt Ltd", quote: { customer: "Sunrise Tech Parks Pvt Ltd", project: "8-Loop Networked Fire Alarm, Tower B" },
    acts: [{ daysAgo: 74, mode: "visit", notes: "Interested. Cold visit at the IT park, met the facility head.", next: -70, by: "admin" }],
  },
  {
    name: "Hitesh Jain", company: "Shree Ganesh Polymers", phone: "+91 9363012987", city: "Hosur", source: "referral", interest: "product",
    requirement: "Extinguishers for the new moulding unit", estValue: 65000, status: "won", createdDaysAgo: 52, closedDaysAgo: 45, next: null, owner: "sales",
    customer: "Shree Ganesh Polymers", quote: { customer: "Shree Ganesh Polymers", project: "Fire Extinguisher Supply, New Moulding Unit" },
    acts: [{ daysAgo: 50, mode: "call", notes: "Interested. Referred by Tamil Nadu Bearings.", next: -47 }],
  },
  {
    name: "Mahesh Kumar", company: "Mahesh Medicals", phone: "+91 9600231178", city: "Hosur", source: "walk_in", interest: "product",
    requirement: "2 ABC 4 kg extinguishers with stands", estValue: 5200, status: "won", createdDaysAgo: 21, closedDaysAgo: 20, next: null, owner: "sales",
    acts: [{ daysAgo: 20, mode: "note", notes: "Paid at the counter and took delivery." }],
  },
  {
    name: "S. Meenakshi", company: "Krishnagiri Agro Foods Pvt Ltd", phone: "+91 9787034512", city: "Krishnagiri", source: "google", interest: "project",
    requirement: "Hydrant system for the cold storage", estValue: 900000, status: "lost", createdDaysAgo: 130, closedDaysAgo: 100, next: null, owner: "sales",
    lostReason: "Price higher than a competitor by about 8%",
    customer: "Krishnagiri Agro Foods Pvt Ltd", quote: { customer: "Krishnagiri Agro Foods Pvt Ltd", project: "Hydrant System, Cold Storage" },
  },
  {
    name: "Rafiq Ahmed", company: "Hotel Green Park", phone: "+91 9944120076", city: "Hosur", source: "cold_call", interest: "service",
    requirement: "AMC for 25 extinguishers", estValue: 24000, status: "lost", createdDaysAgo: 45, closedDaysAgo: 30, next: null, owner: "sales",
    lostReason: "Already has a 2 year AMC with another vendor",
    acts: [{ daysAgo: 44, mode: "call", notes: "Not interested. AMC with another vendor till next year." }],
  },
];

export async function seedLeadsDemo(db: DB): Promise<void> {
  const [{ n }] = await db.select({ n: count() }).from(leads);
  if (Number(n) > 0) return;

  const userId = async (email: string) => (await db.select({ id: users.id }).from(users).where(eq(users.email, email)))[0]?.id ?? null;
  const ids = { sales: await userId("sales@lbe.demo"), admin: await userId("admin@lbe.demo") };
  const customerId = async (name: string) => (await db.select({ id: customers.id }).from(customers).where(eq(customers.name, name)))[0]?.id ?? null;
  const today = todayIST();
  const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86400_000);

  // oldest first, so numbers follow the capture order
  for (const d of [...DEMO].sort((a, b) => b.createdDaysAgo - a.createdDaysAgo)) {
    const created = at(d.createdDaysAgo);
    const custId = d.customer ? await customerId(d.customer) : null;
    let quotationId: number | null = null, projectId: number | null = null;
    if (d.quote) {
      const qc = await customerId(d.quote.customer);
      const [q] = qc ? await db.select({ id: quotations.id }).from(quotations)
        .where(and(eq(quotations.customerId, qc), eq(quotations.projectName, d.quote.project))).orderBy(desc(quotations.id)).limit(1) : [];
      quotationId = q?.id ?? null;
      if (quotationId && d.status === "won") {
        const [p] = await db.select({ id: projects.id }).from(projects).where(eq(projects.quotationId, quotationId)).orderBy(desc(projects.id)).limit(1);
        projectId = p?.id ?? null;
      }
    }
    const owner = d.owner === undefined ? ids.sales : d.owner ? ids[d.owner] : null;
    const closed = d.status === "won" || d.status === "lost";
    const number = await nextNumber(db, "lead", addDays(today, -Math.floor(d.createdDaysAgo)));
    const [row] = await db.insert(leads).values({
      number, name: d.name, company: d.company ?? null, phone: d.phone ?? null, email: d.email ?? null, city: d.city,
      // demo: outbound sources are introductions (we approached them), the rest are enquiries
      leadOfId: owner ?? ids.sales,
      leadType: d.source === "cold_call" || d.source === "referral" || d.source === "existing_client" ? "introduction" : "enquiry",
      source: d.source, branch: d.branch ?? null, interest: d.interest, requirement: d.requirement, estValue: d.estValue, status: d.status,
      ownerId: owner, nextFollowUpDate: closed || d.next == null ? null : addDays(today, d.next),
      customerId: custId, quotationId, projectId, lostReason: d.lostReason ?? null, lostCategory: guessLostCategory(d.lostReason), createdBy: owner ?? ids.sales,
      createdAt: created, closedAt: closed ? at(d.closedDaysAgo ?? 0) : null,
    }).returning({ id: leads.id });

    const acts: Act[] = [...(d.acts ?? [])];
    if (quotationId) acts.push({ daysAgo: Math.max(0, Math.floor(d.createdDaysAgo) - 3), mode: "status", notes: "Quotation created. Quoted" });
    if (d.status === "won") acts.push({ daysAgo: d.closedDaysAgo ?? 0, mode: "status", notes: quotationId ? "Won: quotation marked won" : "Contacted to Won" });
    if (d.status === "lost") acts.push({ daysAgo: d.closedDaysAgo ?? 0, mode: "status", notes: `Lost: ${d.lostReason ?? "no reason given"}` });
    if (acts.length) {
      await db.insert(leadActivities).values(acts.map((a) => ({
        leadId: row.id, date: addDays(today, -a.daysAgo), mode: a.mode, notes: a.notes,
        nextDate: a.next == null ? null : addDays(today, a.next), userId: a.mode === "status" ? null : ids[a.by ?? "sales"],
        createdAt: at(a.daysAgo),
      })));
    }
  }
}
