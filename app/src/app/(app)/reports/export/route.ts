import ExcelJS from "exceljs";
import { getActiveCompany } from "@/lib/active-company";
import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { canReadArea, canSeeBuyingCost } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { todayIST } from "@/lib/format";
import {
  customerProfitability, itemMargins, monthLabel, monthlyPnl, orderProfitability, projectProfitability,
} from "@/lib/reports";
import { quotedVsActual } from "@/lib/estimate-data";
import { lossReport } from "@/lib/loss-report";
import { leadTypeReport } from "@/lib/lead-type-report";
import { leadSourceLabel, leadStatusLabel, leadTypeLabel } from "@/lib/leads";
import { LOST_CATEGORY_LABEL } from "@/lib/lost-reasons";
import { REPORT_TABS, expenseRange, parseReportParams, periodLabel, type ReportSP } from "../_lib/params";
import { expensesByTarget } from "@/lib/expense-targets-server";
import { COST_TARGET_LABEL } from "@/lib/expense-targets";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { canFilterBySalesperson } from "@/lib/salesperson";
import { salesBySalesperson } from "@/lib/salesperson-reports";
import { salesByItemGroup } from "@/lib/sales-by-group";
import { salespersonNames } from "@/lib/salesperson-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Indian digit grouping (₹1,23,45,678) via conditional sections. */
const INR = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00';
const PCT = '0.0"%"';

type Col = { header: string; width?: number; fmt?: "inr" | "pct" | "qty" };

/** GET /reports/export?tab=pnl|orders|projects|customers|items&fy=... → .xlsx of the same report. */
export async function GET(req: Request) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  if (!canReadArea(user, "reports", "profit") || !canSeeBuyingCost(user.role)) return new Response("Forbidden", { status: 403 });

  const url = new URL(req.url);
  const sp = Object.fromEntries(url.searchParams.entries()) as ReportSP;
  const today = todayIST();
  const p = parseReportParams(sp, today);
  if (!canFilterBySalesperson(user.role)) p.salesperson = user.id; // v9: Sales sees only their own
  const db = await getDb();
  const company = await getActiveCompany(user); // v7: reports are per company
  const spv = p.salesperson ?? null;
  // v9: the salesperson the sheet is filtered to, in its title
  const spName = spv == null ? "" : spv === "none" ? ", salesperson not set" : `, ${(await salespersonNames(db, [spv])).get(spv) ?? "salesperson"}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Linga Bhairavi Enterprise CRM";
  wb.created = new Date();
  const sheet = (name: string, title: string, cols: Col[], rows: (string | number | null)[][], totals?: (string | number | null)[]) => {
    const ws = wb.addWorksheet(name);
    ws.addRow([title]).font = { bold: true, size: 13 };
    ws.addRow([`Generated ${today} by ${user.name}`]).font = { italic: true, color: { argb: "FF6B7280" } };
    ws.addRow([]);
    const h = ws.addRow(cols.map((c) => c.header));
    h.font = { bold: true };
    h.eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F3F6" } }; });
    ws.views = [{ state: "frozen", ySplit: 4 }];
    const all = totals ? [...rows, totals] : rows;
    all.forEach((r, ri) => {
      const row = ws.addRow(r.map((v) => v ?? ""));
      cols.forEach((c, i) => {
        if (c.fmt === "inr") row.getCell(i + 1).numFmt = INR;
        if (c.fmt === "pct") row.getCell(i + 1).numFmt = PCT;
        if (c.fmt === "qty") row.getCell(i + 1).numFmt = "#,##0.##";
      });
      if (totals && ri === all.length - 1) row.font = { bold: true };
    });
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width ?? Math.max(12, c.header.length + 3); });
  };

  if (p.tab === "pnl") {
    const r = await monthlyPnl(db, { ...p.range!, company, salesperson: spv });
    const cols: Col[] = [
      { header: "Month", width: 12 }, { header: "Invoiced", fmt: "inr", width: 16 }, { header: "Credit notes", fmt: "inr", width: 15 },
      { header: "Sales", fmt: "inr", width: 16 }, { header: "Supply delivery cost", fmt: "inr", width: 18 }, { header: "Project material issues", fmt: "inr", width: 20 },
      { header: "Site returns", fmt: "inr", width: 14 }, { header: "Customer returns restocked", fmt: "inr", width: 22 }, { header: "Cost of goods", fmt: "inr", width: 16 },
      { header: "Gross profit", fmt: "inr", width: 16 }, { header: "Gross margin %", fmt: "pct" }, { header: "Expenses", fmt: "inr", width: 15 },
      { header: "Net profit", fmt: "inr", width: 16 }, { header: "Net margin %", fmt: "pct" },
    ];
    const line = (label: string, m: typeof r.total) => [label, m.invoiced, m.creditNotes, m.sales, m.deliveryCost, m.projectIssues, m.siteReturns, m.restockedReturns,
      m.cogs, m.grossProfit, m.grossMarginPct, m.expenses, m.netProfit, m.netMarginPct];
    sheet("Monthly P&L", `Monthly profit and loss, ${periodLabel(p.fy)}${spName}`, cols, r.months.map((m) => line(monthLabel(m.month), m)), line("Total", r.total));
  } else if (p.tab === "orders") {
    const rows = await orderProfitability(db, { from: p.range?.from, to: p.range?.to, q: p.q, kind: p.kind, sort: p.sort, company, salesperson: spv });
    sheet("Order profit", `Order profitability, ${periodLabel(p.fy)}${spName}`, [
      { header: "Order", width: 22 }, { header: "Date", width: 12 }, { header: "Customer PO", width: 18 }, { header: "Customer", width: 34 }, { header: "Salesperson", width: 20 },
      { header: "Type", width: 10 }, { header: "Project", width: 12 }, { header: "Status", width: 11 }, { header: "Order value", fmt: "inr", width: 15 },
      { header: "Invoiced", fmt: "inr", width: 15 }, { header: "Credit notes", fmt: "inr", width: 14 }, { header: "Revenue", fmt: "inr", width: 15 },
      { header: "Delivery cost", fmt: "inr", width: 15 }, { header: "Returned cost", fmt: "inr", width: 14 }, { header: "Cost", fmt: "inr", width: 15 },
      { header: "Gross profit", fmt: "inr", width: 15 }, { header: "Margin %", fmt: "pct" }, { header: "Delivered %", fmt: "pct" }, { header: "Lines without cost" },
      { header: "Expenses (approved)", fmt: "inr", width: 18 }, { header: "Expenses pending", fmt: "inr", width: 16 }, { header: "Profit after expenses", fmt: "inr", width: 18 },
    ], rows.map((r) => [r.number, r.orderDate, r.customerPoNumber, r.customerName, r.salesperson ?? "", r.supplyOnly ? "Supply" : "Project", r.projectCode, r.status, r.orderValue,
      r.invoiced, r.creditNotes, r.revenue, r.deliveryCost, r.returnedCost, r.cost, r.grossProfit, r.revenue ? r.marginPct : null, r.deliveredPct, r.linesWithoutCost,
      r.expenses, r.pendingExpenses, r.netProfit]));
  } else if (p.tab === "projects") {
    const rows = await projectProfitability(db, { status: p.status, company });
    sheet("Project profit", "Project profitability", [
      { header: "Code", width: 14 }, { header: "Project", width: 34 }, { header: "Customer", width: 30 }, { header: "Status", width: 11 },
      { header: "Contract value", fmt: "inr", width: 16 }, { header: "Budget", fmt: "inr", width: 15 }, { header: "Actual cost", fmt: "inr", width: 15 },
      { header: "Budget used %", fmt: "pct" }, { header: "Invoiced (net)", fmt: "inr", width: 15 }, { header: "Credit notes", fmt: "inr", width: 14 },
      { header: "Received", fmt: "inr", width: 15 }, { header: "Advances", fmt: "inr", width: 14 }, { header: "Net due", fmt: "inr", width: 15 },
      { header: "Margin", fmt: "inr", width: 15 }, { header: "Margin %", fmt: "pct" },
    ], rows.map((r) => [r.code, r.name, r.customerName, r.status, r.contractValue, r.budget, r.actualCost, r.budget ? r.budgetUsedPct : null, r.invoiced,
      r.creditNotes, r.received, r.advances, r.netDue, r.margin, r.contractValue ? r.marginPct : null]));
  } else if (p.tab === "customers") {
    const rows = await customerProfitability(db, { q: p.q, company });
    sheet("Customer profit", "Customer profitability", [
      { header: "Customer", width: 36 }, { header: "Invoiced", fmt: "inr", width: 16 }, { header: "Credit notes", fmt: "inr", width: 14 },
      { header: "Revenue", fmt: "inr", width: 16 }, { header: "Cost", fmt: "inr", width: 16 }, { header: "Gross profit", fmt: "inr", width: 16 },
      { header: "Margin %", fmt: "pct" }, { header: "Outstanding (incl. GST)", fmt: "inr", width: 20 }, { header: "Projects" },
    ], rows.map((r) => [r.name, r.invoiced, r.creditNotes, r.revenue, r.cost, r.grossProfit, r.revenue ? r.marginPct : null, r.outstanding, r.projectCount]));
  } else if (p.tab === "quoted") {
    const rows = await quotedVsActual(db, { q: p.q, company });
    sheet("Quoted vs actual", "Quoted margin vs actual margin, won jobs, worst first", [
      { header: "Quotation", width: 24 }, { header: "Customer", width: 32 }, { header: "Project", width: 34 }, { header: "Quoted value", fmt: "inr", width: 16 },
      { header: "Estimated cost", fmt: "inr", width: 16 }, { header: "Estimated margin %", fmt: "pct", width: 18 }, { header: "Actual from", width: 14 },
      { header: "Status", width: 12 }, { header: "Actual value", fmt: "inr", width: 16 }, { header: "Actual cost", fmt: "inr", width: 16 },
      { header: "Actual margin %", fmt: "pct", width: 16 }, { header: "Gap (points)", width: 12 },
    ], rows.map((r) => [r.number, r.customerName, r.projectName, r.estimate.quoted, r.estimate.totalCost, r.estimate.marginPct,
      r.actual ? (r.actual.kind === "project" ? "Project" : "Sales order") : "", r.actual?.status ?? "", r.actual?.value ?? null, r.actual?.cost ?? null,
      r.actual?.hasActual ? r.actual.marginPct : null, r.gapPts]));
  } else if (p.tab === "expenses") {
    const r = expenseRange(p);
    const rows = await expensesByTarget(db, { ...r, company, kind: p.target, category: p.category, salesperson: spv });
    const label = r.from || r.to ? `${r.from ?? "start"} to ${r.to ?? today}` : periodLabel(p.fy);
    const tot = rows.reduce((a, x) => ({ approved: a.approved + x.approved, pending: a.pending + x.pending, vouchers: a.vouchers + x.vouchers }), { approved: 0, pending: 0, vouchers: 0 });
    sheet("Expenses by cost", `Expenses by cost target and category, ${label}${spName}`, [
      { header: "Charged to", width: 44 }, { header: "Type", width: 22 }, { header: "Category", width: 20 }, { header: "Vouchers" },
      { header: "Approved", fmt: "inr", width: 16 }, { header: "Pending approval", fmt: "inr", width: 16 },
    ], rows.map((x) => [x.label, COST_TARGET_LABEL[x.kind], EXPENSE_CATEGORIES[x.category as keyof typeof EXPENSE_CATEGORIES] ?? x.category, x.vouchers, x.approved, x.pending]),
    ["Total", "", "", tot.vouchers, tot.approved, tot.pending]);
  } else if (p.tab === "losses") {
    const { rows, summary } = await lossReport(db, p.range, { salesperson: spv });
    sheet("Lost business", `Lost quotations and leads, ${periodLabel(p.fy)}${spName}`, [
      { header: "Type", width: 11 }, { header: "Number", width: 24 }, { header: "Customer or lead", width: 34 }, { header: "Lost on", width: 12 },
      { header: "Reason", width: 24 }, { header: "Note", width: 44 }, { header: "Salesperson", width: 20 }, { header: "Value", fmt: "inr", width: 16 },
    ], rows.map((r) => [r.kind === "quotation" ? "Quotation" : "Lead", r.number, r.name, r.date, LOST_CATEGORY_LABEL[r.category], r.reason, r.salesperson ?? "", r.value]),
    ["Total", "", "", "", "", "", "", summary.value]);
    sheet("By reason", "Losses by reason", [{ header: "Reason", width: 26 }, { header: "Lost" }, { header: "Value lost", fmt: "inr", width: 16 }],
      summary.byCategory.map((c) => [c.label, c.count, c.value]), ["Total", summary.count, summary.value]);
    sheet("By month", "Losses by month", [{ header: "Month", width: 12 }, { header: "Lost" }, { header: "Value lost", fmt: "inr", width: 16 }],
      summary.byMonth.map((m) => [monthLabel(m.month), m.count, m.value]), ["Total", summary.count, summary.value]);
    sheet("By salesperson", "Losses by salesperson", [{ header: "Salesperson", width: 24 }, { header: "Lost" }, { header: "Value lost", fmt: "inr", width: 16 }],
      summary.bySalesperson.map((s) => [s.name, s.count, s.value]), ["Total", summary.count, summary.value]);
  } else if (p.tab === "leads") {
    const { rows, byEmployee, byLeadOf, totals } = await leadTypeReport(db, p.range, { person: typeof spv === "number" ? spv : undefined });
    const counts = (e: typeof totals) => [e.introductions, e.enquiries, e.notSet, e.total, e.won, e.lost, e.open];
    const statHead = (who: string) => [
      { header: who, width: 26 }, { header: "Introductions" }, { header: "Enquiries" }, { header: "Not set" }, { header: "Total leads" },
      { header: "Won" }, { header: "Lost" }, { header: "Open" },
    ];
    sheet("By Lead of", `Leads by whose lead it is: introductions and enquiries, ${periodLabel(p.fy)}${spName}`, statHead("Lead of"),
      byLeadOf.map((e) => [e.name, ...counts(e)]), ["Total", ...counts(totals)]);
    sheet("By who added", `Leads by who added them: introductions and enquiries, ${periodLabel(p.fy)}${spName}`, [
      { header: "Added by", width: 26 }, { header: "Introductions" }, { header: "Enquiries" }, { header: "Not set" }, { header: "Total leads" },
      { header: "Won" }, { header: "Lost" }, { header: "Open" },
    ], byEmployee.map((e) => [e.name, ...counts(e)]), ["Total", ...counts(totals)]);
    sheet("Leads", `Leads added, ${periodLabel(p.fy)}${spName}`, [
      { header: "Number", width: 22 }, { header: "Added on", width: 12 }, { header: "Type", width: 14 }, { header: "Lead of", width: 22 }, { header: "Added by", width: 22 },
      { header: "Name", width: 30 }, { header: "Company", width: 30 }, { header: "Source", width: 18 }, { header: "Status", width: 14 },
      { header: "Owner", width: 20 }, { header: "Est. value", fmt: "inr", width: 16 },
    ], rows.map((r) => [r.number, r.date, leadTypeLabel(r.leadType), r.leadOf ?? "Not set", r.addedBy, r.name, r.company ?? "", leadSourceLabel(r.source), leadStatusLabel(r.status), r.owner ?? "", r.estValue]));
  } else if (p.tab === "groups") {
    const r = expenseRange(p);
    const { groups, total } = await salesByItemGroup(db, { ...r, company, salesperson: spv, customerId: p.customerId });
    const label = (r.from || r.to ? `${r.from ?? "start"} to ${r.to ?? today}` : periodLabel(p.fy)) + spName;
    const figs = (g: { qty: number; invoices: number; value: number; cost: number | null; marginPct: number | null }) => [g.qty, g.invoices, g.value, g.cost, g.marginPct];
    const tail: Col[] = [{ header: "Quantity", fmt: "qty" }, { header: "Invoices" }, { header: "Sales before GST", fmt: "inr", width: 18 }, { header: "Cost (where known)", fmt: "inr", width: 18 }, { header: "Margin %", fmt: "pct" }];
    sheet("By item group", `Sales by item group, ${label}`, [{ header: "Item group", width: 32 }, { header: "Items" }, ...tail],
      groups.map((g) => [g.group, g.items.length, ...figs(g)]), ["Total", groups.reduce((s, g) => s + g.items.length, 0), ...figs(total)]);
    sheet("Items", `Sales by item, grouped, ${label}`, [
      { header: "Item group", width: 28 }, { header: "Code", width: 16 }, { header: "Item", width: 40 }, { header: "Size", width: 12 }, { header: "Make", width: 16 }, { header: "Unit", width: 8 }, ...tail,
    ], groups.flatMap((g) => g.items.map((i) => [g.group, i.code, i.name, i.size, i.make, i.unit, ...figs(i)])), ["Total", "", "", "", "", "", ...figs(total)]);
  } else if (p.tab === "salespeople") {
    const rows = await salesBySalesperson(db, { ...(p.range ?? {}), company, salesperson: spv });
    const tot = rows.reduce((a, r) => ({ sent: a.sent + r.quotesSent, won: a.won + r.won, wonV: a.wonV + r.wonValue, lost: a.lost + r.lost, lostV: a.lostV + r.lostValue, open: a.open + r.openPipeline,
      orders: a.orders + r.orders, orderV: a.orderV + r.orderValue, inv: a.inv + r.invoiced, out: a.out + r.outstanding }), { sent: 0, won: 0, wonV: 0, lost: 0, lostV: 0, open: 0, orders: 0, orderV: 0, inv: 0, out: 0 });
    sheet("By salesperson", `Quotes, orders and sales by salesperson, ${periodLabel(p.fy)}${spName}`, [
      { header: "Salesperson", width: 24 }, { header: "Quotes sent" }, { header: "Sent value", fmt: "inr", width: 16 }, { header: "Won" }, { header: "Won value", fmt: "inr", width: 16 },
      { header: "Lost" }, { header: "Lost value", fmt: "inr", width: 16 }, { header: "Conversion %", fmt: "pct" }, { header: "Open quotes", fmt: "inr", width: 16 },
      { header: "Orders" }, { header: "Order value", fmt: "inr", width: 16 }, { header: "Sales before GST", fmt: "inr", width: 18 }, { header: "Still to collect", fmt: "inr", width: 16 },
    ], rows.map((r) => [r.name, r.quotesSent, r.quotesSentValue, r.won, r.wonValue, r.lost, r.lostValue, r.conversionPct, r.openPipeline, r.orders, r.orderValue, r.invoiced, r.outstanding]),
    ["Total", tot.sent, "", tot.won, tot.wonV, tot.lost, tot.lostV, tot.won + tot.lost ? Math.round((tot.won / (tot.won + tot.lost)) * 1000) / 10 : null, tot.open, tot.orders, tot.orderV, tot.inv, tot.out]);
  } else {
    const rows = await itemMargins(db, { q: p.q, system: p.system, today, onlyFlagged: p.flagged });
    sheet("Item margins", "Item margins: buying rate vs selling rate", [
      { header: "Code", width: 16 }, { header: "Item", width: 40 }, { header: "Group", width: 22 }, { header: "UOM", width: 8 },
      { header: "Avg buy 90 days", fmt: "inr", width: 15 }, { header: "Avg buy all time", fmt: "inr", width: 15 }, { header: "Latest cost", fmt: "inr", width: 14 },
      { header: "Avg sell", fmt: "inr", width: 14 }, { header: "Last sale rate", fmt: "inr", width: 14 }, { header: "Qty sold", fmt: "qty" },
      { header: "Margin %", fmt: "pct" }, { header: "Margin at latest cost %", fmt: "pct", width: 20 }, { header: "Last bought", width: 12 },
      { header: "Last sold", width: 12 }, { header: "Selling below cost" },
    ], rows.map((r) => [r.code, r.name, r.groupName, r.uom, r.avgPurchase90, r.avgPurchaseAll, r.latestCost, r.avgSale, r.lastSaleRate, r.qtySold,
      r.marginPct, r.marginAtLatestPct, r.lastPurchaseDate, r.lastSaleDate, r.sellingBelowCost ? "YES" : ""]));
  }

  const buf = await wb.xlsx.writeBuffer();
  await audit(db, user.id, "export", "report", null, { tab: p.tab, fy: p.fy, salesperson: spv });
  const fname = `LBE-${REPORT_TABS[p.tab].replace(/[^A-Za-z0-9]+/g, "-")}-${p.fy}-${today}.xlsx`;
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fname}"`,
      "Cache-Control": "no-store",
    },
  });
}
