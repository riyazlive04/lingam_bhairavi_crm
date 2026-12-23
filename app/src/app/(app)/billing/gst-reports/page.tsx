import Link from "@/components/link";
import { getActiveCompany } from "@/lib/active-company";
import { Download } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { AGEING_LABELS, gstFilterDocType } from "@/lib/billing";
import { fmtDate, money, qty as fmtQty, todayIST } from "@/lib/format";
import {
  RECEIPT_KIND_LABEL, hsnSummary, loadHsnLines, loadOpenInvoices, loadReceipts, loadRegister, monthlySummary, paymentsSplit, receivablesSplit, registerTotals, sideOf,
  type HsnLine, type HsnSummaryRow, type MonthRow, type RegisterInvoice, type ReceivableSplitRow,
} from "@/lib/gst-reports";
import { getPrintCompany } from "@/lib/print-company";
import { Input, buttonClass } from "@/components/ui";
import {
  FilterPills, ListFilters, ListPage, Metric, MetricStrip, ResponsiveTable, SectionCard, StatusPill, Tabs, type Column, type FilterPillItem,
} from "@/components/patterns";
import { BillingTabs } from "../_components/billing-tabs";
import { PERIODS, isDate, periodRange, type PeriodKey } from "../invoices/_lib/filters";

export const metadata = { title: "GST reports" };

const VIEWS = { register: "Sales register", receivables: "Receivables split", payments: "Payments received", monthly: "Monthly summary", hsn: "HSN summary" } as const;
type View = keyof typeof VIEWS;
type SP = { view?: string; gst?: string; from?: string; to?: string; period?: string };

/** Start of the Indian financial year (1 April) that contains the date. */
const fyStart = (d: string) => (Number(d.slice(5, 7)) >= 4 ? `${d.slice(0, 4)}-04-01` : `${Number(d.slice(0, 4)) - 1}-04-01`);
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

export default async function GstReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("billing", "gst");
  const company = await getActiveCompany(user); // v7: active company
  const sp = await searchParams;
  const today = todayIST();
  const view: View = sp.view && sp.view in VIEWS ? (sp.view as View) : "register";
  const gst = sp.gst === "with" || sp.gst === "without" ? sp.gst : undefined;
  const period = PERIODS.some((p) => p.key === sp.period) ? (sp.period as PeriodKey) : undefined;
  let from = isDate(sp.from) ? sp.from : undefined;
  let to = isDate(sp.to) ? sp.to : undefined;
  if (period) ({ from, to } = periodRange(period, today));
  else if (from && to && from > to) [from, to] = [to, from];
  // Default: this financial year to date
  if (!from && !to) { from = fyStart(today); to = today; }
  const isFyDefault = !period && !isDate(sp.from) && !isDate(sp.to);
  const docType = gstFilterDocType(gst);

  const qs = (patch: Record<string, string | undefined>) => {
    const base: Record<string, string | undefined> = { view, gst, period, from: period || isFyDefault ? undefined : from, to: period || isFyDefault ? undefined : to };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/billing/gst-reports?${s}` : "/billing/gst-reports";
  };
  const exportQs = new URLSearchParams(Object.entries({ gst, from, to }).filter(([, v]) => !!v) as [string, string][]).toString();
  const rangeLabel = from === to ? fmtDate(from) : `${fmtDate(from)} to ${fmtDate(to)}`;

  const db = await getDb();
  const filter = { from, to, docType, company };
  // Each view loads only what it shows
  const [register, open, receipts, hsnLines] = await Promise.all([
    view === "register" || view === "monthly" ? loadRegister(db, filter) : Promise.resolve([] as RegisterInvoice[]),
    view === "receivables" ? loadOpenInvoices(db, docType, company) : Promise.resolve([] as RegisterInvoice[]),
    view === "payments" || view === "monthly" ? loadReceipts(db, filter) : Promise.resolve([]),
    // v9: the line's HSN, else the item's
    view === "hsn" ? getPrintCompany(db, company).then((c) => loadHsnLines(db, filter, c.state || "Tamil Nadu")) : Promise.resolve([] as HsnLine[]),
  ]);

  const noDates = { period: undefined, from: undefined, to: undefined };
  const periodPills: FilterPillItem[] = [
    { label: "This financial year", href: qs(noDates), active: isFyDefault },
    ...PERIODS.map((p) => ({ label: p.label, href: qs({ ...noDates, period: p.key }), active: period === p.key })),
  ];
  const gstPills: FilterPillItem[] = [
    { label: "With and without GST", href: qs({ gst: undefined }), active: !gst },
    { label: "With GST", href: qs({ gst: "with" }), active: gst === "with" },
    { label: "Without GST", href: qs({ gst: "without" }), active: gst === "without" },
  ];
  const viewTabs = <Tabs label="GST report views" active={view} items={(Object.keys(VIEWS) as View[]).map((v) => ({ id: v, label: <span data-help={`gst-view-${v}`}>{VIEWS[v]}</span>, href: qs({ view: v }) }))} />;

  let body: React.ReactNode = null;
  let stats: React.ReactNode = null;

  if (view === "register") {
    const t = registerTotals(register);
    stats = (
      <MetricStrip>
        <Metric label="With GST: invoiced" value={money(t.with.total)} hint={`${t.with.count} tax invoice${t.with.count === 1 ? "" : "s"}, GST ${money(t.with.gst)}`} href={qs({ gst: "with" })} />
        <Metric label="Without GST: billed" value={money(t.without.total)} hint={`${t.without.count} bill${t.without.count === 1 ? "" : "s"} of supply`} href={qs({ gst: "without" })} />
        <Metric href={qs({ view: "payments" })} label="Received against these" value={money(t.all.received)} tone="good" />
        <Metric href={qs({ view: "receivables" })} label="Still outstanding" value={money(t.all.outstanding)} tone={t.all.outstanding > 0 ? "warn" : "default"} />
      </MetricStrip>
    );
    const cols: Column<RegisterInvoice>[] = [
      { key: "no", header: "Bill", card: "title", nowrap: true, cell: (r) => <><Link href={`/billing/invoices/${r.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link><div className="text-caption text-ink-soft">{fmtDate(r.invoiceDate)}</div></> },
      { key: "type", header: "GST", card: "badge", cell: (r) => r.status === "cancelled" ? <StatusPill status="cancelled" /> : <StatusPill semantic={sideOf(r.docType) === "with" ? "info" : "neutral"} label={sideOf(r.docType) === "with" ? "With GST" : "Without GST"} noDot /> },
      { key: "cust", header: "Customer", card: "subtitle", className: "max-w-56 truncate", cell: (r) => r.customerName ?? "-" },
      { key: "gstin", header: "GSTIN", priority: 3, cell: (r) => r.gstin || "-" },
      // a cancelled bill stays listed (for the number series) but counts as nothing, as in the totals and the Excel
      { key: "taxable", header: "Taxable / amount", align: "right", nowrap: true, cell: (r) => (r.status === "cancelled" ? <s className="text-ink-faint">{money(r.subtotal)}</s> : money(r.subtotal)) },
      { key: "gst", header: "GST", align: "right", nowrap: true, cell: (r) => (r.status === "cancelled" || !Number(r.taxAmount) ? "-" : money(r.taxAmount)) },
      { key: "total", header: "Total", align: "right", card: "amount", nowrap: true, cell: (r) => (r.status === "cancelled" ? <s className="text-ink-faint">{money(r.total)}</s> : <span className="font-medium">{money(r.total)}</span>) },
      { key: "paid", header: "Received", align: "right", nowrap: true, priority: 3, cell: (r) => (r.status === "cancelled" ? "-" : money(r.paidAmount)) },
    ];
    body = (
      <SectionCard title={`Sales register, ${rangeLabel}`} count={register.filter((r) => r.status !== "cancelled").length} flush={register.length > 0} dataHelp="gst-register"
        empty={register.length === 0 && "No invoices or bills of supply in this period."}>
        <ResponsiveTable flush rows={register} columns={cols} rowKey={(r) => r.id} caption="Sales register"
          footerRows={[
            { label: "With GST", labelAlign: "right", cells: { taxable: money(t.with.taxable), gst: money(t.with.gst), total: money(t.with.total), paid: money(t.with.received) } },
            { label: "Without GST", labelAlign: "right", cells: { taxable: money(t.without.taxable), gst: "-", total: money(t.without.total), paid: money(t.without.received) } },
            { label: "Total", labelAlign: "right", labelClassName: "font-semibold", cells: { taxable: money(t.all.taxable), gst: money(t.all.gst), total: { value: money(t.all.total), className: "font-semibold" }, paid: money(t.all.received) } },
          ]} />
      </SectionCard>
    );
  }

  if (view === "receivables") {
    const r = receivablesSplit(open, today);
    stats = (
      <MetricStrip>
        <Metric label="Due on GST bills" value={money(r.totals.with)} href={qs({ gst: "with" })} />
        <Metric label="Due on bills without GST" value={money(r.totals.without)} href={qs({ gst: "without" })} />
        <Metric href={"/billing/receivables"} label="Total due" value={money(r.totals.total)} />
        <Metric href={`/billing/invoices?overdue=1${gst ? `&gst=${gst}` : ""}`} label="Overdue" value={money(r.totals.overdue)} tone={r.totals.overdue > 0 ? "bad" : "default"} />
      </MetricStrip>
    );
    const cols: Column<ReceivableSplitRow>[] = [
      { key: "name", header: "Customer", card: "title", className: "max-w-60 truncate", cell: (x) => <Link href={`/billing/receivables/${x.customerId}`} className="rt-stretch font-medium hover:underline">{x.name}</Link> },
      { key: "with", header: "With GST", align: "right", nowrap: true, cell: (x) => (x.with ? money(x.with) : "-") },
      { key: "without", header: "Without GST", align: "right", nowrap: true, cell: (x) => (x.without ? money(x.without) : "-") },
      { key: "total", header: "Total due", align: "right", card: "amount", nowrap: true, cell: (x) => <span className="font-medium">{money(x.total)}</span> },
      { key: "od", header: "Overdue", align: "right", nowrap: true, cell: (x) => (x.overdue ? <span className="text-danger">{money(x.overdue)}</span> : "-") },
      { key: "days", header: "Oldest overdue", align: "right", priority: 3, cell: (x) => (x.maxDaysOverdue ? `${x.maxDaysOverdue} days` : "-") },
    ];
    const ageRows = (["with", "without"] as const).map((k) => ({ k, label: k === "with" ? "With GST" : "Without GST", a: r.ageing[k] }));
    body = (
      <div className="space-y-4">
        <SectionCard title="Ageing, as on today" flush dataHelp="gst-ageing">
          <ResponsiveTable flush rows={ageRows} rowKey={(x) => x.k} caption="Ageing by GST type"
            columns={[
              { key: "label", header: "Bills", card: "title", cell: (x) => x.label },
              ...AGEING_LABELS.map(([key, l]) => ({ key, header: key === "notDue" ? l : `${l} days`, align: "right" as const, nowrap: true, cell: (x: (typeof ageRows)[number]) => (x.a[key] ? money(x.a[key]) : "-") })),
            ]} />
        </SectionCard>
        <SectionCard title="Due by customer, as on today" count={r.rows.length} flush={r.rows.length > 0} dataHelp="gst-receivables"
          description="Open invoices and bills only. Credit notes and advances not yet applied are netted on the Receivables tab."
          empty={r.rows.length === 0 && "Nothing is due."}>
          <ResponsiveTable flush rows={r.rows} columns={cols} rowKey={(x) => x.customerId} caption="Receivables split by GST"
            footerRows={[{ label: "Total", labelAlign: "right", labelClassName: "font-semibold", cells: { with: money(r.totals.with), without: money(r.totals.without), total: { value: money(r.totals.total), className: "font-semibold" }, od: money(r.totals.overdue) } }]} />
        </SectionCard>
      </div>
    );
  }

  if (view === "payments") {
    const p = paymentsSplit(receipts);
    stats = (
      <MetricStrip>
        <Metric label={RECEIPT_KIND_LABEL.with} value={money(p.byKind.with)} tone="good" href={qs({ gst: "with" })} />
        <Metric label={RECEIPT_KIND_LABEL.without} value={money(p.byKind.without)} tone="good" href={qs({ gst: "without" })} />
        <Metric href={"/billing/advances"} label={RECEIPT_KIND_LABEL.advance} value={money(p.byKind.advance)} hint={gst ? "Not shown when filtering by GST" : undefined} />
        <Metric href={`/billing/payments?direction=in&from=${from}&to=${to}${gst ? `&gst=${gst}` : ""}`} label="Total received" value={money(p.total)} hint={`${p.count} receipt${p.count === 1 ? "" : "s"}, ${rangeLabel}`} />
      </MetricStrip>
    );
    const rows = p.byMode;
    body = (
      <SectionCard title={`Received by mode, ${rangeLabel}`} count={rows.length} flush={rows.length > 0} dataHelp="gst-payments"
        description={<>Every receipt is listed on the <Link href={`/billing/payments?direction=in${gst ? `&gst=${gst}` : ""}&from=${from}&to=${to}`} className="text-brand-700 hover:underline dark:text-brand-300">Payments tab</Link>.</>}
        empty={rows.length === 0 && "No receipts in this period."}>
        <ResponsiveTable flush rows={rows} rowKey={(x) => x.mode} caption="Receipts by mode and GST type"
          columns={[
            { key: "mode", header: "Mode", card: "title", className: "uppercase", cell: (x) => x.mode },
            { key: "with", header: "Against GST bills", align: "right", nowrap: true, cell: (x) => (x.with ? money(x.with) : "-") },
            { key: "without", header: "Against bills without GST", align: "right", nowrap: true, cell: (x) => (x.without ? money(x.without) : "-") },
            { key: "advance", header: "Advances", align: "right", nowrap: true, cell: (x) => (x.advance ? money(x.advance) : "-") },
            { key: "total", header: "Total", align: "right", card: "amount", nowrap: true, cell: (x) => <span className="font-medium">{money(x.total)}</span> },
          ]}
          footerRows={[{ label: "Total", labelAlign: "right", labelClassName: "font-semibold", cells: { with: money(p.byKind.with), without: money(p.byKind.without), advance: money(p.byKind.advance), total: { value: money(p.total), className: "font-semibold" } } }]} />
      </SectionCard>
    );
  }

  if (view === "monthly") {
    const months = monthlySummary(register, receipts);
    const sum = (k: keyof Omit<MonthRow, "month">) => months.reduce((s, m) => s + m[k], 0);
    stats = (
      <MetricStrip>
        <Metric href={qs({ view: "register", gst: "with" })} label="Sales with GST" value={money(sum("gstTotal"))} hint={`GST collected ${money(sum("gstTax"))}`} />
        <Metric href={qs({ view: "register", gst: "without" })} label="Sales without GST" value={money(sum("noGstTotal"))} />
        <Metric href={qs({ view: "payments" })} label="Received in the period" value={money(sum("receivedWith") + sum("receivedWithout") + sum("receivedAdvance"))} tone="good" />
        <Metric href={qs({ view: "receivables" })} label="Still due on these sales" value={money(sum("outstanding"))} tone={sum("outstanding") > 0 ? "warn" : "default"} />
      </MetricStrip>
    );
    body = (
      <SectionCard title={`Month by month, ${rangeLabel}`} count={months.length} flush={months.length > 0} dataHelp="gst-monthly"
        description="Sales by the month they were billed. Received is money that came in during the month. Still due is what those month's bills owe today."
        empty={months.length === 0 && "No sales or receipts in this period."}>
        <ResponsiveTable flush rows={months} rowKey={(m) => m.month} caption="Monthly GST summary"
          columns={[
            { key: "month", header: "Month", card: "title", nowrap: true, cell: (m) => monthLabel(m.month) },
            { key: "gstTaxable", header: "GST sales: taxable", align: "right", nowrap: true, priority: 3, cell: (m) => money(m.gstTaxable) },
            { key: "gstTax", header: "GST collected", align: "right", nowrap: true, cell: (m) => money(m.gstTax) },
            { key: "gstTotal", header: "GST sales: total", align: "right", nowrap: true, cell: (m) => money(m.gstTotal) },
            { key: "noGst", header: "Sales without GST", align: "right", nowrap: true, cell: (m) => money(m.noGstTotal) },
            { key: "recv", header: "Received", align: "right", nowrap: true, card: "amount", cell: (m) => money(m.receivedWith + m.receivedWithout + m.receivedAdvance) },
            { key: "out", header: "Still due", align: "right", nowrap: true, cell: (m) => (m.outstanding ? money(m.outstanding) : "-") },
          ]}
          footerRows={[{ label: "Total", labelAlign: "right", labelClassName: "font-semibold", cells: {
            gstTaxable: money(sum("gstTaxable")), gstTax: money(sum("gstTax")), gstTotal: money(sum("gstTotal")), noGst: money(sum("noGstTotal")),
            recv: { value: money(sum("receivedWith") + sum("receivedWithout") + sum("receivedAdvance")), className: "font-semibold" }, out: money(sum("outstanding")),
          } }]} />
      </SectionCard>
    );
  }

  if (view === "hsn") {
    const h = hsnSummary(hsnLines);
    stats = (
      <MetricStrip>
        <Metric label="Taxable value" value={money(h.totals.taxable)} hint={`${h.totals.invoices} bill${h.totals.invoices === 1 ? "" : "s"}, ${h.rows.filter((r) => r.hsn).length} HSN/SAC codes`} />
        <Metric label="GST" value={money(h.totals.tax)} hint={`IGST ${money(h.totals.igst)}, CGST ${money(h.totals.cgst)}, SGST ${money(h.totals.sgst)}`} />
        <Metric label="Total value" value={money(h.totals.total)} />
        <Metric label="Lines without HSN" value={h.noHsn.lines} tone={h.noHsn.lines ? "warn" : "good"}
          hint={h.noHsn.lines ? `${money(h.noHsn.taxable)} on ${h.noHsn.invoices} bill${h.noHsn.invoices === 1 ? "" : "s"}. Add the HSN to the items` : "Every line has an HSN/SAC"}
          href={h.noHsn.lines ? "/items?hsn=missing" : undefined} />
      </MetricStrip>
    );
    const cols: Column<HsnSummaryRow>[] = [
      { key: "hsn", header: "HSN/SAC", card: "title", nowrap: true, cell: (r) => (r.hsn ? <span className="font-mono">{r.hsn}</span> : <span className="text-warning">No HSN</span>) },
      { key: "rate", header: "GST %", align: "right", card: "badge", cell: (r) => `${r.gstRate}%` },
      { key: "bills", header: "Bills", align: "right", priority: 3, cell: (r) => r.invoices },
      { key: "qty", header: "Quantity", align: "right", priority: 3, cell: (r) => fmtQty(r.qty) },
      { key: "taxable", header: "Taxable value", align: "right", nowrap: true, cell: (r) => money(r.taxable) },
      { key: "igst", header: "IGST", align: "right", nowrap: true, cell: (r) => (r.igst ? money(r.igst) : "-") },
      { key: "cgst", header: "CGST", align: "right", nowrap: true, cell: (r) => (r.cgst ? money(r.cgst) : "-") },
      { key: "sgst", header: "SGST", align: "right", nowrap: true, cell: (r) => (r.sgst ? money(r.sgst) : "-") },
      { key: "total", header: "Total value", align: "right", card: "amount", nowrap: true, cell: (r) => <span className="font-medium">{money(r.total)}</span> },
    ];
    body = (
      <SectionCard title={`HSN summary, ${rangeLabel}`} count={h.rows.length} flush={h.rows.length > 0} dataHelp="gst-hsn"
        description="Sales by HSN/SAC and GST rate, for the HSN table of GSTR-1. Each line uses the HSN saved on it, else its item's. Cancelled bills are left out."
        empty={h.rows.length === 0 && "No bills in this period."}>
        <ResponsiveTable flush rows={h.rows} columns={cols} rowKey={(r) => `${r.hsn}|${r.gstRate}`} caption="HSN summary"
          footerRows={[{ label: "Total", labelAlign: "right", labelClassName: "font-semibold", cells: {
            taxable: money(h.totals.taxable), igst: money(h.totals.igst), cgst: money(h.totals.cgst), sgst: money(h.totals.sgst), total: { value: money(h.totals.total), className: "font-semibold" },
          } }]} />
      </SectionCard>
    );
  }

  return (
    <ListPage
      title="GST reports"
      subtitle="Sales, receivables and receipts, with GST and without GST side by side."
      secondaryActions={<a href={`/billing/export/gst-reports${exportQs ? `?${exportQs}` : ""}`} className={buttonClass("secondary")} data-help="gst-export"><Download className="icon-sm" aria-hidden /> Download Excel</a>}
      tabs={<BillingTabs active="gst" />}
      stats={<>{viewTabs}{stats}</>}
      filters={
        <>
          {view !== "receivables" && <div data-help="gst-period"><FilterPills label="Filter by date" items={periodPills} /></div>}
          <div data-help="gst-filter"><FilterPills label="Filter by GST" items={gstPills} /></div>
          {view !== "receivables" && (
            <ListFilters searchName={false} clearHref={qs(noDates)} activeCount={isFyDefault ? 0 : 1} hidden={{ view, gst }}>
              <Input type="date" name="from" defaultValue={from} max={today} aria-label="From date" title="From date" />
              <Input type="date" name="to" defaultValue={to} max={today} aria-label="To date" title="To date" />
            </ListFilters>
          )}
        </>
      }
      isEmpty={false}
      density={false}
      resultSummary={view === "receivables" ? "As on today" : rangeLabel}
    >
      {body}
    </ListPage>
  );
}
