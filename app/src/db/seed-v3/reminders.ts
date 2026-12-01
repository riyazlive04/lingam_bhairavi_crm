/**
 * v3 seed for the refill reminder ladder: a short reminder history for a few demo customers whose
 * extinguishers are due soon or overdue, matching what the agent would have sent with the default
 * ladder (45, 30, 15 and 2 days before, then an expired notice). Idempotent: skips when any
 * refill_reminders row exists. Maintainer: Sirah Digital.
 */
import { asc, eq, sql } from "drizzle-orm";
import type { DB } from "../index";
import { customers, emailOutbox, extinguisherAssets, refillReminders } from "../schema";
import { addDays, daysBetween, todayIST } from "@/lib/format";
import { EXPIRED_STAGE, refillReminderEmail } from "@/lib/agents/refill-ladder";

const LADDER = [45, 30, 15, 2];

export async function seedRemindersDemo(db: DB): Promise<void> {
  const [have] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(refillReminders);
  if ((have?.n ?? 0) > 0) return;

  const today = todayIST();
  const groups = await db
    .select({
      customerId: extinguisherAssets.customerId,
      dueDate: extinguisherAssets.nextDueDate,
      units: sql<number>`coalesce(sum(${extinguisherAssets.qty}),0)`.mapWith(Number),
    })
    .from(extinguisherAssets)
    .where(sql`${extinguisherAssets.status} = 'active' and ${extinguisherAssets.nextDueDate} <= ${addDays(today, 45)} and ${extinguisherAssets.nextDueDate} >= ${addDays(today, -30)}`)
    .groupBy(extinguisherAssets.customerId, extinguisherAssets.nextDueDate)
    .orderBy(asc(extinguisherAssets.nextDueDate))
    .limit(5);

  for (const g of groups) {
    const [c] = await db.select().from(customers).where(eq(customers.id, g.customerId)).limit(1);
    if (!c) continue;
    const assets = await db
      .select({ extType: extinguisherAssets.extType, qty: extinguisherAssets.qty, location: extinguisherAssets.location })
      .from(extinguisherAssets)
      .where(sql`${extinguisherAssets.customerId} = ${g.customerId} and ${extinguisherAssets.nextDueDate} = ${g.dueDate} and ${extinguisherAssets.status} = 'active'`);
    const daysLeft = daysBetween(today, g.dueDate);
    // stages that would already have gone out, oldest first
    const stages = LADDER.filter((s) => s > daysLeft && s >= 0).sort((a, b) => b - a);
    if (daysLeft < -1) stages.push(EXPIRED_STAGE);
    for (const stage of stages) {
      const sentOn = stage === EXPIRED_STAGE ? addDays(g.dueDate, 1) : addDays(g.dueDate, -stage);
      if (sentOn > today) continue;
      const at = new Date(`${sentOn}T08:00:00+05:30`);
      let outboxId: number | null = null;
      if (c.email && c.autoReminders) {
        const tpl = refillReminderEmail({
          customerName: c.name, contactPerson: c.contactPerson, kind: "refill", dueDate: g.dueDate, daysLeft: daysBetween(sentOn, g.dueDate), stage,
          units: assets.map((a) => ({ extType: a.extType, qty: Number(a.qty), location: a.location })),
          company: { name: "Linga Bhairavi Enterprise", address: "Hosur, Tamil Nadu" },
        });
        const [row] = await db.insert(emailOutbox).values({
          to: c.email, subject: tpl.subject, body: tpl.html, status: "logged", agent: "refill_due", entityType: "customer", entityId: c.id, createdAt: at,
        }).returning({ id: emailOutbox.id });
        outboxId = row.id;
      }
      await db.insert(refillReminders)
        .values({ customerId: c.id, kind: "refill", dueDate: g.dueDate, stage, units: Number(g.units), emailOutboxId: outboxId, createdAt: at })
        .onConflictDoNothing();
    }
  }
}
