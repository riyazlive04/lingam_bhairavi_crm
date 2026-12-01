/**
 * Refill reminder history: every customer reminder the Refill & HPT Reminder Agent has sent. Maintainer: Sirah Digital.
 */
import { asc, inArray } from "drizzle-orm";
import { Settings2 } from "lucide-react";
import { getDb } from "@/db";
import { customers, refillReminders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canRead } from "@/lib/rbac";
import { reminderHistory } from "@/lib/refills";
import { qs } from "@/lib/url";
import { LinkButton, Select } from "@/components/ui";
import { Callout, FilterPills, ListEmpty, ListFilters, ListPage, Pagination } from "@/components/patterns";
import { ReminderHistoryTable } from "../_components/reminder-history";

export const metadata = { title: "Refill reminder history" };

const PAGE_SIZE = 50;
type SP = { customerId?: string; kind?: string; page?: string };

export default async function RefillRemindersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("refills");
  const sp = await searchParams;
  const db = await getDb();
  const customerId = Number(sp.customerId) || undefined;
  const kind = sp.kind === "refill" || sp.kind === "hpt" ? sp.kind : undefined;
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));

  const [{ rows, total }, customerList] = await Promise.all([
    reminderHistory(db, { customerId, kind, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    db.selectDistinct({ id: customers.id, name: customers.name }).from(customers)
      .where(inArray(customers.id, db.selectDistinct({ id: refillReminders.customerId }).from(refillReminders)))
      .orderBy(asc(customers.name)),
  ]);
  const base = { customerId: sp.customerId, kind };
  const filtered = !!(customerId || kind);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <ListPage
      back={{ href: customerId ? `/refills?customerId=${customerId}` : "/refills", label: "Refill tracker" }}
      title="Refill reminder history"
      subtitle="Every reminder sent to customers before a refill or pressure test was due, and every overdue notice."
      secondaryActions={canRead(user.role, "agents") && (
        <LinkButton variant="secondary" href="/agents" data-help="reminders-settings"><Settings2 className="icon-sm" aria-hidden /> Reminder days</LinkButton>
      )}
      notices={
        <Callout tone="info" title="How reminders work">
          The Refill &amp; HPT Reminder Agent checks every morning. It emails the customer on the days set by the admin (for example 45, 30, 15 and 2 days
          before the due date), then once more if the due date passes. Customers without an email address, or with automatic reminders turned off, are listed as Not emailed.
        </Callout>
      }
      filters={
        <>
          <div data-help="reminders-kind-filter"><FilterPills label="Filter by kind" items={[
            { label: "All", href: `/refills/reminders${qs(base, { kind: undefined })}`, active: !kind },
            { label: "Refill", href: `/refills/reminders${qs(base, { kind: "refill" })}`, active: kind === "refill" },
            { label: "Pressure test (HPT)", href: `/refills/reminders${qs(base, { kind: "hpt" })}`, active: kind === "hpt" },
          ]} /></div>
          <ListFilters searchName={false} activeCount={customerId ? 1 : 0} clearHref={`/refills/reminders${qs({ kind })}`} hidden={{ kind }}>
            <Select name="customerId" defaultValue={sp.customerId ?? ""} aria-label="Customer" data-help="reminders-customer-filter">
              <option value="">All customers</option>
              {customerList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </ListFilters>
        </>
      }
      density={false}
      resultSummary={`${total} reminder${total === 1 ? "" : "s"}`}
      isEmpty={rows.length === 0}
      empty={
        <ListEmpty filtered={filtered} noun="reminders" clearHref="/refills/reminders" title={filtered ? undefined : "No reminders sent yet"}>
          Reminders appear here once a customer&apos;s refill or pressure test comes within the reminder days.
        </ListEmpty>
      }
      pagination={<Pagination page={page} pages={pages} total={total} noun="reminders" href={(p) => `/refills/reminders${qs(base, { page: p > 1 ? p : undefined })}`} />}
    >
      <div data-help="reminders-list"><ReminderHistoryTable rows={rows} flush={false} /></div>
    </ListPage>
  );
}
