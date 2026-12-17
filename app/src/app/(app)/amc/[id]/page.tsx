import Link from "@/components/link";
import { canWrite, hrefIfReadable } from "@/lib/rbac";
import { newExpenseHref } from "@/lib/expense-targets";
import { CostCard } from "../../expenses/_components/cost-card";
import { notFound } from "next/navigation";
import { and, asc, count, desc, eq, ne } from "drizzle-orm";
import { Ban, CalendarClock, ClipboardCheck, FileSpreadsheet, FileText, FireExtinguisher, Pencil, Plus, Printer, Receipt, RefreshCw, UserCog, Wallet, Wrench } from "lucide-react";
import { getDb } from "@/db";
import { amcContracts, amcVisits, customers, extinguisherAssets, projects, serviceCalls, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDateTime, money, todayIST } from "@/lib/format";
import {
  BILLING_FREQUENCIES, COVERAGE, billingSchedule, checklistStats, effectiveAmcStatus, expiryInfo, nextBillablePeriod, renewalDates, slaState,
  type BillingPeriod,
} from "@/lib/amc";
import { groupBySite, sheetDate, splitExtType } from "@/lib/amc-extinguishers";
import { amcPeriodInvoices, unlinkedAmcInvoices, type AmcPeriodInvoice } from "@/lib/amc-billing";
import { Field, Flash, Input, LinkButton, Select, Textarea } from "@/components/ui";
import {
  Callout, ConfirmButton, DetailPage, KeyValueGrid, MenuLink, MetaChip, Metric, ResponsiveTable, SectionCard, StatusPill, Tabs, activeTab,
  type Column, type TabItem,
} from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { ExpiryPill, SystemChips } from "../_components/system-chips";
import { amcAccess } from "../_lib/access";
import { assignContractEngineer, cancelContract, renewContract } from "../actions";
import { salespersonNames } from "@/lib/salesperson-server";

export const metadata = { title: "AMC contract" };

export default async function ContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; tab?: string }> }) {
  const user = await requireUser("amc", "contracts");
  const { id } = await params;
  const sp = await searchParams;
  const cid = Number(id);
  if (!Number.isInteger(cid) || cid <= 0) notFound();
  const db = await getDb();
  const [row] = await db
    .select({ c: amcContracts, customerName: customers.name, customerPhone: customers.phone, projectName: projects.name, projectCode: projects.code, engineerName: users.name })
    .from(amcContracts)
    .innerJoin(customers, eq(customers.id, amcContracts.customerId))
    .leftJoin(projects, eq(projects.id, amcContracts.projectId))
    .leftJoin(users, eq(users.id, amcContracts.engineerId))
    .where(eq(amcContracts.id, cid))
    .limit(1);
  if (!row) notFound();
  const c = row.c;
  const today = todayIST();
  const acc = amcAccess(user);
  const spName = c.salespersonId ? (await salespersonNames(db, [c.salespersonId])).get(c.salespersonId) ?? null : null; // v9

  const [visits, calls, renewedAs, renewalOf, engineerList, periodInvoices, unlinked, [extCount]] = await Promise.all([
    db.select({ v: amcVisits, engineerName: users.name }).from(amcVisits).leftJoin(users, eq(users.id, amcVisits.engineerId))
      .where(eq(amcVisits.contractId, cid)).orderBy(asc(amcVisits.scheduledDate), asc(amcVisits.id)),
    db.select({ id: serviceCalls.id, number: serviceCalls.number, status: serviceCalls.status, priority: serviceCalls.priority, description: serviceCalls.description,
      raisedAt: serviceCalls.raisedAt, dueBy: serviceCalls.dueBy, resolvedAt: serviceCalls.resolvedAt, chargeable: serviceCalls.chargeable, chargeAmount: serviceCalls.chargeAmount })
      .from(serviceCalls).where(eq(serviceCalls.contractId, cid)).orderBy(desc(serviceCalls.raisedAt)).limit(50),
    // a cancelled renewal does not count: the contract can be renewed again
    db.select({ id: amcContracts.id, number: amcContracts.number, status: amcContracts.status }).from(amcContracts).where(and(eq(amcContracts.renewalOf, cid), ne(amcContracts.status, "cancelled"))),
    c.renewalOf ? db.select({ id: amcContracts.id, number: amcContracts.number }).from(amcContracts).where(eq(amcContracts.id, c.renewalOf)) : Promise.resolve([]),
    acc.manage ? db.select({ id: users.id, name: users.name }).from(users).where(and(eq(users.role, "engineer"), eq(users.active, true))).orderBy(asc(users.name)) : Promise.resolve([]),
    acc.money ? amcPeriodInvoices(db, cid) : Promise.resolve([] as AmcPeriodInvoice[]),
    acc.money ? unlinkedAmcInvoices(db, cid, c.number) : Promise.resolve([] as { id: number; number: string }[]),
    db.select({ n: count() }).from(extinguisherAssets).where(and(eq(extinguisherAssets.contractId, cid), eq(extinguisherAssets.status, "active"))),
  ]);
  const extTotal = Number(extCount?.n ?? 0);

  const status = effectiveAmcStatus(c.status, c.endDate, today);
  const exp = expiryInfo(c.endDate, today);
  const live = status === "active" || status === "expired";
  const periods = billingSchedule(c.startDate, c.endDate, Number(c.value), c.billingFrequency);
  // one live invoice per billing period: the next one to bill is the earliest unbilled period that has started
  const billedOn = new Map(periodInvoices.map((i) => [i.periodIndex, i]));
  const nextPer = nextBillablePeriod(periods, new Set(billedOn.keys()), today);
  const canBill = acc.money && acc.billing && live && Number(c.value) > 0;
  const done = visits.filter((v) => v.v.status === "done").length;
  const planned = visits.filter((v) => v.v.status !== "cancelled").length;
  const renew = renewalDates(c.endDate);
  const invoiceHrefFor = (index: number) => `/billing/invoices/new?customerId=${c.customerId}&amcId=${c.id}&amcPeriod=${index}`;
  const callHref = `/service-calls/new?customerId=${c.customerId}&contractId=${c.id}`;
  const now = new Date();
  const lateVisits = visits.filter(({ v }) => v.status === "scheduled" && v.scheduledDate < today);
  // The next visit an engineer can record: the earliest scheduled or missed one.
  const nextVisit = visits.find(({ v }) => v.status === "scheduled" || v.status === "missed");
  const canRecord = acc.write && live;
  const canEdit = acc.edit && c.status !== "cancelled" && c.status !== "renewed";
  const freqLabel = BILLING_FREQUENCIES[c.billingFrequency as keyof typeof BILLING_FREQUENCIES] ?? c.billingFrequency;

  // ------------------------------------------------------------------ tabs
  const showManage = acc.manage && live;
  const tabIds = ["visits", "extinguishers", "calls", ...(acc.money ? ["billing" as const] : []), ...(showManage ? ["manage" as const] : [])] as const;
  const tab = activeTab(sp.tab, tabIds);
  const base = `/amc/${c.id}`;
  const tabItems: TabItem[] = [
    { id: "visits", label: <span data-help="amc-tab-visits">Visits</span>, count: planned, alert: lateVisits.length > 0 },
    { id: "extinguishers", label: <span data-help="amc-tab-extinguishers">Extinguishers</span>, count: extTotal },
    { id: "calls", label: <span data-help="amc-tab-calls">Service calls</span>, count: calls.length },
    ...(acc.money ? [{ id: "billing", label: <span data-help="amc-tab-billing">Billing</span> }] : []),
    ...(showManage ? [{ id: "manage", label: <span data-help="amc-tab-manage">Renew and assign</span> }] : []),
  ];

  // extinguisher register, loaded only on its tab
  const extRows = tab === "extinguishers"
    ? await db.select().from(extinguisherAssets).where(and(eq(extinguisherAssets.contractId, cid), eq(extinguisherAssets.status, "active")))
      .orderBy(asc(extinguisherAssets.sortOrder), asc(extinguisherAssets.id))
    : [];
  const extGroups = groupBySite(extRows);
  type Ext = (typeof extRows)[number];
  const extCols: Column<Ext>[] = [
    { key: "sl", header: "Sl.", nowrap: true, card: "hidden", cell: (_a, i) => i + 1 },
    {
      key: "no", header: "Cylinder no.", card: "title", nowrap: true,
      cell: (a) => acc.register
        ? <Link href={`/amc/${c.id}/extinguishers/${a.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{a.serialNo || "No number"}</Link>
        : <span className="font-medium">{a.serialNo || "No number"}</span>,
    },
    { key: "loc", header: "Department location", card: "subtitle", cell: (a) => a.location ?? "" },
    { key: "type", header: "Type", nowrap: true, cell: (a) => splitExtType(a.extType, a.capacity).type },
    { key: "cap", header: "Capacity", nowrap: true, cell: (a) => splitExtType(a.extType, a.capacity).capacity },
    { key: "refill", header: "Refilled", nowrap: true, priority: 3, cell: (a) => sheetDate(a.lastRefillDate) },
    { key: "due", header: "Refill due", nowrap: true, cell: (a) => <span className={a.nextDueDate < today ? "font-medium text-danger" : undefined}>{sheetDate(a.nextDueDate)}</span> },
    { key: "hpt", header: "HP test due", nowrap: true, priority: 3, cell: (a) => sheetDate(a.hptDueDate) },
  ];

  // ------------------------------------------------------------------ tables
  type Visit = (typeof visits)[number];
  const visitCols: Column<Visit>[] = [
    {
      key: "n", header: "Visit", card: "title", nowrap: true,
      cell: ({ v }, i) => <Link href={`/amc/${c.id}/visits/${v.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">Visit {i + 1}</Link>,
    },
    {
      key: "date", header: "Date", card: "subtitle", nowrap: true,
      cell: ({ v }) => {
        const late = v.status === "scheduled" && v.scheduledDate < today;
        return <span className={late ? "font-medium text-danger" : undefined}>{v.status === "done" ? `Done ${fmtDate(v.doneDate)}` : `Planned ${fmtDate(v.scheduledDate)}`}</span>;
      },
    },
    {
      key: "status", header: "Status", card: "badge",
      cell: ({ v }) => (v.status === "scheduled" && v.scheduledDate < today ? <StatusPill status="overdue" /> : <StatusPill status={v.status} />),
    },
    { key: "engineer", header: "Engineer", cell: ({ engineerName }) => engineerName ?? <span className="text-ink-faint">No engineer</span> },
    {
      key: "result", header: "Checklist", priority: 3,
      cell: ({ v }) => {
        const stats = checklistStats(v.checklist ?? []);
        if (v.status !== "done" || stats.total === 0) return <span className="text-ink-faint">-</span>;
        return <>{stats.ok} OK{stats.notOk > 0 && <span className="font-medium text-danger">, {stats.notOk} not OK</span>}</>;
      },
    },
    {
      key: "actions", header: <span className="sr-only">Actions</span>, label: "Actions", card: "actions", align: "right",
      cell: ({ v }) => (
        <div data-help={v.id === nextVisit?.v.id ? "amc-row-record" : undefined} className="relative z-[1] flex flex-wrap justify-end gap-2 max-sm:justify-start">
          {canRecord && (v.status === "scheduled" || v.status === "missed") && (
            <LinkButton size="sm" href={`/amc/${c.id}/visits/${v.id}`}><ClipboardCheck className="icon-sm" aria-hidden /> Record visit</LinkButton>
          )}
          {v.status === "done" && (
            <LinkButton size="sm" variant="ghost" href={`/amc/${c.id}/visits/${v.id}/print`}><Printer className="icon-sm" aria-hidden /> Print report</LinkButton>
          )}
        </div>
      ),
    },
  ];

  type Call = (typeof calls)[number];
  const periodCols: Column<BillingPeriod>[] = [
    { key: "period", header: "Period", card: "title", nowrap: true, cell: (p) => `${p.index} of ${periods.length}` },
    { key: "dates", header: "Dates", card: "subtitle", nowrap: true, cell: (p) => `${fmtDate(p.from)} to ${fmtDate(p.to)}` },
    { key: "amount", header: "Amount (excl. GST)", label: "Amount", align: "right", card: "amount", nowrap: true, cell: (p) => money(p.amount) },
    {
      key: "status", header: "Status", card: "badge", nowrap: true,
      cell: (p) => {
        const inv = billedOn.get(p.index);
        if (inv) return <StatusPill semantic="success" label="Billed" />;
        return p.from <= today ? <StatusPill semantic="warning" label="Not billed" /> : <StatusPill semantic="neutral" label="Upcoming" />;
      },
    },
    {
      key: "invoice", header: "Invoice", nowrap: true,
      cell: (p) => {
        const inv = billedOn.get(p.index);
        if (inv) return <Link href={`/billing/invoices/${inv.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{inv.number}</Link>;
        return canBill ? <Link href={invoiceHrefFor(p.index)} className="text-brand-700 hover:underline dark:text-brand-300">Create invoice</Link> : <span className="text-ink-soft">-</span>;
      },
    },
  ];

  const callCols: Column<Call>[] = [
    {
      key: "no", header: "Call", card: "title", nowrap: true,
      cell: (s) => <><Link href={`/service-calls/${s.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{s.number}</Link><div className="text-caption font-normal text-ink-soft">{fmtDateTime(s.raisedAt)}</div></>,
    },
    { key: "issue", header: "Issue", card: "subtitle", className: "max-w-72 truncate", cell: (s) => s.description },
    { key: "status", header: "Status", card: "badge", cell: (s) => <StatusPill status={s.status} /> },
    {
      key: "sla", header: "SLA", nowrap: true,
      cell: (s) => {
        const sla = slaState(s, now);
        return <span className={sla.state === "breached" ? "font-medium text-danger" : "text-ink-soft"}>{sla.label}</span>;
      },
    },
    ...(acc.money ? [{ key: "charge", header: "Charge", align: "right" as const, card: "amount" as const, nowrap: true,
      cell: (s: Call) => (s.chargeable ? money(s.chargeAmount) : "Under AMC") }] : []),
  ];

  // ------------------------------------------------------------------ actions
  const primary = canRecord && nextVisit
    ? <LinkButton href={`/amc/${c.id}/visits/${nextVisit.v.id}`} data-help="amc-record-visit"><ClipboardCheck className="icon-sm" aria-hidden /> Record visit</LinkButton>
    : canRecord
      ? <LinkButton href={callHref} data-help="amc-log-call"><Wrench className="icon-sm" aria-hidden /> Log a call</LinkButton>
      : null;
  const secondary = (
    <>
      {canEdit && <LinkButton variant="secondary" href={`${base}/edit`} data-help="amc-edit-contract"><Pencil className="icon-sm" aria-hidden /> Edit contract</LinkButton>}
      <LinkButton variant="secondary" href={`/amc/${c.id}/print`} data-help="amc-print-contract"><Printer className="icon-sm" aria-hidden /> Print contract</LinkButton>
      {(c.systems ?? []).includes("hydrant_sprinkler") && (
        <LinkButton variant="secondary" href={`/amc/${c.id}/hydrant-sheet`} data-help="amc-hydrant-sheet"><Printer className="icon-sm" aria-hidden /> Hydrant check sheet</LinkButton>
      )}
      {canRecord && nextVisit && <LinkButton variant="secondary" href={callHref} data-help="amc-log-call"><Wrench className="icon-sm" aria-hidden /> Log a call</LinkButton>}
      {canBill && nextPer && (
        <LinkButton variant="secondary" href={invoiceHrefFor(nextPer.index)} data-help="amc-create-invoice"><Receipt className="icon-sm" aria-hidden /> Create invoice</LinkButton>
      )}
      {canWrite(user, "expenses") && c.status !== "cancelled" && (
        <LinkButton variant="secondary" href={newExpenseHref({ kind: "amc", id: c.id })} data-help="amc-add-expense"><Wallet className="icon-sm" aria-hidden /> Add expense</LinkButton>
      )}
    </>
  );
  const more = showManage && (
    <>
      <MenuLink href={`${base}?tab=manage`} icon={RefreshCw}>Renew contract</MenuLink>
      <MenuLink href={`${base}?tab=manage`} icon={UserCog}>Change engineer</MenuLink>
      <form action={cancelContract} className="mt-1 space-y-1.5 border-t border-line pt-2">
        <input type="hidden" name="id" value={c.id} />
        <label className="block px-1 text-caption font-medium text-ink-soft">
          Reason for cancelling
          <Textarea name="reason" rows={2} maxLength={500} placeholder="e.g. Customer moved to another vendor" className="mt-1 min-h-14" />
        </label>
        <ConfirmButton variant="ghost" className="text-danger" confirmVariant="danger" stacked pendingText="Cancelling…" confirmLabel="Yes, cancel contract"
          confirm="Cancel this contract? Remaining visits will be cancelled.">
          <Ban className="icon-sm" aria-hidden /> Cancel contract
        </ConfirmButton>
      </form>
    </>
  );

  return (
    <DetailPage
      back={{ href: "/amc", label: "AMC contracts" }}
      eyebrow="AMC contract"
      title={c.number}
      status={<><StatusPill status={status} />{live && <ExpiryPill info={exp} />}</>}
      meta={
        <>
          <MetaChip label="Customer">{row.customerName}</MetaChip>
          <MetaChip label="Period">{fmtDate(c.startDate)} to {fmtDate(c.endDate)}</MetaChip>
          {row.engineerName
            ? <MetaChip label="Site engineer" href={canEdit ? `${base}/edit#engineer` : undefined}>{row.engineerName}</MetaChip>
            : canEdit
              ? <span data-help="amc-assign-engineer" className="inline-flex"><MetaChip label="Site engineer" href={`${base}/edit#engineer`}><span className="text-brand-700 dark:text-brand-300">Assign</span></MetaChip></span>
              : <MetaChip label="Site engineer">Unassigned</MetaChip>}
          <MetaChip label="Visits">{done} of {planned} done</MetaChip>
          {acc.money && <MetaChip label="Value">{money(c.value)}</MetaChip>}
        </>
      }
      primaryAction={primary}
      secondaryActions={secondary}
      moreActions={more || undefined}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {renewalOf.map((r) => (
            <Callout key={`of-${r.id}`} tone="info" title="Renewal contract">
              This contract renews <Link className="font-medium text-brand-700 hover:underline dark:text-brand-300" href={`/amc/${r.id}`}>{r.number}</Link>.
            </Callout>
          ))}
          {renewedAs.map((r) => (
            <Callout key={`as-${r.id}`} tone="success" title={`Renewed as ${r.number}`}
              action={<LinkButton size="sm" variant="secondary" href={`/amc/${r.id}`}>Open {r.number}</LinkButton>}>
              The new contract is {r.status}. Visits and calls continue there.
            </Callout>
          ))}
          {live && lateVisits.length > 0 && (
            <Callout tone="danger" title={`${lateVisits.length} visit${lateVisits.length === 1 ? " is" : "s are"} overdue`}>
              The planned date has passed. Record the visit, or reschedule it with the site.
            </Callout>
          )}
          {status === "expired" && renewedAs.length === 0 && (
            <Callout tone="warning" title="This contract has lapsed">
              The end date has passed and it has not been renewed yet.{showManage ? " Use Renew and assign to create the next contract." : ""}
            </Callout>
          )}
        </>
      }
      tabs={<Tabs label="Contract sections" basePath={base} params={{ tab: sp.tab }} active={tab} items={tabItems} />}
      aside={
        <div data-help="amc-contract-details"><SectionCard title="Contract details" icon={FileText}>
          <KeyValueGrid columns={1} items={[
            { label: "Customer", value: <>{row.customerName}{row.customerPhone && <> · <a href={`tel:${row.customerPhone}`} className="text-brand-700 hover:underline dark:text-brand-300">{row.customerPhone}</a></>}</> },
            { label: "Project", value: c.projectId ? <Link href={`/projects/${c.projectId}`} className="text-brand-700 hover:underline dark:text-brand-300">{row.projectCode} · {row.projectName}</Link> : null },
            { label: "Salesperson", value: spName },
            { label: "Site", value: c.siteAddress ? <span className="whitespace-pre-line">{c.siteAddress}</span> : null },
            { label: "Systems", value: <SystemChips systems={c.systems} /> },
            { label: "Coverage", value: COVERAGE[c.coverage as keyof typeof COVERAGE] ?? c.coverage },
            { label: "Breakdown response", value: `Within ${c.responseHours} hours` },
            { label: "Preventive visits", value: `${c.visitsPerYear} per year` },
            ...(acc.money ? [
              { label: "Contract value", value: `${money(c.value)} excl. GST` },
              { label: "Billing", value: freqLabel },
            ] : []),
            ...(c.scope ? [{ label: "Scope of work", value: <span className="whitespace-pre-line font-normal">{c.scope}</span> }] : []),
            ...(c.notes ? [{ label: "Notes", value: <span className="whitespace-pre-line font-normal">{c.notes}</span> }] : []),
          ]} />
        </SectionCard></div>
      }
    >
      {tab === "visits" && (
        <div data-help="amc-visit-schedule"><SectionCard title="Visit schedule" count={planned} icon={CalendarClock} flush={visits.length > 0}
          description={`${done} of ${planned} done`}
          empty={visits.length === 0 && "No preventive visits on this contract because visits per year is 0. Breakdown calls can still be logged."}>
          <ResponsiveTable flush rows={visits} columns={visitCols} rowKey={({ v }) => v.id} caption="Visit schedule"
            rowClassName={({ v }) => v.status === "cancelled" && "opacity-60"} />
        </SectionCard></div>
      )}

      {tab === "extinguishers" && (
        <>
          <div data-help="amc-ext-register"><SectionCard title="Extinguisher list" icon={FireExtinguisher} count={extTotal}
            description={extGroups.length ? extGroups.map((g) => `${g.site} ${g.items.length}`).join(" · ") : "The customer's fire extinguishers on this contract, by site."}
            actions={
              <div className="flex flex-wrap justify-end gap-2">
                {acc.register && <LinkButton size="sm" href={`${base}/extinguishers/import`} data-help="amc-ext-import-open"><FileSpreadsheet className="icon-sm" aria-hidden /> Import extinguisher list</LinkButton>}
                {acc.register && <LinkButton size="sm" variant="secondary" href={`${base}/extinguishers/new`} data-help="amc-ext-add"><Plus className="icon-sm" aria-hidden /> Add</LinkButton>}
                {extTotal > 0 && <LinkButton size="sm" variant="secondary" href={`${base}/extinguishers/master`} data-help="amc-ext-master"><Printer className="icon-sm" aria-hidden /> Print master list</LinkButton>}
                {extTotal > 0 && <LinkButton size="sm" variant="secondary" href={`${base}/extinguishers/print`} data-help="amc-ext-print-blank"><Printer className="icon-sm" aria-hidden /> Blank sheet</LinkButton>}
              </div>
            }
            empty={extTotal === 0 && (acc.register ? "No extinguishers yet. Import the customer's list from Excel, or add them one by one." : "No extinguishers on this contract yet. The office imports the customer's list.")}>
            <p className="text-sm text-ink-soft">On each visit, open the visit and tap Extinguisher checks to tick every unit. The monthly report prints one page per site.</p>
          </SectionCard></div>
          {extGroups.map((g) => (
            <SectionCard key={g.site} title={g.site} count={g.items.length} flush
              actions={acc.register && <LinkButton size="sm" variant="ghost" href={`${base}/extinguishers/new?site=${encodeURIComponent(g.site)}`}><Plus className="icon-sm" aria-hidden /> Add here</LinkButton>}>
              <ResponsiveTable flush rows={g.items} columns={extCols} rowKey={(a) => a.id} caption={`Extinguishers at ${g.site}`} />
            </SectionCard>
          ))}
        </>
      )}

      {tab === "calls" && (
        <div data-help="amc-calls"><SectionCard title="Service calls" count={calls.length} icon={Wrench} flush={calls.length > 0}
          actions={canRecord && <LinkButton size="sm" variant="secondary" href={callHref}>Log a call</LinkButton>}
          empty={calls.length === 0 && "No breakdown calls on this contract yet."}>
          <ResponsiveTable flush rows={calls} columns={callCols} rowKey={(s) => s.id} caption="Service calls" />
        </SectionCard></div>
      )}

      {tab === "billing" && acc.money && (
        <SectionCard title="Billing" icon={Receipt}
          actions={canBill && nextPer && <LinkButton size="sm" href={invoiceHrefFor(nextPer.index)}>Create invoice</LinkButton>}
          empty={Number(c.value) <= 0 && "No contract value set, so there is nothing to bill."}>
          <div data-help="amc-billing-due" className="grid gap-3 sm:grid-cols-3">
            <Metric href={canBill && nextPer ? invoiceHrefFor(nextPer.index) : undefined} label="Due to bill" value={nextPer ? money(nextPer.amount) : "-"}
              hint={nextPer ? `Period ${nextPer.index} of ${periods.length}: ${fmtDate(nextPer.from)} to ${fmtDate(nextPer.to)}` : billedOn.size >= periods.length ? "Every period is billed" : "Every period so far is billed"} />
            <Metric href={hrefIfReadable(user, `/billing/invoices?customer=${c.customerId}`)} label={`Per ${c.billingFrequency === "one_time" ? "contract" : "period"}`} value={money(periods[0]?.amount ?? 0)} hint={`${freqLabel}, excl. GST`} />
            <Metric href={hrefIfReadable(user, `/billing/invoices?customer=${c.customerId}`)} label="Periods billed" value={`${billedOn.size} of ${periods.length}`} hint={`Contract value ${money(c.value)}`} />
          </div>
          {unlinked.length > 0 && (
            <div className="mt-4">
              <Callout tone="warning" title="Check these invoices for double billing">
                {unlinked.length === 1 ? "This invoice names" : "These invoices name"} this contract but {unlinked.length === 1 ? "is" : "are"} not tied to a billing period,
                usually because the period was already billed on another invoice:{" "}
                {unlinked.map((u, i) => <span key={u.id}>{i > 0 && ", "}<Link href={`/billing/invoices/${u.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{u.number}</Link></span>)}.
                Cancel the extra invoice or raise a credit note.
              </Callout>
            </div>
          )}
          {periods.length > 0 && (
            <div className="mt-4">
              <ResponsiveTable rows={periods} columns={periodCols} rowKey={(p) => p.index} caption="Billing periods" />
            </div>
          )}
          {!acc.billing && <p className="mt-3 text-caption text-ink-soft">Accounts raises the invoice from Billing.</p>}
        </SectionCard>
      )}
      {tab === "billing" && acc.money && <CostCard kind="amc" id={c.id} />}

      {tab === "manage" && showManage && (
        <>
          {renewedAs.length === 0 && <SectionCard title="Renew contract" icon={RefreshCw} description="Creates a new contract with the same systems, scope and terms. If this one is still running it carries on until its end date.">
            <form action={renewContract} className="space-y-4">
              <input type="hidden" name="id" value={c.id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="New start"><Input data-help="amc-renew-start" type="date" name="startDate" defaultValue={renew.startDate} /></Field>
                <Field label="New end"><Input type="date" name="endDate" defaultValue={renew.endDate} /></Field>
                <Field label="New value (₹, excl. GST)" hint="Leave as is to keep the same value."><Input data-help="amc-renew-value" type="number" name="value" min={0} step="0.01" inputMode="decimal" className="text-right" defaultValue={Number(c.value) || ""} /></Field>
                <Field label="Visits per year"><Input type="number" name="visitsPerYear" min={0} max={52} inputMode="numeric" className="text-right" defaultValue={c.visitsPerYear} /></Field>
              </div>
              <div className="flex justify-end">
                <SubmitButton data-help="amc-renew" pendingText="Renewing…" className="max-sm:w-full">Renew contract</SubmitButton>
              </div>
            </form>
          </SectionCard>}
          <SectionCard title="Engineer" icon={UserCog} description="Upcoming visits move to the new engineer.">
            <form action={assignContractEngineer} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <input type="hidden" name="id" value={c.id} />
              <Field label="Assigned engineer" className="flex-1">
                <Select data-help="amc-engineer-select" name="engineerId" defaultValue={c.engineerId ?? ""}>
                  <option value="">Unassigned</option>
                  {engineerList.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </Select>
              </Field>
              <SubmitButton data-help="amc-engineer-save" variant="secondary">Save engineer</SubmitButton>
            </form>
          </SectionCard>
        </>
      )}
    </DetailPage>
  );
}
